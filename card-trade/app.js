// ===== 假資料（之後換成 API） =====
const games = Array.from({ length: 12 }, (_, i) => ({
  name: `遊戲 ${i + 1}`,
  badge: i < 4 ? "即將發售" : i < 9 ? "新發售" : "",
}));

// ===== 遊戲分類列 =====
function renderGames() {
  document.getElementById("gameList").innerHTML = games
    .map(
      (g) => `
      <div class="game-item">
        <div class="game-icon">${g.badge ? `<span class="game-badge">${g.badge}</span>` : ""}</div>
        <div>${g.name}</div>
      </div>`
    )
    .join("");
}

// ===== 瀑布流：欄數依寬度，每張卡放進最矮的那一欄 =====
const feed = document.getElementById("feed");
let cards = []; // 已產生的卡片資料（高度），換欄數時重排用
let cols = [];

function getColCount() {
  const w = feed.clientWidth;
  if (w < 640) return 2;
  if (w < 900) return 3;
  return 4;
}

function buildCols() {
  const n = getColCount();
  if (cols.length === n) return false;
  feed.innerHTML = "";
  cols = Array.from({ length: n }, () => {
    const c = document.createElement("div");
    c.className = "feed-col";
    feed.appendChild(c);
    return c;
  });
  return true;
}

function createCard(h) {
  const el = document.createElement("div");
  el.className = "card";
  el.innerHTML = `
    <div class="card-img" style="height:${h}px"></div>
    <div class="card-body">
      <div class="card-title"></div>
      <div class="card-meta"><span class="avatar"></span><span>♡ 0</span></div>
    </div>`;
  return el;
}

function placeCard(h) {
  const shortest = cols.reduce((a, b) => (a.offsetHeight <= b.offsetHeight ? a : b));
  shortest.appendChild(createCard(h));
}

function loadMore(count = 12) {
  for (let i = 0; i < count; i++) {
    const h = 160 + Math.floor(Math.random() * 140); // 佔位圖高度
    cards.push(h);
    placeCard(h);
  }
}

function relayout() {
  if (buildCols()) cards.forEach(placeCard);
}

// 捲到底自動載入
window.addEventListener("scroll", () => {
  if (window.innerHeight + window.scrollY >= document.body.offsetHeight - 300) loadMore();
});
window.addEventListener("resize", relayout);

// ===== 分頁切換（共用） =====
function bindTabs(selector) {
  document.querySelectorAll(selector).forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(selector).forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      // TODO: 依分頁重新載入資料
      cards = [];
      cols = [];
      buildCols();
      loadMore();
    });
  });
}

document.getElementById("searchForm").addEventListener("submit", (e) => {
  e.preventDefault();
  // TODO: 搜尋
});

// ===== 初始化 =====
renderGames();
bindTabs(".top-tab");
bindTabs(".post-tab");
buildCols();
loadMore(16);
