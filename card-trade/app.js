// ===== 假資料（之後換成 API） =====
const games = Array.from({ length: 10 }, (_, i) => ({
  name: `遊戲 ${i + 1}`,
  badge: i < 4 ? "即將發售" : i < 9 ? "新發售" : "",
}));

// ===== 遊戲分類列 =====
function renderGames() {
  const list = document.getElementById("gameList");
  list.innerHTML = games
    .map(
      (g) => `
      <div class="game-item">
        <div class="game-icon">${g.badge ? `<span class="game-badge">${g.badge}</span>` : ""}</div>
        <div>${g.name}</div>
      </div>`
    )
    .join("");
}

// ===== 兩欄瀑布流：每張卡放到較矮的那一欄 =====
const colLeft = document.getElementById("colLeft");
const colRight = document.getElementById("colRight");
let page = 0;
let loading = false;

function createCard() {
  const h = 160 + Math.floor(Math.random() * 140); // 佔位圖高度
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

function loadMore(count = 10) {
  if (loading) return;
  loading = true;
  for (let i = 0; i < count; i++) {
    const target = colLeft.offsetHeight <= colRight.offsetHeight ? colLeft : colRight;
    target.appendChild(createCard());
  }
  page++;
  loading = false;
}

// 捲到底自動載入
window.addEventListener("scroll", () => {
  if (window.innerHeight + window.scrollY >= document.body.offsetHeight - 300) loadMore();
});

// ===== 分頁切換（共用） =====
function bindTabs(selector) {
  document.querySelectorAll(selector).forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(selector).forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      // TODO: 依分頁重新載入資料
      colLeft.innerHTML = colRight.innerHTML = "";
      loadMore();
    });
  });
}

// ===== 浮動元素 / 彈窗 =====
document.getElementById("floatClose").addEventListener("click", (e) => {
  e.stopPropagation();
  document.getElementById("floatBtn").style.display = "none";
});
document.getElementById("modalClose").addEventListener("click", () => {
  document.getElementById("modal").classList.remove("show");
});
document.getElementById("searchForm").addEventListener("submit", (e) => {
  e.preventDefault();
  // TODO: 搜尋
});

// ===== 初始化 =====
renderGames();
bindTabs(".top-tab");
bindTabs(".post-tab");
loadMore(12);
document.getElementById("modal").classList.add("show");
