// =====================================================================
// 跨裝置連線（PeerJS / WebRTC）
// 房主建立房間 → 拿到 6 碼房間代碼 → 對手輸入代碼加入 → 兩個瀏覽器直接互傳資料。
// 配對時會用到 PeerJS 的免費公開伺服器（0.peerjs.com），對戰資料本身是兩台裝置直接傳。
// =====================================================================
const Net = (() => {
  const PREFIX = "ct-kuji-battle-";
  const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 去掉容易看錯的 0/O/1/I
  const handlers = {};
  let peer = null;
  let conn = null;

  const emit = (ev, data) => (handlers[ev] || []).forEach((fn) => fn(data));
  const makeCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => ALPHABET[b % ALPHABET.length]).join("");

  function errorText(e) {
    const t = e && e.type;
    if (t === "peer-unavailable") return "找不到這個房間，請確認代碼是否正確、房主還在等待中";
    if (t === "network" || t === "server-error" || t === "socket-error") return "連線伺服器失敗，請檢查網路後再試一次";
    if (t === "unavailable-id") return "房間代碼剛好重複，請再建立一次";
    if (t === "browser-incompatible") return "這個瀏覽器不支援即時連線，請改用 Chrome / Safari / Edge";
    return "連線發生錯誤：" + ((e && (e.message || e.type)) || e);
  }

  function wire(c, role) {
    conn = c;
    c.on("data", (d) => emit("message", d));
    c.on("close", () => { if (conn === c) { conn = null; emit("close"); } });
    c.on("error", (e) => emit("error", errorText(e)));
    emit("connected", { role });
  }

  function requirePeerJS() {
    if (typeof Peer === "undefined") throw new Error("連線元件載入失敗，請檢查網路後重新整理");
  }

  return {
    on(ev, fn) {
      (handlers[ev] = handlers[ev] || []).push(fn);
    },
    // 建立房間，回傳房間代碼
    host() {
      requirePeerJS();
      this.close();
      const code = makeCode();
      return new Promise((resolve, reject) => {
        peer = new Peer(PREFIX + code);
        peer.on("open", () => resolve(code));
        peer.on("error", (e) => { const msg = errorText(e); reject(new Error(msg)); emit("error", msg); });
        peer.on("connection", (c) => {
          if (conn) return c.on("open", () => { c.send({ t: "full" }); setTimeout(() => c.close(), 300); });
          c.on("open", () => wire(c, "host"));
        });
      });
    },
    // 用代碼加入房間
    join(code) {
      requirePeerJS();
      this.close();
      code = String(code || "").trim().toUpperCase();
      if (!/^[A-Z2-9]{6}$/.test(code)) return Promise.reject(new Error("房間代碼是 6 個英文或數字"));
      return new Promise((resolve, reject) => {
        peer = new Peer();
        const fail = (e) => { const msg = errorText(e); reject(new Error(msg)); };
        peer.on("error", fail);
        peer.on("open", () => {
          const c = peer.connect(PREFIX + code, { reliable: true });
          c.on("open", () => { wire(c, "guest"); resolve(); });
          c.on("error", fail);
        });
      });
    },
    send(msg) {
      if (conn && conn.open) conn.send(msg);
    },
    get connected() {
      return !!(conn && conn.open);
    },
    close() {
      try { conn && conn.close(); } catch {}
      try { peer && peer.destroy(); } catch {}
      conn = null;
      peer = null;
    },
  };
})();
