// ===== 版本清單（目前只有 M6 有真實資料，其餘為佔位） =====
const packs = [
  { name: "綠寶石風暴", data: PACK_M6 },
  ...Array.from({ length: 8 }, (_, i) => ({ name: `版本 ${i + 2}`, data: null })),
];

const RARE_ORDER = ["MUR", "SAR", "SR", "AR", "RR", "R", "U", "C", "原盒", "散包"];

const state = { pack: packs[0], rare: "全部", sort: "no", keyword: "" };
let boxes = []; // 上架中的獎賞箱（來自 store.js）

// 某張卡出現在幾個還沒抽完的獎賞箱裡
function inBoxes(packId, no, rare) {
  return boxes.filter(
    (b) => Store.remainingOf(b) > 0 && b.prizes.some((p) => p.packId === packId && p.cardNo === no && p.rare === rare)
  ).length;
}

// ===== 獎賞箱列表 =====
let boxFilter = "open";
function renderBoxes() {
  const shown = boxFilter === "open" ? boxes.filter((b) => Store.remainingOf(b) > 0) : boxes;
  const row = document.getElementById("boxRow");
  if (!shown.length) {
    row.innerHTML = `
      <div class="box-empty">
        <p>${boxes.length ? "目前沒有抽獎中的獎賞箱" : "還沒有獎賞箱"}</p>
        <a class="btn-primary" href="admin.html">＋ 開一個獎賞箱</a>
      </div>`;
    return;
  }
  row.innerHTML = shown
    .map((b) => {
      const top = b.prizes[0];
      const total = Store.totalOf(b), left = Store.remainingOf(b);
      return `
      <a class="listing-card" href="kuji.html?id=${b.id}">
        <div class="lc-img">
          <img src="${cardImg(top.packId, top.cardNo, top.rare)}" alt="" loading="lazy" />
          <span class="tier-badge">A賞</span>
          ${left === 0 ? `<span class="sold-out">已抽完</span>` : ""}
        </div>
        <div class="lc-body">
          <div class="lc-name">${esc(b.title)}</div>
          <div><span class="price">$${b.price.toLocaleString()}</span> / 抽</div>
          <div class="progress"><span style="width:${((total - left) / total) * 100}%"></span></div>
          <div class="muted">剩 ${left} / ${total} 籤${b.lastPrize ? "・有最後賞" : ""}</div>
          <div class="muted">開箱者：${esc(b.sellerName)}</div>
        </div>
      </a>`;
    })
    .join("");
}
document.getElementById("boxFilter").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-f]");
  if (!btn) return;
  boxFilter = btn.dataset.f;
  document.querySelectorAll("#boxFilter [data-f]").forEach((b) => b.classList.toggle("active", b === btn));
  renderBoxes();
});

// ===== 版本分類列 =====
function renderPacks() {
  const list = document.getElementById("gameList");
  list.innerHTML = packs
    .map(
      (p, i) => `
      <div class="game-item ${p === state.pack ? "active" : ""}" data-i="${i}">
        <div class="game-icon">${p.data ? `<span class="game-icon-text">${p.data.packId}</span>` : ""}</div>
        <div>${p.name}</div>
      </div>`
    )
    .join("");
  list.querySelectorAll(".game-item").forEach((el) =>
    el.addEventListener("click", () => {
      state.pack = packs[el.dataset.i];
      state.rare = "全部";
      renderAll();
    })
  );
}

// ===== 版本資訊 =====
function renderInfo() {
  const d = state.pack.data;
  document.getElementById("packInfo").innerHTML = d
    ? `<h2>${d.packName} <small>${d.packId}</small></h2>
       <p>${d.game}・發售日 ${d.publishDate}・共 ${d.cards.length} 項</p>`
    : `<h2>${state.pack.name}</h2><p>尚無資料</p>`;
}

// ===== 稀有度篩選 =====
function renderRareTabs() {
  const d = state.pack.data;
  const rares = d ? RARE_ORDER.filter((r) => d.cards.some((c) => c[2] === r)) : [];
  const tabs = document.getElementById("rareTabs");
  tabs.innerHTML = ["全部", ...rares]
    .map((r) => `<button class="post-tab ${r === state.rare ? "active" : ""}">${r}</button>`)
    .join("");
  tabs.querySelectorAll(".post-tab").forEach((btn) =>
    btn.addEventListener("click", () => {
      state.rare = btn.textContent;
      renderRareTabs();
      renderCards();
    })
  );
}

// ===== 卡圖網址（圖片存在 repo 的 img/<版本>/ 資料夾） =====
const RARE_FILE = { 原盒: "BOX", 散包: "PACK" };
function cardImageUrl(d, [no, name, rare]) {
  return `img/${d.packId.toLowerCase()}/${no}_${RARE_FILE[rare] || rare}.jpg`;
}

// ===== 卡片清單 =====
function renderCards() {
  const grid = document.getElementById("cardGrid");
  const d = state.pack.data;
  if (!d) {
    grid.innerHTML = `<p class="empty">這個版本還沒有資料</p>`;
    return;
  }
  let cards = d.cards.filter(
    (c) =>
      (state.rare === "全部" || c[2] === state.rare) &&
      (!state.keyword || c[0].toLowerCase().includes(state.keyword) || c[1].includes(state.keyword))
  );
  if (state.sort === "price-desc") cards = [...cards].sort((a, b) => b[3] - a[3]);
  if (state.sort === "price-asc") cards = [...cards].sort((a, b) => a[3] - b[3]);

  grid.innerHTML = cards.length
    ? cards
        .map(
          (c) => {
            const [no, name, rare, price] = c;
            const nBox = inBoxes(d.packId, no, rare);
            return `
      <div class="card">
        <div class="card-img rare-${rare}">
          <span class="rare-tag">${rare}</span>
          <img src="${cardImageUrl(d, c)}" alt="${name}" loading="lazy" onerror="this.remove()" />
          <span class="rare-badge">${rare}</span>
        </div>
        <div class="card-body">
          <div class="card-name">${name}</div>
          <div class="card-meta"><span>${no}</span><span class="price">$${price.toLocaleString()}</span></div>
          ${nBox ? `<div class="on-sale">🎁 在 ${nBox} 個獎賞箱裡</div>` : ""}
        </div>
      </div>`;
          }
        )
        .join("")
    : `<p class="empty">沒有符合的卡片</p>`;
}

function renderSource() {
  const d = state.pack.data;
  document.getElementById("source").innerHTML = d
    ? `資料與卡圖取自：<a href="https://trade.kapaipai.tw/" target="_blank" rel="noopener">卡拍拍</a>（${d.fetchedAt} 擷取，價格為當時最低價，僅供參考）・卡圖版權屬原權利人`
    : "";
}

function renderAll() {
  renderPacks();
  renderInfo();
  renderRareTabs();
  renderCards();
  renderSource();
}

// ===== 搜尋 / 排序 =====
document.getElementById("searchForm").addEventListener("submit", (e) => {
  e.preventDefault();
  state.keyword = document.getElementById("searchInput").value.trim().toLowerCase();
  renderCards();
});
document.getElementById("searchInput").addEventListener("input", (e) => {
  state.keyword = e.target.value.trim().toLowerCase();
  renderCards();
});
document.getElementById("sortSelect").addEventListener("change", (e) => {
  state.sort = e.target.value;
  renderCards();
});

// ===== 初始化 =====
Store.seedDemo(demoBoxInputs())
  .then(() => Store.seedDemo(demoBoxInputs(DEMO_BOXES_BATTLE), "ct_kuji_seeded_battle"))
  .catch((e) => console.warn("示範獎賞箱建立失敗", e))
  .then(() => Store.listPublicBoxes())
  .then((bs) => {
  // 還沒抽完的排前面
  boxes = bs.sort((a, b) => (Store.remainingOf(b) > 0) - (Store.remainingOf(a) > 0));
  renderBoxes();
  renderCards();
});
renderAll();
