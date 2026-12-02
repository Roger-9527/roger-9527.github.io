// =====================================================================
// 錢包連接（MetaMask 及其他支援 EIP-1193 的瀏覽器錢包）
// 只做「連接 + 簽名證明這個地址是你的」，不會發送任何交易、不會動到資產。
//
// ⚠ 正式上線時，簽名要送到伺服器驗證（伺服器發一次性 nonce → 錢包簽名 → 伺服器驗證地址），
//   這裡在瀏覽器內完成只是示範流程。
// =====================================================================
const Wallet = (() => {
  const CHAINS = {
    "0x1": "Ethereum",
    "0xaa36a7": "Sepolia 測試網",
    "0x89": "Polygon",
    "0x38": "BNB Chain",
    "0xa4b1": "Arbitrum",
    "0xa": "Optimism",
    "0x2105": "Base",
  };

  const provider = () => window.ethereum || null;

  // 監聽錢包事件；錢包有時比頁面晚注入，所以在 connect 時也會再綁一次
  const handlers = [];
  let bound = null;
  function bind() {
    const p = provider();
    if (!p?.on || bound === p) return;
    bound = p;
    p.on("accountsChanged", (accs) => handlers.forEach((h) => h({ type: "accounts", address: accs[0] || null })));
    p.on("chainChanged", (chainId) => handlers.forEach((h) => h({ type: "chain", chainId })));
  }

  return {
    isAvailable() {
      return !!provider();
    },
    isMetaMask() {
      return !!provider()?.isMetaMask;
    },
    chainName(id) {
      return CHAINS[id] || `鏈 ${parseInt(id, 16)}`;
    },
    short(addr) {
      return addr ? `${addr.slice(0, 6)}…${addr.slice(-4)}` : "";
    },

    // 跳出錢包視窗請使用者授權，回傳第一個地址
    async connect() {
      const p = provider();
      if (!p) throw new Error("找不到錢包，請先安裝 MetaMask");
      bind();
      let accounts;
      try {
        accounts = await p.request({ method: "eth_requestAccounts" });
      } catch (e) {
        if (e.code === 4001) throw new Error("你取消了連接");
        if (e.code === -32002) throw new Error("錢包已經有一個待處理的請求，請打開 MetaMask 確認");
        throw new Error("連接錢包失敗：" + (e.message || e));
      }
      if (!accounts?.length) throw new Error("錢包沒有提供任何地址");
      const chainId = await p.request({ method: "eth_chainId" });
      return { address: accounts[0], chainId };
    },

    // 請使用者簽一段文字，證明地址是他的（不花手續費、不送交易）
    async signLogin(address) {
      const p = provider();
      const msg = [
        "登入 卡牌交易 獎賞箱",
        "",
        `地址：${address}`,
        `時間：${new Date().toISOString()}`,
        `隨機碼：${crypto.getRandomValues(new Uint32Array(2)).join("")}`,
        "",
        "這個簽名只用來登入，不會產生任何交易或費用。",
      ].join("\n");
      try {
        const signature = await p.request({ method: "personal_sign", params: [msg, address] });
        return { message: msg, signature };
      } catch (e) {
        if (e.code === 4001) throw new Error("你取消了簽名");
        throw new Error("簽名失敗：" + (e.message || e));
      }
    },

    // 錢包換帳號 / 換鏈時通知頁面
    onChange(handler) {
      handlers.push(handler);
      bind();
    },
  };
})();
