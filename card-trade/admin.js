// ===== 可用的卡片版本（之後新增版本就加在這裡） =====
const PACKS = [PACK_M6];

const $ = (id) => document.getElementById(id);
let editingId = null;

// ===== 登入狀態 =====
async function refreshAuth() {
  const user = await Store.currentUser();
  $("loginPanel").hidden = !!user;
  $("adminMain").hidden = !user;
  $("userArea").innerHTML = user
    ? `${user.wallet
        ? `<span class="wallet-badge" title="${esc(user.wallet)}">🦊 ${esc(user.name)}${user.chainId ? `<small>${esc(Wallet.chainName(user.chainId))}</small>` : ""}</span>`
        : `<span>👤 ${esc(user.name)}</span>`}
       <button class="btn-ghost" id="logoutBtn">登出</button>`
    : "";
  if (user) {
    $("logoutBtn").onclick = async () => { await Store.logout(); resetForm(); refreshAuth(); };
    renderMyBoxes();
    renderMyDraws();
  }
}
// 登入後：從抽獎頁來的就回去，否則刷新後台
function afterLogin() {
  const back = new URLSearchParams(location.search).get("back");
  if (back && (/^kuji\.html\?id=[\w-]+$/.test(back) || back === "battle.html")) location.href = back;
  else refreshAuth();
}
$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await Store.login($("loginName").value);
    afterLogin();
  } catch (err) { alert(err.message); }
});

// ===== 錢包登入 =====
function renderWalletHint() {
  $("walletHint").innerHTML = Wallet.isAvailable()
    ? "會跳出錢包視窗：先「連接」，再「簽名」確認是你本人。不會產生交易或手續費。"
    : `這個瀏覽器沒有錢包。請先安裝 <a href="https://metamask.io/download/" target="_blank" rel="noopener">MetaMask</a>，手機請用 MetaMask App 內建瀏覽器開這個網頁。`;
  $("walletLogin").disabled = !Wallet.isAvailable();
}
$("walletLogin").addEventListener("click", async () => {
  const btn = $("walletLogin");
  btn.disabled = true;
  try {
    btn.textContent = "請在錢包中確認連接…";
    const { address, chainId } = await Wallet.connect();
    btn.textContent = "請在錢包中簽名…";
    const { signature } = await Wallet.signLogin(address);
    await Store.loginWithWallet({ address, chainId, signature });
    afterLogin();
  } catch (err) {
    $("walletHint").textContent = err.message;
  } finally {
    btn.disabled = !Wallet.isAvailable();
    btn.textContent = "🦊 用 MetaMask 錢包登入";
  }
});

// 錢包換帳號 → 登出（避免用 A 地址的身分操作 B 地址）；換鏈 → 更新顯示
Wallet.onChange(async (ev) => {
  const user = await Store.currentUser();
  if (!user?.wallet) return;
  if (ev.type === "accounts" && (!ev.address || ev.address.toLowerCase() !== user.wallet)) {
    await Store.logout();
    resetForm();
    refreshAuth();
    $("walletHint").textContent = "錢包帳號已切換，請重新登入。";
  }
  if (ev.type === "chain") {
    await Store.loginWithWallet({ address: user.wallet, chainId: ev.chainId, signature: "kept" });
    refreshAuth();
  }
});

// ===== 卡片選擇（datalist） =====
const pack = () => PACKS[$("fPack").value];
const cardLabel = (c) => `${c[0]} ${c[1]}（${c[2]}）`;
function findCard(text) {
  const p = pack();
  const c = p.cards.find((c) => cardLabel(c) === String(text).trim());
  return c ? { packId: p.packId, cardNo: c[0], cardName: c[1], rare: c[2], refPrice: c[3] } : null;
}
function fillPacks() {
  $("fPack").innerHTML = PACKS.map((p, i) => `<option value="${i}">${p.packId} ${p.packName}</option>`).join("");
  fillCards();
}
function fillCards() {
  $("cardOptions").innerHTML = pack().cards.map((c) => `<option value="${esc(cardLabel(c))}"></option>`).join("");
}

// 一列卡片選擇器（獎賞列 / 最後賞共用）
function pickerHTML(label, withQty) {
  return `
    <div class="prize-row">
      <span class="tier">${label}</span>
      <img class="prize-thumb" alt="" hidden />
      <input type="text" class="p-card" list="cardOptions" placeholder="輸入卡名或編號選卡" autocomplete="off" />
      ${withQty ? `<input type="number" class="p-qty" min="1" step="1" value="1" title="數量（籤數）" />` : ""}
      ${withQty ? `<button type="button" class="btn-ghost p-del" title="移除">✕</button>` : ""}
    </div>`;
}
function syncThumb(row) {
  const c = findCard(row.querySelector(".p-card").value);
  const img = row.querySelector(".prize-thumb");
  img.hidden = !c;
  if (c) img.src = cardImg(c.packId, c.cardNo, c.rare);
}
function addPrizeRow(prefill) {
  $("prizeRows").insertAdjacentHTML("beforeend", pickerHTML("", true));
  const row = $("prizeRows").lastElementChild;
  if (prefill) {
    const c = pack().cards.find((c) => c[0] === prefill.cardNo && c[2] === prefill.rare);
    row.querySelector(".p-card").value = c ? cardLabel(c) : "";
    row.querySelector(".p-qty").value = prefill.qty;
    syncThumb(row);
  }
  relabel();
}
function relabel() {
  [...$("prizeRows").children].forEach((row, i) => (row.querySelector(".tier").textContent = tierName(i)));
  renderSummary();
}
$("addPrize").addEventListener("click", () => addPrizeRow());
$("prizeRows").addEventListener("click", (e) => {
  if (!e.target.closest(".p-del")) return;
  if ($("prizeRows").children.length <= 1) return;
  e.target.closest(".prize-row").remove();
  relabel();
});
$("boxForm").addEventListener("input", (e) => {
  const row = e.target.closest(".prize-row");
  if (row && e.target.classList.contains("p-card")) syncThumb(row);
  renderSummary();
});
$("fPack").addEventListener("change", () => { fillCards(); resetPrizes(); });

$("fHasLast").addEventListener("change", () => {
  $("lastRow").hidden = !$("fHasLast").checked;
  if ($("fHasLast").checked && !$("lastRow").innerHTML) $("lastRow").innerHTML = pickerHTML("最後賞", false);
  renderSummary();
});

function resetPrizes() {
  $("prizeRows").innerHTML = "";
  addPrizeRow();
  $("fHasLast").checked = false;
  $("lastRow").hidden = true;
  $("lastRow").innerHTML = "";
}

// ===== 讀取表單 =====
function readForm() {
  const prizes = [...$("prizeRows").children].map((row) => {
    const c = findCard(row.querySelector(".p-card").value);
    return { ...(c || {}), qty: Number(row.querySelector(".p-qty").value) };
  });
  let lastPrize = null;
  if ($("fHasLast").checked) {
    lastPrize = findCard($("lastRow").querySelector(".p-card")?.value || "");
    if (!lastPrize) throw new Error("最後賞還沒選卡片（或取消勾選）");
  }
  return { title: $("fTitle").value, price: $("fPrice").value, prizes, lastPrize };
}

// 籤數與機率試算
function renderSummary() {
  const rows = [...$("prizeRows").children];
  const qtys = rows.map((r) => Math.max(0, Math.round(Number(r.querySelector(".p-qty").value) || 0)));
  const total = qtys.reduce((a, b) => a + b, 0);
  const price = Math.round(Number($("fPrice").value) || 0);
  $("summary").innerHTML = total
    ? `<div>總籤數 <strong>${total}</strong> 張${price ? `・全部抽完 <strong>$${(total * price).toLocaleString()}</strong>` : ""}</div>
       <div class="odds">${qtys.map((q, i) => `<span>${tierName(i)} ${q} 張（${((q / total) * 100).toFixed(1)}%）</span>`).join("")}</div>`
    : "";
}

// ===== 送出 =====
$("boxForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("formError").textContent = "";
  try {
    const data = readForm();
    if (editingId) await Store.updateBox(editingId, data);
    else await Store.createBox(data);
    resetForm();
    renderMyBoxes();
  } catch (ex) {
    $("formError").textContent = ex.message;
  }
});

function resetForm() {
  $("boxForm").reset();
  editingId = null;
  resetPrizes();
  $("formTitle").textContent = "開一個獎賞箱";
  $("submitBtn").textContent = "開箱上架";
  $("cancelEdit").hidden = true;
  $("formError").textContent = "";
  renderSummary();
}
$("cancelEdit").addEventListener("click", resetForm);

async function startEdit(id) {
  const b = await Store.getBox(id);
  if (!b) return;
  editingId = id;
  $("fTitle").value = b.title;
  $("fPrice").value = b.price;
  $("prizeRows").innerHTML = "";
  b.prizes.forEach((p) => addPrizeRow(p));
  $("fHasLast").checked = !!b.lastPrize;
  $("lastRow").hidden = !b.lastPrize;
  $("lastRow").innerHTML = b.lastPrize ? pickerHTML("最後賞", false) : "";
  if (b.lastPrize) {
    const c = pack().cards.find((c) => c[0] === b.lastPrize.cardNo && c[2] === b.lastPrize.rare);
    const row = $("lastRow").querySelector(".prize-row");
    row.querySelector(".p-card").value = c ? cardLabel(c) : "";
    syncThumb(row);
  }
  renderSummary();
  $("formTitle").textContent = "編輯獎賞箱";
  $("submitBtn").textContent = "儲存（會重新洗籤）";
  $("cancelEdit").hidden = false;
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// ===== 我的獎賞箱 =====
async function renderMyBoxes() {
  const list = await Store.listMyBoxes();
  $("myCount").textContent = list.length ? `（${list.length}）` : "";
  $("myList").innerHTML = list.length
    ? list.map((b) => {
        const total = Store.totalOf(b), left = Store.remainingOf(b);
        const top = b.prizes[0];
        const started = left < total;
        return `
      <div class="my-item ${b.status === "off" ? "is-off" : ""}">
        <img src="${cardImg(top.packId, top.cardNo, top.rare)}" alt="" />
        <div class="my-info">
          <strong>${esc(b.title)}</strong>
          <div><span class="price">$${b.price.toLocaleString()}</span> / 抽・${b.prizes.length} 種獎賞${b.lastPrize ? "＋最後賞" : ""}</div>
          <div class="progress"><span style="width:${((total - left) / total) * 100}%"></span></div>
          <div class="muted">已抽 ${total - left} / ${total}・${left === 0 ? "🏁 已抽完" : b.status === "active" ? "🟢 上架中" : "⚪ 已下架"}${b.lastPrize?.winner ? `・最後賞：${esc(b.lastPrize.winner)}` : ""}</div>
        </div>
        <div class="my-actions">
          <a class="btn-ghost" href="kuji.html?id=${b.id}">查看</a>
          ${started ? "" : `<button class="btn-ghost" data-act="edit" data-id="${b.id}">編輯</button>`}
          ${left > 0 ? `<button class="btn-ghost" data-act="toggle" data-id="${b.id}">${b.status === "active" ? "下架" : "重新上架"}</button>` : ""}
          <button class="btn-danger" data-act="delete" data-id="${b.id}">刪除</button>
        </div>
      </div>`;
      }).join("")
    : `<p class="empty">還沒有開任何獎賞箱</p>`;
}
$("myList").addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-act]");
  if (!btn) return;
  const id = btn.dataset.id;
  try {
    if (btn.dataset.act === "edit") return startEdit(id);
    if (btn.dataset.act === "toggle") {
      const b = await Store.getBox(id);
      await Store.setBoxStatus(id, b.status === "active" ? "off" : "active");
    }
    if (btn.dataset.act === "delete") {
      if (!confirm("確定要刪除這個獎賞箱嗎？抽籤紀錄會保留在抽到的人那邊。")) return;
      await Store.removeBox(id);
      if (editingId === id) resetForm();
    }
    renderMyBoxes();
  } catch (ex) {
    alert(ex.message);
  }
});

// ===== 我抽到的 =====
async function renderMyDraws() {
  const list = await Store.myDraws();
  $("drawCount").textContent = list.length ? `（${list.length}）` : "";
  $("myDraws").innerHTML = list.length
    ? list.map((d) => `
      <div class="my-item">
        <img src="${cardImg(d.card.packId, d.card.cardNo, d.card.rare)}" alt="" />
        <div class="my-info">
          <strong><span class="tier-badge">${esc(d.tier)}</span> ${esc(d.card.cardName)}</strong>
          <div class="muted">${esc(d.boxTitle)}・第 ${d.ticketNo} 號籤・$${d.price.toLocaleString()}</div>
          ${d.lastPrize ? `<div class="last-won">🏆 最後賞：${esc(d.lastPrize.cardName)}（${esc(d.lastPrize.rare)}）</div>` : ""}
          <div class="muted">${new Date(d.at).toLocaleString("zh-TW")}</div>
        </div>
      </div>`).join("")
    : `<p class="empty">還沒有抽過</p>`;
}

// ===== 初始化 =====
fillPacks();
resetPrizes();
renderWalletHint();
window.addEventListener("load", renderWalletHint); // 錢包擴充功能有時較晚注入
refreshAuth();
