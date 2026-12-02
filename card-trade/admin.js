// ===== 可上架的版本（之後新增版本就加在這裡） =====
const PACKS = [PACK_M6];
const RARE_FILE = { 原盒: "BOX", 散包: "PACK" };
const imgOf = (packId, no, rare) => `img/${packId.toLowerCase()}/${no}_${RARE_FILE[rare] || rare}.jpg`;

const $ = (id) => document.getElementById(id);
const form = {
  pack: $("fPack"), search: $("fCardSearch"), condition: $("fCondition"), delivery: $("fDelivery"),
  price: $("fPrice"), qty: $("fQty"), photo: $("fPhoto"), note: $("fNote"),
};

let selectedCard = null; // { packId, no, name, rare, refPrice }
let photoData = null;    // 壓縮後的 dataURL
let editingId = null;

// ===== 登入狀態 =====
async function refreshAuth() {
  const user = await Store.currentUser();
  $("loginPanel").hidden = !!user;
  $("adminMain").hidden = !user;
  $("userArea").innerHTML = user
    ? `<span>👤 ${esc(user.name)}</span><button class="btn-ghost" id="logoutBtn">登出</button>`
    : "";
  if (user) {
    $("logoutBtn").onclick = async () => { await Store.logout(); resetForm(); refreshAuth(); };
    renderMyList();
  }
}

$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  try { await Store.login($("loginName").value); refreshAuth(); }
  catch (err) { alert(err.message); }
});

// ===== 版本 / 卡片選擇 =====
function cardLabel(c) { return `${c[0]} ${c[1]}（${c[2]}）`; }

function fillPacks() {
  form.pack.innerHTML = PACKS.map((p, i) => `<option value="${i}">${p.packId} ${p.packName}（${p.game}）</option>`).join("");
  fillCards();
}
function fillCards() {
  const p = PACKS[form.pack.value];
  $("cardOptions").innerHTML = p.cards.map((c) => `<option value="${esc(cardLabel(c))}"></option>`).join("");
}
function findCard(text) {
  const p = PACKS[form.pack.value];
  const c = p.cards.find((c) => cardLabel(c) === text.trim());
  return c ? { packId: p.packId, no: c[0], name: c[1], rare: c[2], refPrice: c[3] } : null;
}
function renderPreview() {
  const box = $("cardPreview");
  if (!selectedCard) { box.textContent = "尚未選擇卡片"; box.classList.remove("has-card"); return; }
  const c = selectedCard;
  box.classList.add("has-card");
  box.innerHTML = `
    <img src="${imgOf(c.packId, c.no, c.rare)}" alt="" />
    <div>
      <strong>${esc(c.name)}</strong>
      <div>${c.packId}・${c.no}・${c.rare}</div>
      <div class="ref-price">參考價 $${c.refPrice.toLocaleString()}</div>
    </div>`;
}

form.pack.addEventListener("change", () => { fillCards(); form.search.value = ""; selectedCard = null; renderPreview(); });
form.search.addEventListener("input", () => { selectedCard = findCard(form.search.value); renderPreview(); });

// ===== 實拍照片：縮小到最長邊 480px 再存，避免塞爆瀏覽器空間 =====
form.photo.addEventListener("change", async () => {
  const file = form.photo.files[0];
  if (!file) return;
  photoData = await shrinkImage(file, 480, 0.75);
  renderPhoto();
});
function shrinkImage(file, maxSide, quality) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(img.src);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}
function renderPhoto() {
  $("photoPreview").innerHTML = photoData
    ? `<img src="${photoData}" alt="" /><button type="button" class="btn-ghost" id="removePhoto">移除照片</button>`
    : "";
  if (photoData) $("removePhoto").onclick = () => { photoData = null; form.photo.value = ""; renderPhoto(); };
}

// ===== 送出（新增 / 編輯） =====
$("listingForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const err = $("formError");
  err.textContent = "";
  if (!selectedCard) { err.textContent = "請從清單中選擇一張卡片"; return; }
  const price = Number(form.price.value), qty = Number(form.qty.value);
  if (!(price >= 1)) { err.textContent = "請輸入售價"; return; }
  if (!(qty >= 1)) { err.textContent = "數量至少 1"; return; }

  const data = {
    packId: selectedCard.packId,
    cardNo: selectedCard.no,
    cardName: selectedCard.name,
    rare: selectedCard.rare,
    condition: form.condition.value,
    delivery: form.delivery.value,
    price: Math.round(price),
    qty: Math.round(qty),
    note: form.note.value.trim(),
    photo: photoData,
  };
  try {
    if (editingId) await Store.update(editingId, data);
    else await Store.add(data);
    resetForm();
    renderMyList();
  } catch (ex) {
    err.textContent = ex.message;
  }
});

function resetForm() {
  $("listingForm").reset();
  form.qty.value = 1;
  selectedCard = null; photoData = null; editingId = null;
  renderPreview(); renderPhoto();
  $("formTitle").textContent = "上架卡牌";
  $("submitBtn").textContent = "上架";
  $("cancelEdit").hidden = true;
  $("formError").textContent = "";
}
$("cancelEdit").addEventListener("click", resetForm);

async function startEdit(id) {
  const it = (await Store.listMine()).find((x) => x.id === id);
  if (!it) return;
  editingId = id;
  const pi = PACKS.findIndex((p) => p.packId === it.packId);
  form.pack.value = pi >= 0 ? pi : 0;
  fillCards();
  const c = PACKS[form.pack.value].cards.find((c) => c[0] === it.cardNo && c[2] === it.rare);
  form.search.value = c ? cardLabel(c) : "";
  selectedCard = c ? findCard(form.search.value) : null;
  form.condition.value = it.condition;
  form.delivery.value = it.delivery;
  form.price.value = it.price;
  form.qty.value = it.qty;
  form.note.value = it.note || "";
  photoData = it.photo || null;
  renderPreview(); renderPhoto();
  $("formTitle").textContent = "編輯商品";
  $("submitBtn").textContent = "儲存變更";
  $("cancelEdit").hidden = false;
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// ===== 我的上架清單 =====
async function renderMyList() {
  const list = await Store.listMine();
  $("myCount").textContent = list.length ? `（${list.length}）` : "";
  $("myList").innerHTML = list.length
    ? list.map((it) => `
      <div class="my-item ${it.status === "off" ? "is-off" : ""}">
        <img src="${it.photo || imgOf(it.packId, it.cardNo, it.rare)}" alt="" />
        <div class="my-info">
          <strong>${esc(it.cardName)}</strong>
          <div class="muted">${esc(it.packId)}・${esc(it.cardNo)}・${esc(it.rare)}・${esc(it.condition)}</div>
          <div><span class="price">$${it.price.toLocaleString()}</span> × ${it.qty}</div>
          <div class="muted">${it.status === "active" ? "🟢 上架中" : "⚪ 已下架"}・${new Date(it.updatedAt).toLocaleString("zh-TW")}</div>
        </div>
        <div class="my-actions">
          <button class="btn-ghost" data-act="edit" data-id="${it.id}">編輯</button>
          <button class="btn-ghost" data-act="toggle" data-id="${it.id}">${it.status === "active" ? "下架" : "重新上架"}</button>
          <button class="btn-danger" data-act="delete" data-id="${it.id}">刪除</button>
        </div>
      </div>`).join("")
    : `<p class="empty">還沒有上架任何卡牌</p>`;
}

$("myList").addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-act]");
  if (!btn) return;
  const id = btn.dataset.id;
  try {
    if (btn.dataset.act === "edit") return startEdit(id);
    if (btn.dataset.act === "toggle") {
      const it = (await Store.listMine()).find((x) => x.id === id);
      await Store.update(id, { status: it.status === "active" ? "off" : "active" });
    }
    if (btn.dataset.act === "delete") {
      if (!confirm("確定要刪除這個商品嗎？")) return;
      await Store.remove(id);
      if (editingId === id) resetForm();
    }
    renderMyList();
  } catch (ex) {
    alert(ex.message);
  }
});

// ===== 初始化 =====
fillPacks();
refreshAuth();
