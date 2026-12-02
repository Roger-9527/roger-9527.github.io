const $ = (id) => document.getElementById(id);
const boxId = new URLSearchParams(location.search).get("id");
let box = null;
let user = null;
let busy = false;

// ===== 登入區 =====
function renderUser() {
  const back = encodeURIComponent(`kuji.html?id=${boxId}`);
  $("userArea").innerHTML = user
    ? `${user.wallet ? `<span class="wallet-badge" title="${esc(user.wallet)}">🦊 ${esc(user.name)}</span>` : `<span>👤 ${esc(user.name)}</span>`}<a class="btn-ghost" href="admin.html">我抽到的</a>`
    : `<a class="top-link" href="admin.html?back=${back}">登入後抽獎</a>`;
}

// ===== 主畫面 =====
function render() {
  if (!box) {
    $("kuji").innerHTML = `<p class="empty">找不到這個獎賞箱（可能已被刪除）。<a href="index.html">回首頁</a></p>`;
    return;
  }
  const total = Store.totalOf(box);
  const left = Store.remainingOf(box);
  const mine = user && box.sellerId === user.id;
  const canDraw = box.status === "active" && left > 0 && !mine;
  document.title = box.title;

  const drawn = box.tickets
    .map((t, i) => ({ ...t, no: i + 1 }))
    .filter((t) => t.drawnBy)
    .sort((a, b) => b.drawnAt.localeCompare(a.drawnAt))
    .slice(0, 10);

  $("kuji").innerHTML = `
    <section class="kuji-head">
      <h1>${esc(box.title)}</h1>
      <div class="muted">開箱者：${esc(box.sellerName)}${box.status !== "active" ? "・⚪ 已下架" : ""}</div>
      <div class="kuji-stats">
        <div><span class="price big">$${box.price.toLocaleString()}</span> / 抽</div>
        <div>剩餘 <strong>${left}</strong> / ${total} 籤</div>
      </div>
      <div class="progress"><span style="width:${((total - left) / total) * 100}%"></span></div>
    </section>

    <section>
      <h2 class="sec-title">獎賞一覽</h2>
      <div class="prize-board">
        ${box.prizes.map((p, i) => {
          const r = Store.prizeRemaining(box, i);
          return `
          <div class="prize-card ${r === 0 ? "gone" : ""}">
            <span class="tier-badge big">${tierName(i)}</span>
            <img src="${cardImg(p.packId, p.cardNo, p.rare)}" alt="" loading="lazy" />
            <div class="pc-body">
              <div class="pc-name">${esc(p.cardName)}</div>
              <div class="muted">${esc(p.cardNo)}・${esc(p.rare)}</div>
              <div class="pc-left">剩 <strong>${r}</strong> / ${p.qty}</div>
            </div>
          </div>`;
        }).join("")}
        ${box.lastPrize ? `
          <div class="prize-card last ${box.lastPrize.winner ? "gone" : ""}">
            <span class="tier-badge big last">最後賞</span>
            <img src="${cardImg(box.lastPrize.packId, box.lastPrize.cardNo, box.lastPrize.rare)}" alt="" loading="lazy" />
            <div class="pc-body">
              <div class="pc-name">${esc(box.lastPrize.cardName)}</div>
              <div class="muted">${esc(box.lastPrize.cardNo)}・${esc(box.lastPrize.rare)}</div>
              <div class="pc-left">${box.lastPrize.winner ? `🏆 ${esc(box.lastPrize.winner)} 獲得` : "抽到最後一張籤的人獲得"}</div>
            </div>
          </div>` : ""}
      </div>
    </section>

    <section>
      <div class="ticket-head">
        <h2 class="sec-title">選一張籤</h2>
        ${canDraw ? `<button class="btn-primary" id="randomBtn">🎲 隨機抽一張 $${box.price.toLocaleString()}</button>` : ""}
      </div>
      ${mine ? `<p class="hint">這是你開的獎賞箱，不能自己抽。</p>` : ""}
      ${!user && canDraw ? `<p class="hint">請先 <a href="admin.html?back=${encodeURIComponent(`kuji.html?id=${boxId}`)}">登入</a> 才能抽獎。</p>` : ""}
      ${left === 0 ? `<p class="hint">🏁 已經全部抽完了！</p>` : ""}
      <div class="ticket-grid">
        ${box.tickets.map((t, i) =>
          t.drawnBy
            ? `<div class="ticket open" title="${esc(t.drawnBy)} 抽中">${tierName(t.prize).replace("賞", "")}</div>`
            : `<button class="ticket" data-no="${i + 1}" ${canDraw && user ? "" : "disabled"}>${i + 1}</button>`
        ).join("")}
      </div>
    </section>

    ${drawn.length ? `
    <section>
      <h2 class="sec-title">最近開出</h2>
      <ul class="draw-log">
        ${drawn.map((t) => `<li><strong>${esc(t.drawnBy)}</strong> 抽第 ${t.no} 號籤 → <span class="tier-badge">${tierName(t.prize)}</span> ${esc(box.prizes[t.prize].cardName)}<span class="muted">・${new Date(t.drawnAt).toLocaleString("zh-TW")}</span></li>`).join("")}
      </ul>
    </section>` : ""}
  `;

  document.querySelectorAll(".ticket[data-no]").forEach((b) => b.addEventListener("click", () => confirmDraw(Number(b.dataset.no))));
  if ($("randomBtn")) $("randomBtn").addEventListener("click", () => (user ? confirmDraw(null) : (location.href = `admin.html?back=${encodeURIComponent(`kuji.html?id=${boxId}`)}`)));
}

// ===== 抽籤流程 =====
function openModal(html) {
  $("drawBox").innerHTML = html;
  $("drawModal").hidden = false;
}
function closeModal() {
  $("drawModal").hidden = true;
  busy = false;
}
$("drawModal").addEventListener("click", (e) => {
  if (e.target === $("drawModal") && !busy) closeModal();
});

function confirmDraw(no) {
  if (busy) return;
  openModal(`
    <h3>${no ? `抽第 ${no} 號籤` : "隨機抽一張籤"}</h3>
    <p class="muted">${esc(box.title)}</p>
    <p class="confirm-price">$${box.price.toLocaleString()}</p>
    <p class="muted small">示範版不會真的扣款</p>
    <div class="form-actions center">
      <button class="btn-ghost" id="cancelDraw">取消</button>
      <button class="btn-primary" id="okDraw">確定抽</button>
    </div>`);
  $("cancelDraw").onclick = closeModal;
  $("okDraw").onclick = () => doDraw(no);
}

async function doDraw(no) {
  busy = true;
  let rec;
  try {
    rec = await Store.draw(boxId, no);
  } catch (ex) {
    openModal(`<h3>沒辦法抽</h3><p>${esc(ex.message)}</p><div class="form-actions center"><button class="btn-primary" id="closeBtn">關閉</button></div>`);
    $("closeBtn").onclick = () => { closeModal(); reload(); };
    return;
  }

  // 抽卡演出（draw-fx.js）
  closeModal();
  busy = true;
  const info = (c) => ({
    name: c.cardName,
    no: c.cardNo,
    rare: c.rare,
    img: cardImg(c.packId, c.cardNo, c.rare),
    refPrice: refPrice(c),
  });
  const action = await DrawFX.play({
    boxTitle: box.title,
    ticketNo: rec.ticketNo,
    tier: rec.tier,
    card: info(rec.card),
    lastPrize: rec.lastPrize ? info(rec.lastPrize) : null,
    canAgain: Store.remainingOf(await Store.getBox(boxId)) > 0,
  });
  busy = false;
  await reload();
  if (action === "again" && Store.remainingOf(box) > 0) confirmDraw(null);
}

// 參考價：從卡片資料（data-m6.js 等）查
function refPrice(c) {
  const packs = typeof PACK_M6 !== "undefined" ? [PACK_M6] : [];
  const p = packs.find((p) => p.packId === c.packId);
  const row = p && p.cards.find((r) => r[0] === c.cardNo && r[2] === c.rare);
  return row ? row[3] : null;
}

async function reload() {
  box = boxId ? await Store.getBox(boxId) : null;
  render();
}

// ===== 初始化 =====
(async () => {
  user = await Store.currentUser();
  renderUser();
  await reload();
})();
