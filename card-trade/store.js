// =====================================================================
// 資料層（示範版）：上架資料與登入狀態存在「這台電腦的瀏覽器」(localStorage)
// 之後要換成 Firebase / Supabase，只要改這個檔案，頁面程式不用動。
// 所有函式都回傳 Promise，方便日後換成真正的雲端 API。
// =====================================================================
const Store = (() => {
  const K_USER = "ct_user";
  const K_LISTINGS = "ct_listings";

  const read = (k, fallback) => {
    try {
      const v = JSON.parse(localStorage.getItem(k));
      return v == null ? fallback : v;
    } catch {
      return fallback;
    }
  };
  const write = (k, v) => {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      throw new Error("儲存失敗：瀏覽器空間不足（試著拿掉實拍照片或刪除舊商品）");
    }
  };
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  function requireUser() {
    const u = read(K_USER, null);
    if (!u) throw new Error("請先登入");
    return u;
  }
  function requireOwn(all, id, user) {
    const it = all.find((x) => x.id === id);
    if (!it) throw new Error("找不到這個商品");
    if (it.sellerId !== user.id) throw new Error("只能修改自己上架的商品");
    return it;
  }

  return {
    // ---------- 登入（示範版：只輸入暱稱，沒有密碼） ----------
    async currentUser() {
      return read(K_USER, null);
    },
    async login(name) {
      name = String(name || "").trim();
      if (!name) throw new Error("請輸入暱稱");
      const user = { id: "u_" + name, name };
      write(K_USER, user);
      return user;
    },
    async logout() {
      localStorage.removeItem(K_USER);
    },

    // ---------- 上架商品 ----------
    // listing 欄位：id, packId, cardNo, cardName, rare, condition, price, qty,
    //              delivery, note, photo(dataURL|null), status('active'|'off'),
    //              sellerId, sellerName, createdAt, updatedAt
    async listAll() {
      return read(K_LISTINGS, []);
    },
    async listActive() {
      return read(K_LISTINGS, []).filter((x) => x.status === "active" && x.qty > 0);
    },
    async listMine() {
      const u = requireUser();
      return read(K_LISTINGS, []).filter((x) => x.sellerId === u.id);
    },
    async add(data) {
      const u = requireUser();
      const all = read(K_LISTINGS, []);
      const now = new Date().toISOString();
      const item = {
        ...data,
        id: newId(),
        status: "active",
        sellerId: u.id,
        sellerName: u.name,
        createdAt: now,
        updatedAt: now,
      };
      all.unshift(item);
      write(K_LISTINGS, all);
      return item;
    },
    async update(id, patch) {
      const u = requireUser();
      const all = read(K_LISTINGS, []);
      const it = requireOwn(all, id, u);
      Object.assign(it, patch, { updatedAt: new Date().toISOString() });
      write(K_LISTINGS, all);
      return it;
    },
    async remove(id) {
      const u = requireUser();
      const all = read(K_LISTINGS, []);
      requireOwn(all, id, u);
      write(K_LISTINGS, all.filter((x) => x.id !== id));
    },
  };
})();

// 共用：避免使用者輸入的文字被當成 HTML 執行
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
