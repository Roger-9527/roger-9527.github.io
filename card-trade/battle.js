const $ = (id) => document.getElementById(id);
const V = ["vLogin", "vLobby", "vStake", "vGame", "vResult"];
const show = (name) => V.forEach((v) => ($(v).hidden = v !== name));

let user = null;
let collection = [];   // 我的收藏
let deck = [];         // 牌組 uid
let deckEnergy = null; // 牌組能量屬性（null = 自動）
const S = {};          // 這一場的連線 / 對戰狀態
let sel = null;        // 對戰中目前選取的東西
let setupPick = { active: null, bench: [] };
resetSession();

function resetSession() {
  Object.assign(S, {
    role: null, me: null, opp: null,
    myStake: [], oppStake: [], myAgree: null, oppAgree: null,
    stakes: null, game: null, settled: false,
  });
  sel = null;
  setupPick = { active: null, bench: [] };
}

// =====================================================================
// 小工具
// =====================================================================
let toastTimer;
function toast(msg, ms = 2600) {
  $("toast").textContent = msg;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").hidden = true), ms);
}
const byUid = (uid) => collection.find((c) => c.uid === uid);
const pub = (c) => ({ uid: c.uid, packId: c.packId, cardNo: c.cardNo, cardName: c.cardName, rare: c.rare });
const D = (name) => CardData.get(name);
const deckCards = () => deck.map(byUid).filter(Boolean);
const energyOf = () => deckEnergy || CardData.suggestEnergy(deckCards().map((c) => c.cardName));
const stakeKey = () => {
  const mine = [...S.myStake].sort().join(",");
  const theirs = S.oppStake.map((c) => c.uid).sort().join(",");
  return S.me === "p1" ? `${mine}|${theirs}` : `${theirs}|${mine}`;
};
const eIcon = (t) => `<i class="e e-${t}">${CardData.TYPE_NAME[t]}</i>`;
const costHTML = (cost) => [...cost].map(eIcon).join("");

function kindLabel(d) {
  if (!d) return "不能用";
  if (d.kind === "pokemon") return d.stage === 0 ? "基礎" : d.stage === 1 ? "1階" : "2階";
  return { item: "物品", supporter: "支援者", tool: "道具" }[d.kind];
}

function miniCard(c, extra = "") {
  const d = D(c.cardName);
  return `
    <div class="mini-card ${extra} ${d ? "" : "unplayable"}" data-uid="${esc(c.uid)}">
      <img src="${cardImg(c.packId, c.cardNo, c.rare)}" alt="" loading="lazy" />
      <span class="rare-badge">${esc(c.rare)}</span>
      <div class="mini-stats">${d?.kind === "pokemon" ? `${eIcon(d.type)}<span>HP ${d.hp}</span>` : `<span>${kindLabel(d)}</span>`}</div>
      <div class="mini-name">${esc(c.cardName)}</div>
    </div>`;
}

// 卡片說明（點卡片時顯示）
function detailHTML(name, unit) {
  const d = D(name);
  if (!d) return `<strong>${esc(name)}</strong><p class="muted">這張卡不能用在對戰。</p>`;
  if (d.kind !== "pokemon") return `<strong>${esc(d.name)}</strong> <span class="tag">${kindLabel(d)}</span><p>${esc(d.text)}</p>`;
  return `
    <div class="dt-head"><strong>${esc(d.name)}</strong>${d.ex ? `<span class="tag ex">${d.ex === 2 ? "超級 ex" : "ex"}</span>` : ""}
      <span class="tag">${CardData.STAGE_NAME[d.stage]}${d.from ? `（從 ${esc(d.from)}）` : ""}</span>
      ${eIcon(d.type)}<span>HP ${unit ? `${Math.max(0, unit.hp)}/${unit.maxHp}` : d.hp}</span></div>
    ${d.attacks.map((a) => `<div class="dt-atk"><span class="cost">${costHTML(a.cost)}</span><b>${esc(a.name)}</b><span class="dmg">${a.dmg || ""}${a.fx && a.fx.startsWith("coin") ? "+" : ""}</span><small>${esc(CardData.fxText(a.fx))}</small></div>`).join("")}
    <div class="muted small">弱點 ${d.weakness ? eIcon(d.weakness) + " +20" : "無"}・撤退 ${d.retreat}・被擊倒對手得 ${d.points} 分${unit?.tool ? `・道具：${esc(unit.tool)}` : ""}</div>`;
}

// =====================================================================
// 大廳：收藏、牌組、能量
// =====================================================================
async function loadMine() {
  collection = await Store.myCards();
  deck = await Store.getDeck();
  deckEnergy = await Store.getDeckEnergy();
}

async function renderLobby() {
  await loadMine();
  $("deckSize").textContent = $("ruleDeck").textContent = Battle.DECK_SIZE;
  $("ruleWin").textContent = Battle.WIN_POINTS;
  const errs = Battle.validateDeck(deckCards(), energyOf());
  $("deckCount").textContent = `（${deck.length} / ${Battle.DECK_SIZE}）`;
  $("deckErrors").innerHTML = errs.length ? errs.map((e) => `<div>⚠ ${esc(e)}</div>`).join("") : `<div class="ok">✅ 牌組可以對戰</div>`;

  // 能量屬性選擇
  const cur = energyOf();
  $("energyPick").innerHTML =
    CardData.ENERGY_TYPES.map((t) => `<button class="e-pick ${cur.includes(t) ? "on" : ""}" data-e="${t}">${eIcon(t)}</button>`).join("") +
    `<button class="btn-ghost small" id="energyAuto" ${deckEnergy ? "" : "disabled"}>自動</button>`;

  const sorted = [...collection].sort((a, b) => (D(b.cardName) ? 1 : 0) - (D(a.cardName) ? 1 : 0));
  $("collGrid").innerHTML = collection.length
    ? sorted.map((c) => miniCard(c, deck.includes(c.uid) ? "in-deck" : "")).join("")
    : `<p class="empty">還沒有任何卡。<a href="index.html">先去獎賞箱抽卡</a>（推薦「對戰補充箱」）。</p>`;
  $("hostBtn").disabled = !!errs.length;
  $("lobbyError").textContent = errs.length ? "牌組還不能對戰，請看左邊的提示" : "";

  const log = await Store.battleLog();
  $("battleLog").innerHTML = log.length
    ? log.slice(0, 8).map((l) => `<div>${l.won === true ? "🏆 勝" : l.won === false ? "💀 敗" : "🤝 平"}・vs ${esc(l.oppName)}${l.won === true ? `・獲得 ${l.gained.map((g) => esc(g.cardName)).join("、")}` : l.won === false ? `・失去 ${l.lost} 張` : ""}<span class="muted">・${new Date(l.at).toLocaleString("zh-TW")}</span></div>`).join("")
    : `<p class="muted">還沒有對戰過</p>`;
}

$("collGrid").addEventListener("click", async (e) => {
  const el = e.target.closest(".mini-card");
  if (!el) return;
  const c = byUid(el.dataset.uid);
  $("collDetail").innerHTML = detailHTML(c.cardName);
  if (!D(c.cardName)) return toast("這張卡不能放進對戰牌組");
  const inDeck = deck.includes(c.uid);
  if (!inDeck) {
    if (deck.length >= Battle.DECK_SIZE) return toast(`牌組最多 ${Battle.DECK_SIZE} 張`);
    if (deckCards().filter((x) => x.cardName === c.cardName).length >= Battle.MAX_COPIES) return toast(`同名卡最多 ${Battle.MAX_COPIES} 張`);
  }
  try {
    deck = await Store.saveDeck(inDeck ? deck.filter((u) => u !== c.uid) : [...deck, c.uid], Battle.DECK_SIZE);
    renderLobby();
  } catch (err) { toast(err.message); }
});

// 一鍵取得所有卡（每張各 1 張，原盒／散包除外；已經有的不會重複給）
$("grantAllBtn").addEventListener("click", async () => {
  const all = PACK_M6.cards
    .filter(([, , rare]) => rare !== "原盒" && rare !== "散包")
    .map(([cardNo, cardName, rare]) => ({ packId: PACK_M6.packId, cardNo, cardName, rare }));
  if (!confirm(`取得「${PACK_M6.packName}」全部 ${all.length} 張卡（每張 1 張，已經有的不會重複給）？`)) return;
  try {
    const added = await Store.grantCards(all);
    toast(added ? `🎁 取得了 ${added} 張新卡！` : "你已經擁有全部的卡了");
    renderLobby();
  } catch (err) { toast(err.message); }
});

$("energyPick").addEventListener("click", async (e) => {
  if (e.target.closest("#energyAuto")) { await Store.saveDeckEnergy(null); return renderLobby(); }
  const b = e.target.closest("[data-e]");
  if (!b) return;
  let cur = [...energyOf()];
  cur = cur.includes(b.dataset.e) ? cur.filter((t) => t !== b.dataset.e) : [...cur, b.dataset.e];
  if (cur.length > 3) return toast("能量屬性最多 3 種");
  if (!cur.length) return toast("至少要 1 種能量");
  await Store.saveDeckEnergy(cur);
  renderLobby();
});

// =====================================================================
// 建立 / 加入房間
// =====================================================================
function canBattle() {
  const errs = Battle.validateDeck(deckCards(), energyOf());
  if (errs.length) { $("lobbyError").textContent = errs[0]; return false; }
  if (collection.length <= deck.length) { $("lobbyError").textContent = "至少要有 1 張牌組以外的卡可以當賭注"; return false; }
  return true;
}

$("hostBtn").addEventListener("click", async () => {
  if (!canBattle()) return;
  $("lobbyError").textContent = "";
  $("hostBtn").disabled = true;
  try {
    const code = await Net.host();
    $("roomCode").textContent = code;
    $("roomBox").hidden = false;
  } catch (err) {
    $("lobbyError").textContent = err.message;
  } finally {
    $("hostBtn").disabled = false;
  }
});
$("cancelRoom").addEventListener("click", () => { Net.close(); $("roomBox").hidden = true; });

$("joinForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!canBattle()) return;
  $("lobbyError").textContent = "連線中…";
  try {
    await Net.join($("joinCode").value);
    $("lobbyError").textContent = "";
  } catch (err) {
    $("lobbyError").textContent = err.message;
  }
});

Net.on("connected", ({ role }) => {
  resetSession();
  S.role = role;
  S.me = role === "host" ? "p1" : "p2";
  $("roomBox").hidden = true;
  Net.send({ t: "hello", name: user.name, deck: deckCards().map(pub), energy: energyOf() });
  renderStake();
  show("vStake");
});
Net.on("error", (msg) => { if (!S.role) $("lobbyError").textContent = msg; else toast(msg); });
Net.on("close", () => {
  if (S.game && !S.game.winner) showResult(null, "對手斷線，這場不算。賭注卡都沒有移動。");
  else if (!S.game && S.role) { toast("對手離開了房間"); backToLobby(); }
});

$("leaveBtn").addEventListener("click", () => { Net.send({ t: "bye" }); backToLobby(); });
function backToLobby() {
  Net.close();
  resetSession();
  renderLobby();
  show("vLobby");
}

// =====================================================================
// 收到對手訊息
// =====================================================================
Net.on("message", (m) => {
  if (!m || typeof m !== "object") return;
  switch (m.t) {
    case "full":
      $("lobbyError").textContent = "這個房間已經有人在對戰了";
      Net.close();
      break;
    case "hello":
      S.opp = {
        name: String(m.name || "對手").slice(0, 30),
        deck: Array.isArray(m.deck) ? m.deck.slice(0, Battle.DECK_SIZE) : [],
        energy: Array.isArray(m.energy) ? m.energy.slice(0, 3) : [],
      };
      renderStake();
      break;
    case "stake":
      S.oppStake = Array.isArray(m.cards) ? m.cards.slice(0, 20) : [];
      S.myAgree = S.oppAgree = null;
      renderStake();
      break;
    case "agree":
      S.oppAgree = m.on ? m.key : null;
      renderStake();
      maybeStart();
      break;
    case "start":
      if (S.role !== "guest") return;
      S.stakes = m.stakes;
      setGame(m.state);
      show("vGame");
      break;
    case "action":
      if (S.role !== "host" || !S.game) return;
      try {
        const ns = Battle.act(S.game, "p2", m.action);
        Net.send({ t: "state", state: ns });
        setGame(ns);
      } catch (err) {
        Net.send({ t: "err", msg: err.message });
      }
      break;
    case "state":
      if (S.role !== "guest") return;
      setGame(m.state);
      break;
    case "err":
      toast(m.msg);
      break;
    case "bye":
      toast("對手離開了房間");
      if (!S.game) backToLobby();
      break;
  }
});

// =====================================================================
// 賭注與同意
// =====================================================================
function renderStake() {
  $("meName").textContent = user.name;
  $("oppName").textContent = S.opp ? S.opp.name : "連線中…";
  $("myStake").innerHTML = S.myStake.length ? S.myStake.map((uid) => miniCard(byUid(uid))).join("") : `<p class="muted">還沒放賭注</p>`;
  $("stakePicker").innerHTML = collection
    .filter((c) => !deck.includes(c.uid))
    .map((c) => miniCard(c, S.myStake.includes(c.uid) ? "picked" : ""))
    .join("") || `<p class="muted">沒有牌組以外的卡</p>`;
  $("oppStake").innerHTML = S.oppStake.length ? S.oppStake.map((c) => miniCard(c)).join("") : `<p class="muted">對手還沒放賭注</p>`;
  $("oppDeckInfo").innerHTML = S.opp ? `對手牌組 ${S.opp.deck.length} 張・能量 ${S.opp.energy.map(eIcon).join("")}` : "";

  const key = stakeKey();
  const meOk = S.myAgree === key, oppOk = S.oppAgree === key;
  const ready = S.myStake.length > 0 && S.oppStake.length > 0 && S.opp;
  $("agreeBtn").disabled = !ready;
  $("agreeBtn").textContent = meOk ? "取消同意" : "同意對戰";
  $("agreeStatus").innerHTML = `
    <span class="${meOk ? "ok" : ""}">${meOk ? "✅" : "⬜"} 我已同意</span>
    <span class="${oppOk ? "ok" : ""}">${oppOk ? "✅" : "⬜"} 對手已同意</span>
    ${!ready ? `<span class="muted">雙方都要放至少 1 張賭注</span>` : ""}`;
}

$("stakePicker").addEventListener("click", (e) => {
  const el = e.target.closest(".mini-card");
  if (!el || S.game) return;
  const uid = el.dataset.uid;
  if (deck.includes(uid)) return toast("牌組裡的卡不能當賭注");
  S.myStake = S.myStake.includes(uid) ? S.myStake.filter((u) => u !== uid) : [...S.myStake, uid];
  S.myAgree = S.oppAgree = null;
  Net.send({ t: "stake", cards: S.myStake.map((u) => pub(byUid(u))) });
  renderStake();
});

$("agreeBtn").addEventListener("click", () => {
  const key = stakeKey();
  S.myAgree = S.myAgree === key ? null : key;
  Net.send({ t: "agree", on: !!S.myAgree, key });
  renderStake();
  maybeStart();
});

function maybeStart() {
  if (S.role !== "host" || S.game) return;
  const key = stakeKey();
  if (S.myAgree !== key || S.oppAgree !== key) return;
  const oppDeckUids = new Set(S.opp.deck.map((c) => c.uid));
  if (S.oppStake.some((c) => oppDeckUids.has(c.uid))) return toast("對手的賭注卡在他的牌組裡，不能開始");
  try {
    S.stakes = { p1: S.myStake.map((u) => pub(byUid(u))), p2: S.oppStake };
    const g = Battle.newGame({
      p1: { name: user.name, deck: deckCards(), energy: energyOf() },
      p2: { name: S.opp.name, deck: S.opp.deck, energy: S.opp.energy },
    });
    Net.send({ t: "start", state: g, stakes: S.stakes });
    setGame(g);
    show("vGame");
  } catch (err) {
    toast(err.message, 4000);
  }
}

// =====================================================================
// 對戰：送出動作
// =====================================================================
function doAction(action) {
  if (!S.game) return;
  sel = null;
  if (S.role === "host") {
    try {
      const ns = Battle.act(S.game, "p1", action);
      Net.send({ t: "state", state: ns });
      setGame(ns);
    } catch (err) { toast(err.message); renderGame(); }
  } else {
    try { Battle.act(S.game, "p2", action); } catch (err) { toast(err.message); return renderGame(); }
    Net.send({ t: "action", action });
    renderGame();
  }
}

function setGame(g) {
  const prevTurn = S.game && S.game.turn;
  S.game = g;
  sel = null;
  renderGame();
  playEvents(g.events || []);
  if (g.phase === "play" && g.turn === S.me && prevTurn !== S.me && !g.winner) toast("輪到你了！", 1500);
}

// 擲硬幣、傷害數字等效果
function playEvents(events) {
  const coins = events.filter((e) => e.kind === "coin");
  if (coins.length) toast(coins.map((c) => `🪙 ${c.why}：${c.heads ? "正面" : "反面"}`).join("　"), 3000);
  events.filter((e) => e.kind === "dmg").forEach((e) => {
    const el = document.querySelector(`.unit[data-uid="${CSS.escape(e.uid)}"]`);
    if (!el) return;
    el.classList.add("hit");
    const f = document.createElement("span");
    f.className = "dmg-float";
    f.textContent = `-${e.n}`;
    el.appendChild(f);
  });
}

// =====================================================================
// 對戰：畫面
// =====================================================================
function unitHTML(u, opts = {}) {
  if (!u) return `<div class="unit empty ${opts.cls || ""}" ${opts.attr || ""}>${opts.label || ""}</div>`;
  const pct = Math.max(0, (u.hp / u.maxHp) * 100);
  const st = { poison: "☠ 中毒", sleep: "💤 睡眠", para: "⚡ 麻痺" }[u.status];
  return `
    <div class="unit ${opts.cls || ""}" data-uid="${esc(u.uid)}" ${opts.attr || ""}>
      <img src="${cardImg(u.card.packId, u.card.cardNo, u.card.rare)}" alt="" />
      <span class="type-dot">${eIcon(u.type)}</span>
      ${u.ex ? `<span class="ex-tag">${u.ex === 2 ? "超級ex" : "ex"}</span>` : ""}
      ${st ? `<span class="status-tag">${st}</span>` : ""}
      <div class="unit-info">
        <div class="unit-name">${esc(u.name)}${u.tool ? " 🎒" : ""}</div>
        <div class="hpbar"><span style="width:${pct}%" class="${pct < 30 ? "low" : ""}"></span></div>
        <div class="unit-nums"><span>HP ${Math.max(0, u.hp)}/${u.maxHp}</span></div>
        <div class="energies">${u.energies.map(eIcon).join("") || `<span class="muted">無能量</span>`}</div>
      </div>
    </div>`;
}

function handCardHTML(c, i, opts) {
  const d = D(c.cardName);
  return `
    <button class="hand-card ${opts.cls || ""}" data-hand="${i}" ${opts.disabled ? "disabled" : ""}>
      <img src="${cardImg(c.packId, c.cardNo, c.rare)}" alt="" />
      <span class="hand-kind">${kindLabel(d)}</span>
      ${opts.tag ? `<span class="hand-tag">${opts.tag}</span>` : ""}
      <span class="hand-name">${esc(c.cardName)}</span>
    </button>`;
}

function pointsHTML(n) {
  return `<span class="points">${"●".repeat(Math.min(n, Battle.WIN_POINTS))}${"○".repeat(Math.max(0, Battle.WIN_POINTS - n))}</span>`;
}

// 目前選取狀態下，哪些目標可以點
function targetable(zone, i) {
  const g = S.game, me = g.players[S.me], op = g.players[Battle.other(S.me)];
  const mine = zone === "active" ? !!me.active : zone === "bench" ? !!me.bench[i] : false;
  if (g.pending[0] === S.me) return zone === "bench" && mine;
  if (!sel) return false;
  if (sel.kind === "energy") return mine;
  if (sel.kind === "retreat") return zone === "bench" && mine;
  if (sel.kind === "hand") {
    const d = D(me.hand[sel.i].cardName);
    if (d.kind === "pokemon" && d.stage > 0) {
      const u = zone === "active" ? me.active : zone === "bench" ? me.bench[i] : null;
      return !!u && u.name === d.from;
    }
    if (d.target === "own") return mine;
    if (d.target === "oppBench") return zone === "oppBench" && !!op.bench[i];
  }
  return false;
}

function renderGame() {
  const g = S.game;
  if (!g) return;
  const me = g.players[S.me], op = g.players[Battle.other(S.me)];
  const setup = g.phase === "setup";
  const myTurn = !setup && g.turn === S.me && !g.winner && !g.pending.length;
  const mustPromote = g.pending[0] === S.me;
  const T = (zone, i) => (targetable(zone, i) ? " target" : "");

  let banner;
  if (g.winner) banner = "對戰結束";
  else if (setup) banner = me.ready ? "等待對手準備…" : "準備：點手牌中的基礎寶可夢，第 1 隻是戰鬥寶可夢，之後的放備戰（最多 3）";
  else if (mustPromote) banner = "你的戰鬥寶可夢被擊倒了，請點備戰區選一隻上場";
  else if (g.pending.length) banner = "等待對手選擇上場的寶可夢…";
  else if (myTurn) banner = sel ? selHint() : `你的回合（第 ${g.turnNo} 回合）`;
  else banner = `對手回合…（第 ${g.turnNo} 回合）`;

  // 對手區（準備階段不顯示對手的選擇）
  const oppSide = setup
    ? `<div class="opp-wait">${op.ready ? "對手準備好了" : "對手準備中…"}</div>`
    : `<div class="bench">${[0, 1, 2].map((i) => unitHTML(op.bench[i], { cls: "small" + T("oppBench", i), attr: `data-zone="oppBench" data-i="${i}"` })).join("")}</div>
       <div class="active-slot">${unitHTML(op.active, { cls: "big", attr: `data-zone="oppActive"`, label: "—" })}</div>`;

  // 自己的場（準備階段顯示預選）
  let myActive = me.active, myBench = me.bench;
  if (setup && !me.ready) {
    const fake = (i) => { const c = me.hand[i]; const d = D(c.cardName); return { uid: c.uid, card: c, name: d.name, type: d.type, ex: d.ex, hp: d.hp, maxHp: d.hp, energies: [], status: null }; };
    myActive = setupPick.active != null ? fake(setupPick.active) : null;
    myBench = setupPick.bench.map(fake);
  }

  // 招式按鈕
  const a = me.active;
  const atkBtns = !setup && a ? a.attacks.map((at, i) => {
    const ok = myTurn && Battle.canPay(a.energies, at.cost) && a.status !== "sleep" && a.status !== "para";
    return `<button class="atk-btn" data-atk="${i}" ${ok ? "" : "disabled"}>
      <span class="cost">${costHTML(at.cost)}</span><b>${esc(at.name)}</b><span class="dmg">${at.dmg || ""}${at.fx && at.fx.startsWith("coin") ? "+" : ""}</span>
      ${at.fx ? `<small>${esc(CardData.fxText(at.fx))}</small>` : ""}</button>`;
  }).join("") : "";
  const retreatCost = a ? Math.max(0, a.retreat - me.t.retreatMinus) : 0;

  $("board").innerHTML = `
    <div class="side-head opp-head">
      <strong>${esc(op.name)}</strong>${pointsHTML(op.points)}
      <span class="muted">手牌 ${op.hand.length}・牌庫 ${op.deck.length}</span>
      <span class="ez">能量 ${op.energyTypes.map(eIcon).join("")}</span>
    </div>
    <div class="side opp">${oppSide}</div>

    <div class="turn-bar ${myTurn || mustPromote || (setup && !me.ready) ? "mine" : ""}">${esc(banner)}</div>

    <div class="side me">
      <div class="active-slot">
        ${unitHTML(myActive, { cls: "big" + T("active") + (sel?.kind === "retreat" ? " retreating" : ""), attr: `data-zone="active"`, label: setup ? "戰鬥寶可夢" : "—" })}
        ${!setup ? `
        <div class="energy-zone ${myTurn && me.energy.cur && !me.t.energy ? "ready" : ""} ${sel?.kind === "energy" ? "selected" : ""}" id="energyZone">
          <div class="ez-label">能量區</div>
          <div class="ez-cur">${me.energy.cur && !me.t.energy ? eIcon(me.energy.cur) : `<span class="muted">${me.t.energy ? "已貼" : "—"}</span>`}</div>
          <div class="ez-next">下一個 ${eIcon(me.energy.next)}</div>
        </div>` : ""}
      </div>
      <div class="bench">${[0, 1, 2].map((i) => unitHTML(myBench[i], { cls: "small" + T("bench", i), attr: `data-zone="bench" data-i="${i}"`, label: setup ? "備戰" : "" })).join("")}</div>
    </div>

    <div class="side-head">
      <strong>${esc(me.name)}（我）</strong>${pointsHTML(me.points)}
      <span class="muted">牌庫 ${me.deck.length}</span>
      ${!setup ? `<span class="muted">${me.t.supporter ? "支援者已用" : "支援者可用"}</span>` : ""}
    </div>

    <div class="hand">
      ${me.hand.map((c, i) => {
        if (setup) {
          const d = D(c.cardName);
          const basic = d && d.kind === "pokemon" && d.stage === 0;
          const tag = setupPick.active === i ? "戰鬥" : setupPick.bench.includes(i) ? "備戰" : "";
          return handCardHTML(c, i, { disabled: me.ready || !basic, tag, cls: tag ? "chosen" : "" });
        }
        return handCardHTML(c, i, { disabled: !myTurn, cls: sel?.kind === "hand" && sel.i === i ? "chosen" : "" });
      }).join("") || `<span class="muted">沒有手牌</span>`}
    </div>

    <div class="actions">
      ${setup
        ? `<button class="btn-primary" id="readyBtn" ${me.ready || setupPick.active == null ? "disabled" : ""}>準備好了</button>`
        : `${atkBtns}
           <button class="btn-ghost" id="retreatBtn" ${myTurn && me.bench.length && !me.t.retreat ? "" : "disabled"}>撤退（丟 ${retreatCost} 能量）</button>
           <button class="btn-ghost" id="endBtn" ${myTurn ? "" : "disabled"}>結束回合</button>`}
      ${sel ? `<button class="btn-ghost" id="cancelSel">取消選取</button>` : ""}
      <button class="btn-danger" id="giveUpBtn" ${g.winner ? "disabled" : ""}>投降</button>
    </div>

    <div class="detail-box" id="detailBox">點任何一張卡可以看詳細資料</div>
    <div class="game-log">${g.log.slice(-10).reverse().map((l) => `<div>${esc(l)}</div>`).join("")}</div>
  `;

  bindGame();
  if (g.winner) finish();
}

function selHint() {
  const me = S.game.players[S.me];
  if (sel.kind === "energy") return "點自己的一隻寶可夢貼上能量";
  if (sel.kind === "retreat") return "點備戰區的寶可夢換上場";
  const d = D(me.hand[sel.i].cardName);
  if (d.kind === "pokemon") return `點要進化的「${d.from}」`;
  if (d.target === "own") return `點自己的寶可夢使用「${d.name}」`;
  if (d.target === "oppBench") return `點對手的備戰寶可夢使用「${d.name}」`;
  return "";
}

function bindGame() {
  const g = S.game, me = g.players[S.me], op = g.players[Battle.other(S.me)];
  const board = $("board");

  // 手牌
  board.querySelectorAll("[data-hand]").forEach((b) => (b.onclick = () => {
    const i = Number(b.dataset.hand);
    const c = me.hand[i];
    $("detailBox").innerHTML = detailHTML(c.cardName);
    if (g.phase === "setup") return setupToggle(i);
    const d = D(c.cardName);
    if (d.kind === "pokemon" && d.stage === 0) return doAction({ type: "play", hand: i });
    if (d.kind === "pokemon" || d.target !== "none") {
      sel = sel?.kind === "hand" && sel.i === i ? null : { kind: "hand", i };
      return renderGame();
    }
    if (confirm(`使用「${d.name}」？\n${d.text}`)) doAction({ type: "play", hand: i });
  }));

  // 場上的寶可夢
  board.querySelectorAll(".unit[data-zone]").forEach((el) => (el.onclick = () => {
    const zone = el.dataset.zone, i = Number(el.dataset.i);
    const u = zone === "active" ? me.active : zone === "bench" ? me.bench[i] : zone === "oppActive" ? op.active : zone === "oppBench" ? op.bench[i] : null;
    if (g.phase === "setup") {
      if (zone === "active" && setupPick.active != null) { setupPick = { active: null, bench: setupPick.bench }; renderGame(); }
      if (zone === "bench" && setupPick.bench[i] != null) { setupPick.bench.splice(i, 1); renderGame(); }
      return;
    }
    if (u) $("detailBox").innerHTML = detailHTML(u.name, u);
    if (g.pending[0] === S.me && zone === "bench" && u) return doAction({ type: "promote", bench: i });
    if (!sel || !targetable(zone, i)) return;
    const target = zone === "active" ? { zone: "active" } : zone === "bench" ? { zone: "bench", i } : { zone: "oppBench", i };
    if (sel.kind === "energy") return doAction({ type: "energy", target });
    if (sel.kind === "retreat") return doAction({ type: "retreat", bench: i });
    if (sel.kind === "hand") return doAction({ type: "play", hand: sel.i, target });
  }));

  const ez = $("energyZone");
  if (ez) ez.onclick = () => {
    if (!(g.turn === S.me && !g.pending.length && me.energy.cur && !me.t.energy)) return toast(me.t.energy ? "這回合已經貼過能量" : "現在沒有可用的能量");
    sel = sel?.kind === "energy" ? null : { kind: "energy" };
    renderGame();
  };

  board.querySelectorAll("[data-atk]").forEach((b) => (b.onclick = () => doAction({ type: "attack", i: Number(b.dataset.atk) })));
  if ($("retreatBtn")) $("retreatBtn").onclick = () => { sel = sel?.kind === "retreat" ? null : { kind: "retreat" }; renderGame(); };
  if ($("endBtn")) $("endBtn").onclick = () => doAction({ type: "end" });
  if ($("cancelSel")) $("cancelSel").onclick = () => { sel = null; renderGame(); };
  if ($("readyBtn")) $("readyBtn").onclick = () => doAction({ type: "setup", active: setupPick.active, bench: setupPick.bench });
  $("giveUpBtn").onclick = () => { if (confirm("確定投降？投降就輸了，賭注卡會給對手。")) doAction({ type: "surrender" }); };
}

function setupToggle(i) {
  if (setupPick.active === i) setupPick.active = null;
  else if (setupPick.bench.includes(i)) setupPick.bench = setupPick.bench.filter((x) => x !== i);
  else if (setupPick.active == null) setupPick.active = i;
  else if (setupPick.bench.length < Battle.BENCH_MAX) setupPick.bench.push(i);
  else return toast(`備戰最多 ${Battle.BENCH_MAX} 隻`);
  renderGame();
}

// =====================================================================
// 結算
// =====================================================================
async function finish() {
  if (S.settled) return;
  S.settled = true;
  const g = S.game;
  const oppKey = Battle.other(S.me);
  const won = g.winner === "draw" ? null : g.winner === S.me;
  const myStakeCards = S.stakes[S.me];
  const oppStakeCards = S.stakes[oppKey];
  await Store.settleBattle({ gameId: g.id, won, myStakeUids: myStakeCards.map((c) => c.uid), oppStakeCards, oppName: g.players[oppKey].name });
  setTimeout(() => {
    showResult(won,
      won === true ? `你拿走了 ${esc(g.players[oppKey].name)} 的賭注卡：`
      : won === false ? "你的賭注卡被對手拿走了："
      : "平手，賭注卡都沒有移動。",
      won === true ? oppStakeCards : won === false ? myStakeCards : []);
  }, 1200);
}

function showResult(won, text, cards = []) {
  Net.close();
  $("vResult").innerHTML = `
    <h2 class="result-title">${won === true ? "🏆 你贏了！" : won === false ? "💀 你輸了" : "🤝 沒有勝負"}</h2>
    <p>${text}</p>
    <div class="stake-picked center">${cards.map((c) => miniCard(c)).join("")}</div>
    <button class="btn-primary" id="againLobby">回到大廳</button>`;
  $("againLobby").onclick = backToLobby;
  show("vResult");
}

// =====================================================================
// 初始化
// =====================================================================
(async () => {
  user = await Store.currentUser();
  $("userArea").innerHTML = user
    ? `${user.wallet ? `<span class="wallet-badge">🦊 ${esc(user.name)}</span>` : `<span>👤 ${esc(user.name)}</span>`}`
    : "";
  if (!user) return show("vLogin");
  await renderLobby();
  show("vLobby");
})();

window.addEventListener("beforeunload", (e) => {
  if (S.game && !S.game.winner) { e.preventDefault(); e.returnValue = ""; }
});
