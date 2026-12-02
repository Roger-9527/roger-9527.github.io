const $ = (id) => document.getElementById(id);
const V = ["vLogin", "vLobby", "vStake", "vGame", "vResult"];
const show = (name) => V.forEach((v) => ($(v).hidden = v !== name));

let user = null;
let collection = [];   // 我的收藏
let deck = [];         // 牌組 uid
const S = {};          // 這一場的連線 / 對戰狀態
resetSession();

function resetSession() {
  Object.assign(S, {
    role: null,          // 'host' | 'guest'
    me: null,            // 'p1'(房主) | 'p2'(加入者)
    opp: null,           // 對手 hello：{ name, deck:[cards] }
    myStake: [],         // 我的賭注 uid
    oppStake: [],        // 對手的賭注卡（完整資料）
    myAgree: null,       // 我同意時的 key
    oppAgree: null,      // 對手同意時的 key
    stakes: null,        // 開打時鎖定的賭注 { p1:[cards], p2:[cards] }
    game: null,
    settled: false,
  });
}

// ---------- 小工具 ----------
let toastTimer;
function toast(msg) {
  $("toast").textContent = msg;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").hidden = true), 2600);
}
const byUid = (uid) => collection.find((c) => c.uid === uid);
const pub = (c) => ({ uid: c.uid, packId: c.packId, cardNo: c.cardNo, cardName: c.cardName, rare: c.rare });
const stakeKey = () => {
  const mine = [...S.myStake].sort().join(",");
  const theirs = S.oppStake.map((c) => c.uid).sort().join(",");
  return S.me === "p1" ? `${mine}|${theirs}` : `${theirs}|${mine}`;
};

function miniCard(c, extra = "") {
  const st = Battle.stats(c);
  return `
    <div class="mini-card ${extra}" data-uid="${esc(c.uid)}">
      <img src="${cardImg(c.packId, c.cardNo, c.rare)}" alt="" loading="lazy" />
      <span class="rare-badge">${esc(c.rare)}</span>
      <div class="mini-stats"><span>❤ ${st.hp}</span><span>⚔ ${st.atk}</span><span>⚡${st.cost}</span></div>
      <div class="mini-name">${esc(c.cardName)}</div>
    </div>`;
}

// =====================================================================
// 大廳：收藏與牌組
// =====================================================================
async function loadMine() {
  collection = await Store.myCards();
  deck = await Store.getDeck();
}

async function renderLobby() {
  await loadMine();
  $("deckSize").textContent = $("ruleDeck").textContent = Battle.DECK_SIZE;
  $("ruleWin").textContent = Battle.WIN_POINTS;
  $("deckCount").textContent = `（${deck.length} / ${Battle.DECK_SIZE}）`;
  $("collGrid").innerHTML = collection.length
    ? collection.map((c) => miniCard(c, deck.includes(c.uid) ? "in-deck" : "")).join("")
    : `<p class="empty">還沒有任何卡。<a href="index.html">先去獎賞箱抽卡</a>，至少要 ${Battle.DECK_SIZE + 1} 張（牌組 ${Battle.DECK_SIZE} 張＋賭注 1 張）。</p>`;
  $("hostBtn").disabled = deck.length !== Battle.DECK_SIZE;
  if (deck.length !== Battle.DECK_SIZE) $("lobbyError").textContent = `牌組要剛好 ${Battle.DECK_SIZE} 張才能對戰`;
  else $("lobbyError").textContent = "";

  const log = await Store.battleLog();
  $("battleLog").innerHTML = log.length
    ? log.slice(0, 8).map((l) => `<div>${l.won === true ? "🏆 勝" : l.won === false ? "💀 敗" : "🤝 平"}・vs ${esc(l.oppName)}${l.won === true ? `・獲得 ${l.gained.map((g) => esc(g.cardName)).join("、")}` : l.won === false ? `・失去 ${l.lost} 張` : ""}<span class="muted">・${new Date(l.at).toLocaleString("zh-TW")}</span></div>`).join("")
    : `<p class="muted">還沒有對戰過</p>`;
}

$("collGrid").addEventListener("click", async (e) => {
  const el = e.target.closest(".mini-card");
  if (!el) return;
  const uid = el.dataset.uid;
  const next = deck.includes(uid) ? deck.filter((u) => u !== uid) : [...deck, uid];
  if (next.length > Battle.DECK_SIZE) return toast(`牌組最多 ${Battle.DECK_SIZE} 張`);
  try {
    deck = await Store.saveDeck(next, Battle.DECK_SIZE);
    renderLobby();
  } catch (err) { toast(err.message); }
});

// =====================================================================
// 建立 / 加入房間
// =====================================================================
function canBattle() {
  if (deck.length !== Battle.DECK_SIZE) { $("lobbyError").textContent = `牌組要剛好 ${Battle.DECK_SIZE} 張才能對戰`; return false; }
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
    $("roomStatus").textContent = "等待對手加入…";
  } catch (err) {
    $("lobbyError").textContent = err.message;
  } finally {
    $("hostBtn").disabled = deck.length !== Battle.DECK_SIZE;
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
  Net.send({ t: "hello", name: user.name, deck: deck.map((uid) => pub(byUid(uid))) });
  renderStake();
  show("vStake");
});
Net.on("error", (msg) => { if (!S.role) $("lobbyError").textContent = msg; else toast(msg); });
Net.on("close", () => {
  if (S.game && !S.game.winner) {
    toast("對手斷線了，這場不算，賭注不會移動");
    showResult(null, "對手斷線，這場不算。賭注卡都沒有移動。");
  } else if (!S.game) {
    toast("對手離開了房間");
    backToLobby();
  }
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
      S.opp = { name: String(m.name || "對手").slice(0, 30), deck: Array.isArray(m.deck) ? m.deck.slice(0, Battle.DECK_SIZE) : [] };
      renderStake();
      break;
    case "stake":
      S.oppStake = Array.isArray(m.cards) ? m.cards.slice(0, 20) : [];
      S.myAgree = S.oppAgree = null; // 賭注改變 → 雙方都要重新同意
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
      S.game = m.state;
      show("vGame");
      renderGame();
      break;
    case "action":
      if (S.role !== "host" || !S.game) return;
      try {
        S.game = Battle.act(S.game, "p2", m.action);
        Net.send({ t: "state", state: S.game });
        renderGame();
      } catch (err) {
        Net.send({ t: "err", msg: err.message });
      }
      break;
    case "state":
      if (S.role !== "guest") return;
      S.game = m.state;
      renderGame();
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
  $("oppDeckInfo").textContent = S.opp ? `對手牌組 ${S.opp.deck.length} 張` : "";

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

// 房主確認雙方同意同一組賭注後開打
function maybeStart() {
  if (S.role !== "host" || S.game) return;
  const key = stakeKey();
  if (S.myAgree !== key || S.oppAgree !== key) return;
  const oppDeckUids = new Set(S.opp.deck.map((c) => c.uid));
  if (S.oppStake.some((c) => oppDeckUids.has(c.uid))) return toast("對手的賭注卡在他的牌組裡，不能開始");
  if (S.opp.deck.length !== Battle.DECK_SIZE) return toast(`對手牌組不是 ${Battle.DECK_SIZE} 張`);
  try {
    S.stakes = { p1: S.myStake.map((u) => pub(byUid(u))), p2: S.oppStake };
    S.game = Battle.newGame({
      p1: { name: user.name, deck: deck.map((u) => byUid(u)) },
      p2: { name: S.opp.name, deck: S.opp.deck },
    });
    Net.send({ t: "start", state: S.game, stakes: S.stakes });
    show("vGame");
    renderGame();
  } catch (err) {
    toast(err.message);
  }
}

// =====================================================================
// 對戰畫面
// =====================================================================
function unitHTML(u, opts = {}) {
  if (!u) return `<div class="unit empty">${opts.label || "空"}</div>`;
  const pct = Math.max(0, (u.hp / u.maxHp) * 100);
  return `
    <div class="unit ${opts.cls || ""}" ${opts.attr || ""}>
      <img src="${cardImg(u.packId, u.cardNo, u.rare)}" alt="" />
      <span class="rare-badge">${esc(u.rare)}</span>
      <div class="unit-info">
        <div class="unit-name">${esc(u.cardName)}</div>
        <div class="hpbar"><span style="width:${pct}%" class="${pct < 30 ? "low" : ""}"></span></div>
        <div class="unit-nums"><span>❤ ${Math.max(0, u.hp)}/${u.maxHp}</span><span>⚔ ${u.atk}</span></div>
        <div class="energy">${"⚡".repeat(Math.min(u.energy, 6))}<span class="muted">/${u.cost}</span></div>
      </div>
    </div>`;
}

function renderGame() {
  const g = S.game;
  if (!g) return;
  const me = g.players[S.me], op = g.players[Battle.other(S.me)];
  const myTurn = g.turn === S.me && !g.winner;
  const canAttack = myTurn && me.active && op.active && me.active.energy >= me.active.cost && g.turnNo > 1;

  $("board").innerHTML = `
    <div class="side opp">
      <div class="side-head">
        <strong>${esc(op.name)}</strong>
        <span class="points">${"●".repeat(op.points)}${"○".repeat(Math.max(0, Battle.WIN_POINTS - op.points))}</span>
        <span class="muted">手牌 ${op.hand.length}・牌庫 ${op.deck.length}</span>
      </div>
      <div class="bench">${[0, 1, 2].map((i) => unitHTML(op.bench[i], { cls: "small", label: "備戰" })).join("")}</div>
      <div class="active-slot">${unitHTML(op.active, { cls: "big" + (g.lastHit && g.lastHit.by === S.me ? " hit" : ""), label: "沒有戰鬥卡" })}</div>
    </div>

    <div class="turn-bar ${myTurn ? "mine" : ""}">
      ${g.winner ? "對戰結束" : myTurn ? `你的回合（第 ${g.turnNo} 回合）` : `對手回合…（第 ${g.turnNo} 回合）`}
    </div>

    <div class="side me">
      <div class="active-slot">${unitHTML(me.active, { cls: "big" + (g.lastHit && g.lastHit.by !== S.me ? " hit" : ""), label: "沒有戰鬥卡" })}</div>
      <div class="bench">${[0, 1, 2].map((i) => unitHTML(me.bench[i], { cls: "small" + (myTurn && me.bench[i] && !g.retreated ? " clickable" : ""), label: "備戰", attr: me.bench[i] ? `data-bench="${i}"` : "" })).join("")}</div>
      <div class="side-head">
        <strong>${esc(me.name)}（我）</strong>
        <span class="points">${"●".repeat(me.points)}${"○".repeat(Math.max(0, Battle.WIN_POINTS - me.points))}</span>
        <span class="muted">牌庫 ${me.deck.length}</span>
      </div>
      <div class="hand">
        ${me.hand.map((c, i) => `<button class="hand-card" data-hand="${i}" ${myTurn ? "" : "disabled"}>${unitHTML(c, { cls: "small" })}<span class="hand-tip">${me.active ? "放到備戰" : "上場"}</span></button>`).join("") || `<span class="muted">沒有手牌</span>`}
      </div>
      <div class="actions">
        <button class="btn-primary" id="atkBtn" ${canAttack ? "" : "disabled"}>⚔ 攻擊${me.active ? `（${me.active.atk}）` : ""}</button>
        <button class="btn-ghost" id="endBtn" ${myTurn ? "" : "disabled"}>結束回合</button>
        <button class="btn-danger" id="giveUpBtn" ${g.winner ? "disabled" : ""}>投降</button>
      </div>
      ${myTurn && me.bench.length && !g.retreated ? `<p class="muted small">點備戰區的卡可以撤退交換（每回合 1 次）</p>` : ""}
    </div>

    <div class="game-log">${g.log.slice(-8).reverse().map((l) => `<div>${esc(l)}</div>`).join("")}</div>
  `;

  $("atkBtn").onclick = () => doAction({ type: "attack" });
  $("endBtn").onclick = () => doAction({ type: "end" });
  $("giveUpBtn").onclick = () => { if (confirm("確定投降？投降就輸了，賭注卡會給對手。")) doAction({ type: "surrender" }); };
  $("board").querySelectorAll("[data-hand]").forEach((b) => (b.onclick = () => doAction({ type: "bench", hand: Number(b.dataset.hand) })));
  $("board").querySelectorAll("[data-bench]").forEach((b) => (b.onclick = () => { if (myTurn && !g.retreated) doAction({ type: "retreat", bench: Number(b.dataset.bench) }); }));

  if (g.winner) finish();
}

function doAction(action) {
  if (!S.game) return;
  if (S.role === "host") {
    try {
      S.game = Battle.act(S.game, "p1", action);
      Net.send({ t: "state", state: S.game });
      renderGame();
    } catch (err) { toast(err.message); }
  } else {
    // 加入者：先在本地檢查一次，避免明顯不合法的動作
    try { Battle.act(S.game, "p2", action); } catch (err) { return toast(err.message); }
    Net.send({ t: "action", action });
  }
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
  }, 900);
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
