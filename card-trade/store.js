// =====================================================================
// 資料層（示範版）：一番賞式獎賞箱、抽籤紀錄、登入狀態
// 全部存在「這台電腦的瀏覽器」(localStorage)，其他人看不到。
// 之後要換成 Firebase / Supabase，只要改這個檔案，頁面程式不用動。
//
// ⚠ 正式上線時「籤的內容」與「抽籤」一定要放在伺服器端，
//   放在瀏覽器裡的籤可以被偷看或竄改，這裡只是示範流程。
// =====================================================================
const Store = (() => {
  const K_USER = "ct_user";
  const K_BOXES = "ct_kuji_boxes";
  const K_DRAWS = "ct_kuji_draws";
  const K_COLL = (uid) => "ct_coll_" + uid;
  const K_DECK = (uid) => "ct_deck_" + uid;
  const K_BATTLE_LOG = (uid) => "ct_battlelog_" + uid;
  const K_BATTLES = "ct_battles_done";
  const MAX_TICKETS = 300;

  const read = (k, fallback) => {
    try {
      const v = JSON.parse(localStorage.getItem(k));
      return v == null ? fallback : v;
    } catch {
      return fallback;
    }
  };
  const write = (k, v) => {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      throw new Error("儲存失敗：瀏覽器空間不足");
    }
  };
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const now = () => new Date().toISOString();

  // 安全的隨機整數 0 ~ n-1
  function randInt(n) {
    const a = new Uint32Array(1);
    crypto.getRandomValues(a);
    return a[0] % n;
  }
  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = randInt(i + 1);
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function requireUser() {
    const u = read(K_USER, null);
    if (!u) throw new Error("請先登入");
    return u;
  }
  function requireOwnBox(all, id, user) {
    const b = all.find((x) => x.id === id);
    if (!b) throw new Error("找不到這個獎賞箱");
    if (b.sellerId !== user.id) throw new Error("只能管理自己的獎賞箱");
    return b;
  }

  const card = (c) => ({ packId: c.packId, cardNo: c.cardNo, cardName: c.cardName, rare: c.rare });

  // 整理表單資料，並依數量產生打亂順序的籤
  function buildBox({ title, price, prizes, lastPrize }) {
    title = String(title || "").trim();
    price = Math.round(Number(price));
    if (!title) throw new Error("請輸入獎賞箱名稱");
    if (!(price >= 1)) throw new Error("每抽價格至少 $1");
    if (!Array.isArray(prizes) || !prizes.length) throw new Error("至少要設定一個獎賞");
    if (prizes.length > 26) throw new Error("最多 26 個獎賞（A～Z 賞）");

    const cleanPrizes = prizes.map((p, i) => {
      const qty = Math.round(Number(p.qty));
      if (!p.cardNo) throw new Error(`${tierName(i)} 還沒選卡片`);
      if (!(qty >= 1)) throw new Error(`${tierName(i)} 數量至少 1`);
      return { ...card(p), qty };
    });
    const total = cleanPrizes.reduce((s, p) => s + p.qty, 0);
    if (total < 2) throw new Error("籤數至少 2 張");
    if (total > MAX_TICKETS) throw new Error(`籤數最多 ${MAX_TICKETS} 張`);

    // 籤：每張記錄對應第幾個獎賞，打亂後編號 1 ~ total
    const tickets = shuffle(cleanPrizes.flatMap((p, i) => Array(p.qty).fill(i))).map((prize) => ({ prize, drawnBy: null, drawnAt: null }));

    return {
      title,
      price,
      prizes: cleanPrizes,
      lastPrize: lastPrize && lastPrize.cardNo ? { ...card(lastPrize), winner: null } : null,
      tickets,
    };
  }

  return {
    // ---------- 統計工具（頁面也會用） ----------
    totalOf: (b) => b.tickets.length,
    remainingOf: (b) => b.tickets.filter((t) => !t.drawnBy).length,
    prizeRemaining: (b, i) => b.tickets.filter((t) => t.prize === i && !t.drawnBy).length,

    // ---------- 登入（示範版：只輸入暱稱，沒有密碼） ----------
    async currentUser() {
      return read(K_USER, null);
    },
    async login(name) {
      name = String(name || "").trim();
      if (!name) throw new Error("請輸入暱稱");
      const user = { id: "u_" + name, name };
      write(K_USER, user);
      return user;
    },
    // 錢包登入：用錢包地址當身分（正式版要在伺服器驗證 signature）
    async loginWithWallet({ address, chainId, signature }) {
      if (!/^0x[0-9a-fA-F]{40}$/.test(address || "")) throw new Error("錢包地址格式不對");
      if (!signature) throw new Error("缺少簽名");
      const addr = address.toLowerCase();
      const user = { id: "w_" + addr, name: `${addr.slice(0, 6)}…${addr.slice(-4)}`, wallet: addr, chainId };
      write(K_USER, user);
      return user;
    },
    async logout() {
      localStorage.removeItem(K_USER);
    },

    // ---------- 示範獎賞箱：第一次造訪時自動建立（刪掉後不會再出現） ----------
    async seedDemo(inputs, flag = "ct_kuji_seeded") {
      if (localStorage.getItem(flag)) return;
      const all = read(K_BOXES, []);
      inputs.forEach((input) => {
        all.push({ ...buildBox(input), id: "demo-" + newId(), status: "active", sellerId: "demo", sellerName: "官方示範", createdAt: now(), updatedAt: now() });
      });
      write(K_BOXES, all);
      localStorage.setItem(flag, "1");
    },

    // ---------- 獎賞箱 ----------
    async listPublicBoxes() {
      return read(K_BOXES, []).filter((b) => b.status === "active");
    },
    async getBox(id) {
      return read(K_BOXES, []).find((b) => b.id === id) || null;
    },
    async listMyBoxes() {
      const u = requireUser();
      return read(K_BOXES, []).filter((b) => b.sellerId === u.id);
    },
    async createBox(input) {
      const u = requireUser();
      const all = read(K_BOXES, []);
      const box = { ...buildBox(input), id: newId(), status: "active", sellerId: u.id, sellerName: u.name, createdAt: now(), updatedAt: now() };
      all.unshift(box);
      write(K_BOXES, all);
      return box;
    },
    async updateBox(id, input) {
      const u = requireUser();
      const all = read(K_BOXES, []);
      const b = requireOwnBox(all, id, u);
      if (b.tickets.some((t) => t.drawnBy)) throw new Error("已經有人抽過，不能再修改（可以下架）");
      Object.assign(b, buildBox(input), { updatedAt: now() }); // 重新產生籤
      write(K_BOXES, all);
      return b;
    },
    async setBoxStatus(id, status) {
      const u = requireUser();
      const all = read(K_BOXES, []);
      const b = requireOwnBox(all, id, u);
      b.status = status === "active" ? "active" : "off";
      b.updatedAt = now();
      write(K_BOXES, all);
      return b;
    },
    async removeBox(id) {
      const u = requireUser();
      const all = read(K_BOXES, []);
      requireOwnBox(all, id, u);
      write(K_BOXES, all.filter((b) => b.id !== id));
    },

    // ---------- 抽籤 ----------
    // ticketNo：1 ~ 總籤數；傳 null 代表隨機抽一張還沒被抽的籤
    async draw(boxId, ticketNo = null) {
      const u = requireUser();
      const all = read(K_BOXES, []);
      const b = all.find((x) => x.id === boxId);
      if (!b || b.status !== "active") throw new Error("這個獎賞箱目前無法抽");
      if (b.sellerId === u.id) throw new Error("不能抽自己的獎賞箱");

      const open = b.tickets.map((t, i) => (t.drawnBy ? -1 : i)).filter((i) => i >= 0);
      if (!open.length) throw new Error("已經全部抽完了");
      let idx;
      if (ticketNo == null) idx = open[randInt(open.length)];
      else {
        idx = ticketNo - 1;
        if (!b.tickets[idx]) throw new Error("沒有這張籤");
        if (b.tickets[idx].drawnBy) throw new Error("這張籤已經被抽走了");
      }

      const t = b.tickets[idx];
      t.drawnBy = u.name;
      t.drawnAt = now();
      const prize = b.prizes[t.prize];
      const isLast = open.length === 1;
      if (isLast && b.lastPrize) b.lastPrize.winner = u.name;
      b.updatedAt = now();

      const record = {
        id: newId(),
        boxId: b.id,
        boxTitle: b.title,
        sellerName: b.sellerName,
        userId: u.id,
        userName: u.name,
        price: b.price,
        ticketNo: idx + 1,
        tier: tierName(t.prize),
        card: card(prize),
        lastPrize: isLast && b.lastPrize ? card(b.lastPrize) : null,
        at: now(),
      };
      const hadCollection = read(K_COLL(u.id), null) != null;
      const draws = read(K_DRAWS, []);
      draws.unshift(record);
      write(K_BOXES, all);
      write(K_DRAWS, draws);
      // 抽到的卡放進收藏（第一次建立收藏時會從抽卡紀錄自動帶入，這張也包含在內）
      const coll = collectionOf(u);
      if (hadCollection) {
        coll.push({ uid: newId(), ...record.card, from: "draw", at: record.at });
        if (record.lastPrize) coll.push({ uid: newId(), ...record.lastPrize, from: "last", at: record.at });
        write(K_COLL(u.id), coll);
      }
      return record;
    },
    async myDraws() {
      const u = requireUser();
      return read(K_DRAWS, []).filter((d) => d.userId === u.id);
    },
    async drawsOfBox(boxId) {
      const u = requireUser();
      const b = await this.getBox(boxId);
      if (!b || b.sellerId !== u.id) throw new Error("只能查看自己獎賞箱的紀錄");
      return read(K_DRAWS, []).filter((d) => d.boxId === boxId);
    },

    // ---------- 收藏 / 牌組 / 對戰結算 ----------
    // 收藏的每張卡都有自己的 uid（同一張卡抽到兩次就是兩個 uid）
    async myCards() {
      return collectionOf(requireUser());
    },
    async getDeck() {
      const u = requireUser();
      const owned = new Set(collectionOf(u).map((c) => c.uid));
      return read(K_DECK(u.id), []).filter((uid) => owned.has(uid));
    },
    async saveDeck(uids, maxSize) {
      const u = requireUser();
      const owned = new Set(collectionOf(u).map((c) => c.uid));
      const clean = [...new Set(uids)].filter((uid) => owned.has(uid));
      if (clean.length > maxSize) throw new Error(`牌組最多 ${maxSize} 張`);
      write(K_DECK(u.id), clean);
      return clean;
    },
    // 一鍵取得卡片（示範用）：每張卡各給 1 張，已經有的（同編號＋稀有度）就跳過，重複按不會一直變多
    async grantCards(cards) {
      const u = requireUser();
      const coll = collectionOf(u);
      const owned = new Set(coll.map((c) => `${c.packId}|${c.cardNo}|${c.rare}`));
      let added = 0;
      cards.forEach((c) => {
        const key = `${c.packId}|${c.cardNo}|${c.rare}`;
        if (owned.has(key)) return;
        owned.add(key);
        coll.push({ uid: newId(), ...card(c), from: "grant", at: now() });
        added++;
      });
      write(K_COLL(u.id), coll);
      return added;
    },
    // 牌組的能量屬性（1～3 種），null 代表自動
    async getDeckEnergy() {
      return read("ct_deck_energy_" + requireUser().id, null);
    },
    async saveDeckEnergy(types) {
      write("ct_deck_energy_" + requireUser().id, types && types.length ? types : null);
    },
    // 對戰結束後結算賭注卡（同一場只會結算一次）
    // won=true：拿到對手的賭注卡；won=false：失去自己的賭注卡；won=null：平手，什麼都不動
    async settleBattle({ gameId, won, myStakeUids, oppStakeCards, oppName }) {
      const u = requireUser();
      const doneKey = `${u.id}|${gameId}`;
      const done = read(K_BATTLES, []);
      if (done.includes(doneKey)) return { already: true };
      let coll = collectionOf(u);
      if (won === true) {
        oppStakeCards.forEach((c) => coll.push({ uid: newId(), ...card(c), from: "won", wonFrom: oppName, at: now() }));
      } else if (won === false) {
        const lose = new Set(myStakeUids);
        coll = coll.filter((c) => !lose.has(c.uid));
        write(K_DECK(u.id), read(K_DECK(u.id), []).filter((uid) => !lose.has(uid)));
      }
      write(K_COLL(u.id), coll);
      done.push(doneKey);
      write(K_BATTLES, done);
      const log = read(K_BATTLE_LOG(u.id), []);
      log.unshift({ gameId, won, oppName, gained: won === true ? oppStakeCards.map(card) : [], lost: won === false ? myStakeUids.length : 0, at: now() });
      write(K_BATTLE_LOG(u.id), log.slice(0, 50));
      return { already: false };
    },
    async battleLog() {
      return read(K_BATTLE_LOG(requireUser().id), []);
    },
  };

  // 取得使用者收藏；還沒有收藏時，從過去的抽卡紀錄建立
  function collectionOf(u) {
    let coll = read(K_COLL(u.id), null);
    if (!coll) {
      coll = [];
      read(K_DRAWS, [])
        .filter((d) => d.userId === u.id)
        .reverse()
        .forEach((d) => {
          coll.push({ uid: newId(), ...d.card, from: "draw", at: d.at });
          if (d.lastPrize) coll.push({ uid: newId(), ...d.lastPrize, from: "last", at: d.at });
        });
      write(K_COLL(u.id), coll);
    }
    return coll;
  }
})();

// ===== 共用小工具 =====
// 第 i 個獎賞的名稱：A賞、B賞…
function tierName(i) {
  return String.fromCharCode(65 + i) + "賞";
}
// 避免使用者輸入的文字被當成 HTML 執行
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
// 卡圖路徑：img/<版本>/<編號>_<稀有度>.jpg（原盒=BOX、散包=PACK）
function cardImg(packId, no, rare) {
  const r = { 原盒: "BOX", 散包: "PACK" }[rare] || rare;
  return `img/${String(packId).toLowerCase()}/${no}_${r}.jpg`;
}
