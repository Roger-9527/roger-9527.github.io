// =====================================================================
// 對戰規則引擎（純邏輯，不碰畫面）。需要 card-data.js。
//
// 規則：
//  - 牌組 20 張，同名最多 2 張，至少 1 張基礎寶可夢；牌組設定 1～3 種能量屬性。
//  - 開局手牌 5 張（保證有基礎寶可夢）。雙方同時選戰鬥寶可夢＋最多 3 隻備戰，然後擲硬幣決定先攻。
//  - 回合開始抽 1 張。能量區每回合產生 1 個能量（從牌組屬性隨機），可貼給自己任一隻寶可夢；
//    先攻玩家第 1 回合沒有能量。
//  - 回合中：放基礎寶可夢到備戰（最多 3）、進化（雙方第一個回合不行、剛放上場的那回合不行）、
//    用物品（不限）、支援者（每回合 1 張）、撤退（每回合 1 次，丟掉撤退費用數量的能量）、攻擊（攻擊後回合結束）。
//  - 弱點 +20。中毒每次回合交替受 10；睡眠每次交替擲硬幣，正面醒來；麻痺到自己下回合結束解除。
//  - 擊倒得分：一般 1 分、ex 2 分、超級 ex 3 分，先拿 3 分獲勝；對手場上沒有寶可夢也獲勝。
//  - 戰鬥寶可夢被擊倒時，由擁有者從備戰區選一隻上場。超過 30 回合平手。
// =====================================================================
const Battle = (() => {
  const DECK_SIZE = 20;
  const MAX_COPIES = 2;
  const WIN_POINTS = 3;
  const BENCH_MAX = 3;
  const MAX_TURNS = 30;
  const HAND_START = 5;

  const clone = (o) => JSON.parse(JSON.stringify(o));
  const other = (p) => (p === "p1" ? "p2" : "p1");
  const coin = () => Math.random() < 0.5;
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const pub = (c) => ({ uid: c.uid, packId: c.packId, cardNo: c.cardNo, cardName: c.cardName, rare: c.rare });
  const def = (c) => CardData.get(c.cardName);
  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // ---------- 牌組檢查 ----------
  function validateDeck(cards, energy) {
    const errs = [];
    if (cards.length !== DECK_SIZE) errs.push(`牌組要剛好 ${DECK_SIZE} 張（目前 ${cards.length}）`);
    const count = {};
    cards.forEach((c) => (count[c.cardName] = (count[c.cardName] || 0) + 1));
    Object.entries(count).forEach(([n, k]) => k > MAX_COPIES && errs.push(`「${n}」最多 ${MAX_COPIES} 張`));
    cards.forEach((c) => !CardData.isPlayable(c.cardName) && errs.push(`「${c.cardName}」不能放進對戰牌組`));
    if (!cards.some((c) => def(c)?.kind === "pokemon" && def(c).stage === 0)) errs.push("至少要有 1 張基礎寶可夢");
    if (!Array.isArray(energy) || energy.length < 1 || energy.length > 3 || energy.some((e) => !CardData.ENERGY_TYPES.includes(e)))
      errs.push("能量屬性要選 1～3 種");
    return [...new Set(errs)];
  }

  // ---------- 場上的寶可夢 ----------
  function mkUnit(card, turnNo) {
    const d = def(card);
    return {
      uid: card.uid, card: pub(card), name: d.name, type: d.type, stage: d.stage, ex: d.ex, points: d.points,
      hp: d.hp, maxHp: d.hp, retreat: d.retreat, weakness: d.weakness, attacks: d.attacks,
      energies: [], status: null, tool: null, under: [], playedTurn: turnNo, evolvedTurn: null,
    };
  }
  const unitAt = (pl, t) => (!t ? null : t.zone === "active" ? pl.active : pl.bench[t.i]);

  function canPay(energies, cost) {
    const left = [...energies];
    let colorless = 0;
    for (const ch of cost) {
      if (ch === "C") { colorless++; continue; }
      const k = left.indexOf(ch);
      if (k < 0) return false;
      left.splice(k, 1);
    }
    return left.length >= colorless;
  }

  // ---------- 開局 ----------
  // players：{ p1: {name, deck:[cards], energy:[types]}, p2: {...} }
  function newGame(players) {
    const s = {
      id: "g" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      phase: "setup", turn: null, first: null, turnNo: 0, winner: null,
      pending: [], after: null, log: [], events: [], players: {},
    };
    for (const p of ["p1", "p2"]) {
      const { name, deck, energy } = players[p];
      const errs = validateDeck(deck, energy);
      if (errs.length) throw new Error(`${name}：${errs[0]}`);
      const d = shuffle(deck.map(pub));
      const bi = d.findIndex((c) => def(c).kind === "pokemon" && def(c).stage === 0);
      const hand = d.splice(bi, 1);            // 保證手牌有基礎寶可夢
      shuffle(d);
      hand.push(...d.splice(0, HAND_START - 1));
      s.players[p] = {
        name, deck: d, hand, active: null, bench: [], discard: [], points: 0, ready: false,
        energyTypes: [...energy], energy: { cur: null, next: pick(energy) },
        t: { energy: false, supporter: false, retreat: false, atkBonus: 0, retreatMinus: 0 },
      };
    }
    s.log.push("準備階段：選擇戰鬥寶可夢和備戰寶可夢");
    return s;
  }

  function draw(s, p, n = 1) {
    const pl = s.players[p];
    for (let i = 0; i < n; i++) {
      if (!pl.deck.length) { s.log.push(`${pl.name} 的牌庫沒有卡了`); return; }
      pl.hand.push(pl.deck.shift());
    }
  }

  function startTurn(s) {
    const me = s.players[s.turn];
    me.t = { energy: false, supporter: false, retreat: false, atkBonus: 0, retreatMinus: 0 };
    draw(s, s.turn);
    if (s.turnNo === 1) me.energy.cur = null;           // 先攻第 1 回合沒有能量
    else { me.energy.cur = me.energy.next; me.energy.next = pick(me.energyTypes); }
    s.log.push(`— 第 ${s.turnNo} 回合：${me.name} —`);
  }

  // ---------- 擊倒 ----------
  function knockOut(s, owner, unit) {
    const pl = s.players[owner], scorer = other(owner);
    const sc = s.players[scorer];
    if (pl.active === unit) pl.active = null;
    else pl.bench = pl.bench.filter((u) => u !== unit);
    pl.discard.push(unit.card, ...unit.under, ...(unit.toolCard ? [unit.toolCard] : []));
    sc.points += unit.points;
    s.events.push({ kind: "ko", side: owner, name: unit.name });
    s.log.push(`💥 ${unit.name} 被擊倒！${sc.name} 得到 ${unit.points} 分（${sc.points}/${WIN_POINTS}）`);
    if (sc.points >= WIN_POINTS && !s.winner) {
      s.winner = scorer;
      s.log.push(`🏆 ${sc.name} 獲勝！`);
    }
    if (!pl.active) {
      if (pl.bench.length) { if (!s.pending.includes(owner)) s.pending.push(owner); }
      else if (!s.winner) {
        s.winner = scorer;
        s.log.push(`🏆 ${pl.name} 場上沒有寶可夢了，${sc.name} 獲勝！`);
      }
    }
  }
  function damage(s, owner, unit, n) {
    if (!unit || n <= 0) return;
    unit.hp -= n;
    s.events.push({ kind: "dmg", side: owner, uid: unit.uid, n });
  }
  function sweepKOs(s, owners) {
    for (const o of owners) {
      const pl = s.players[o];
      [pl.active, ...pl.bench].filter((u) => u && u.hp <= 0).forEach((u) => knockOut(s, o, u));
    }
  }

  // ---------- 回合交替 ----------
  function checkup(s) {
    for (const o of [s.turn, other(s.turn)]) {
      const u = s.players[o].active;
      if (!u) continue;
      if (u.status === "poison") { damage(s, o, u, 10); s.log.push(`☠ ${u.name} 中毒受到 10 傷害`); }
      if (u.status === "sleep") {
        const h = coin();
        s.events.push({ kind: "coin", heads: h, why: `${u.name} 睡眠檢查` });
        if (h) { u.status = null; s.log.push(`☀ ${u.name} 醒來了`); }
        else s.log.push(`💤 ${u.name} 還在睡`);
      }
      if (u.status === "para" && o === s.turn) { u.status = null; s.log.push(`${u.name} 的麻痺解除了`); }
    }
    sweepKOs(s, [s.turn, other(s.turn)]);
  }
  function finishTurn(s) {
    checkup(s);
    if (s.winner) return;
    if (s.pending.length) { s.after = "next"; return; }
    nextTurn(s);
  }
  function nextTurn(s) {
    s.turn = other(s.turn);
    s.turnNo += 1;
    if (s.turnNo > MAX_TURNS) { s.winner = "draw"; s.log.push("⏱ 超過回合上限，平手"); return; }
    startTurn(s);
  }

  // ---------- 訓練家效果 ----------
  function playTrainer(s, who, card, d, a) {
    const me = s.players[who], opp = s.players[other(who)];
    if (d.kind === "supporter") {
      if (me.t.supporter) throw new Error("每回合只能用 1 張支援者");
      me.t.supporter = true;
    }
    switch (d.name) {
      case "美味飯糰": {
        const u = unitAt(me, a.target);
        if (!u) throw new Error("請選擇要回復的寶可夢");
        if (u.hp >= u.maxHp) throw new Error("這隻寶可夢沒有受傷");
        u.hp = Math.min(u.maxHp, u.hp + 30);
        s.log.push(`🍙 ${u.name} 回復 30 HP`);
        break;
      }
      case "冒險提燈": {
        const idx = me.deck.map((c, i) => (def(c)?.kind === "pokemon" && def(c).stage === 0 ? i : -1)).filter((i) => i >= 0);
        if (!idx.length) throw new Error("牌庫裡沒有基礎寶可夢");
        const c = me.deck.splice(pick(idx), 1)[0];
        me.hand.push(c);
        s.log.push(`🏮 ${me.name} 從牌庫拿到 ${c.cardName}`);
        break;
      }
      case "寶可夢捕捉器":
      case "基利": {
        if (!opp.bench.length) throw new Error("對手沒有備戰寶可夢");
        const i = a.target && a.target.zone === "oppBench" ? a.target.i : -1;
        if (!opp.bench[i]) throw new Error("請選擇對手的備戰寶可夢");
        let ok = true;
        if (d.name === "寶可夢捕捉器") {
          ok = coin();
          s.events.push({ kind: "coin", heads: ok, why: "寶可夢捕捉器" });
        }
        if (ok) {
          const old = opp.active;
          opp.active = opp.bench[i];
          opp.bench[i] = old;
          if (old) old.status = null;
          s.log.push(`🔁 把對手的 ${opp.active.name} 換到戰鬥場`);
        } else s.log.push("擲硬幣反面，沒有效果");
        break;
      }
      case "訂製背心":
      case "超級烈空坐帽子": {
        const u = unitAt(me, a.target);
        if (!u) throw new Error("請選擇要裝上道具的寶可夢");
        if (u.tool) throw new Error("這隻寶可夢已經有道具了");
        u.tool = d.name;
        u.toolCard = card;
        if (d.name === "訂製背心") { u.maxHp += 20; u.hp += 20; }
        s.log.push(`🎒 ${u.name} 裝上 ${d.name}`);
        return; // 道具跟著寶可夢，不進棄牌區
      }
      case "主持人的帶動":
        draw(s, who, 2);
        s.log.push(`🎤 ${me.name} 抽了 2 張`);
        break;
      case "希嘉娜的信賴":
        me.t.atkBonus += 20;
        s.log.push(`🤝 這回合 ${me.name} 的招式 +20`);
        break;
      case "小楓與小南的修行":
        me.t.retreatMinus += 2;
        s.log.push(`🏃 這回合 ${me.name} 撤退費用 -2`);
        break;
    }
    me.discard.push(card);
  }

  // ---------- 執行動作（回傳新狀態，不改動原本的） ----------
  function act(state, who, a) {
    if (state.winner) throw new Error("對戰已經結束");
    const s = clone(state);
    s.events = [];
    const me = s.players[who], opp = s.players[other(who)];

    if (a.type === "surrender") {
      s.winner = other(who);
      s.log.push(`🏳 ${me.name} 投降，${opp.name} 獲勝！`);
      return s;
    }

    // 準備階段
    if (s.phase === "setup") {
      if (a.type !== "setup") throw new Error("請先完成準備");
      if (me.ready) throw new Error("你已經準備好了");
      const picks = [a.active, ...(a.bench || [])];
      if (new Set(picks).size !== picks.length) throw new Error("同一張卡不能選兩次");
      if ((a.bench || []).length > BENCH_MAX) throw new Error(`備戰最多 ${BENCH_MAX} 隻`);
      picks.forEach((i) => {
        const c = me.hand[i];
        if (!c || def(c).kind !== "pokemon" || def(c).stage !== 0) throw new Error("只能放基礎寶可夢");
      });
      me.active = mkUnit(me.hand[a.active], 0);
      me.bench = (a.bench || []).map((i) => mkUnit(me.hand[i], 0));
      me.hand = me.hand.filter((_, i) => !picks.includes(i));
      me.ready = true;
      if (s.players.p1.ready && s.players.p2.ready) {
        s.phase = "play";
        s.first = coin() ? "p1" : "p2";
        s.events.push({ kind: "coin", heads: s.first === "p1", why: "決定先攻" });
        s.turn = s.first;
        s.turnNo = 1;
        s.log.push(`🎲 擲硬幣：${s.players[s.first].name} 先攻（第 1 回合沒有能量）`);
        startTurn(s);
      }
      return s;
    }

    // 有人要選新的戰鬥寶可夢
    if (s.pending.length) {
      if (a.type !== "promote" || s.pending[0] !== who) throw new Error(s.pending[0] === who ? "請先選一隻寶可夢上場" : "等對手選寶可夢上場");
      const u = me.bench[a.bench];
      if (!u) throw new Error("請選擇備戰寶可夢");
      me.active = u;
      me.bench.splice(a.bench, 1);
      s.pending.shift();
      s.log.push(`${me.name} 派出 ${u.name}`);
      if (!s.pending.length && s.after === "next") { s.after = null; nextTurn(s); }
      return s;
    }

    if (s.turn !== who) throw new Error("還沒輪到你");

    switch (a.type) {
      case "play": {
        const card = me.hand[a.hand];
        if (!card) throw new Error("沒有這張手牌");
        const d = def(card);
        if (d.kind === "pokemon" && d.stage === 0) {
          if (me.bench.length >= BENCH_MAX) throw new Error(`備戰區最多 ${BENCH_MAX} 隻`);
          me.bench.push(mkUnit(card, s.turnNo));
          s.log.push(`${me.name} 把 ${d.name} 放到備戰區`);
        } else if (d.kind === "pokemon") {
          const u = unitAt(me, a.target);
          if (!u) throw new Error(`請選擇要進化的「${d.from}」`);
          if (u.name !== d.from) throw new Error(`${d.name} 要從「${d.from}」進化`);
          if (s.turnNo <= 2) throw new Error("雙方的第一個回合不能進化");
          if (u.playedTurn === s.turnNo || u.evolvedTurn === s.turnNo) throw new Error("這回合剛上場或剛進化的寶可夢不能進化");
          const n = mkUnit(card, u.playedTurn);
          n.maxHp += u.tool === "訂製背心" ? 20 : 0;
          n.hp = n.maxHp - (u.maxHp - u.hp);
          n.energies = u.energies;
          n.tool = u.tool;
          n.toolCard = u.toolCard || null;
          n.under = [...u.under, u.card];
          n.evolvedTurn = s.turnNo;
          if (a.target.zone === "active") me.active = n;
          else me.bench[a.target.i] = n;
          s.events.push({ kind: "evolve", side: who, uid: n.uid });
          s.log.push(`✨ ${u.name} 進化成 ${d.name}！`);
        } else {
          playTrainer(s, who, card, d, a);
        }
        me.hand = me.hand.filter((c) => c.uid !== card.uid);
        return s;
      }

      case "energy": {
        if (me.t.energy) throw new Error("這回合已經貼過能量");
        if (!me.energy.cur) throw new Error(s.turnNo === 1 ? "先攻第 1 回合沒有能量" : "沒有可用的能量");
        const u = unitAt(me, a.target);
        if (!u) throw new Error("請選擇要貼能量的寶可夢");
        u.energies.push(me.energy.cur);
        s.log.push(`⚡ ${u.name} 貼上 ${CardData.TYPE_NAME[me.energy.cur]} 能量`);
        me.energy.cur = null;
        me.t.energy = true;
        return s;
      }

      case "retreat": {
        if (me.t.retreat) throw new Error("這回合已經撤退過了");
        const u = me.active, b = me.bench[a.bench];
        if (!u || !b) throw new Error("請選擇要換上的備戰寶可夢");
        if (u.status === "sleep" || u.status === "para") throw new Error("睡眠或麻痺時不能撤退");
        const cost = Math.max(0, u.retreat - me.t.retreatMinus);
        if (u.energies.length < cost) throw new Error(`撤退需要丟掉 ${cost} 個能量`);
        u.energies.splice(u.energies.length - cost, cost);
        u.status = null;
        me.bench[a.bench] = u;
        me.active = b;
        me.t.retreat = true;
        s.log.push(`${me.name} 撤退 ${u.name}，換上 ${b.name}${cost ? `（丟掉 ${cost} 能量）` : ""}`);
        return s;
      }

      case "attack": {
        const u = me.active, d = opp.active;
        if (!u) throw new Error("你沒有戰鬥寶可夢");
        if (!d) throw new Error("對手沒有戰鬥寶可夢");
        if (u.status === "sleep") throw new Error("睡著了不能攻擊");
        if (u.status === "para") throw new Error("麻痺了不能攻擊");
        const at = u.attacks[a.i];
        if (!at) throw new Error("沒有這個招式");
        if (!canPay(u.energies, at.cost)) throw new Error("能量不足");

        const [fx, v] = at.fx ? at.fx.split(":") : [null, 0];
        const n = Number(v);
        let dmg = at.dmg;
        if (fx === "coinEach") {
          let heads = 0;
          for (let k = 0; k < n; k++) { const h = coin(); s.events.push({ kind: "coin", heads: h, why: at.name }); if (h) heads++; }
          dmg = at.dmg * heads;
        }
        if (fx === "coinPlus") { const h = coin(); s.events.push({ kind: "coin", heads: h, why: at.name }); if (h) dmg += n; }
        if (fx === "perBench") dmg += n * me.bench.length;
        if (fx === "vsSleep" && d.status === "sleep") dmg += n;
        let weak = false;
        if (dmg > 0) {
          dmg += me.t.atkBonus + (u.tool === "超級烈空坐帽子" ? 10 : 0);
          if (d.weakness && d.weakness === u.type) { dmg += 20; weak = true; }
        }
        s.log.push(`⚔ ${u.name} 使出「${at.name}」${dmg > 0 ? `，對 ${d.name} 造成 ${dmg} 傷害${weak ? "（弱點 +20）" : ""}` : ""}`);
        damage(s, other(who), d, dmg);

        if (d.hp > 0) {
          if (fx === "poison") { d.status = "poison"; s.log.push(`☠ ${d.name} 中毒了`); }
          if (fx === "sleep") { d.status = "sleep"; s.log.push(`💤 ${d.name} 睡著了`); }
          if (fx === "para") {
            const h = coin();
            s.events.push({ kind: "coin", heads: h, why: at.name });
            if (h) { d.status = "para"; s.log.push(`⚡ ${d.name} 麻痺了`); }
          }
        }
        if (fx === "heal") u.hp = Math.min(u.maxHp, u.hp + n);
        if (fx === "discard") u.energies.splice(Math.max(0, u.energies.length - n), n);
        if (fx === "recoil") damage(s, who, u, n);
        if (fx === "benchAll") opp.bench.forEach((b) => damage(s, other(who), b, n));
        if (fx === "draw") draw(s, who, n);

        sweepKOs(s, [other(who), who]);
        if (s.winner) return s;
        finishTurn(s);
        return s;
      }

      case "end":
        finishTurn(s);
        return s;

      default:
        throw new Error("不認得的動作");
    }
  }

  return { DECK_SIZE, MAX_COPIES, WIN_POINTS, BENCH_MAX, MAX_TURNS, other, canPay, validateDeck, newGame, act };
})();
