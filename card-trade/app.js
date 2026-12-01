// ===== 版本清單（目前只有 M6 有真實資料，其餘為佔位） =====
const packs = [
  { name: "綠寶石風暴", data: PACK_M6 },
  ...Array.from({ length: 8 }, (_, i) => ({ name: `版本 ${i + 2}`, data: null })),
];

const RARE_ORDER = ["MUR", "SAR", "SR", "AR", "RR", "R", "U", "C", "原盒", "散包"];

const state = { pack: packs[0], rare: "全部", sort: "no", keyword: "" };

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

// ===== 卡圖網址（直接讀卡拍拍圖片伺服器） =====
const IMG_BASE = "https://static.kapaipai.tw/image/card/";
function cardImageUrl(d, [no, name, rare]) {
  const key = no === "000P" ? `000P-${d.packId}` : d.noSuffix.includes(name) ? name : `${name}-${d.packId}`;
  return `${IMG_BASE}${d.gameCode}/${encodeURIComponent(key)}/${d.packId}/${no}/${encodeURIComponent(rare)}.jpg`;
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
    ? `資料與卡圖來源：<a href="https://trade.kapaipai.tw/" target="_blank" rel="noopener">卡拍拍</a>（${d.fetchedAt} 擷取，價格為當時最低價，僅供參考）・卡圖版權屬原權利人`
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
renderAll();
