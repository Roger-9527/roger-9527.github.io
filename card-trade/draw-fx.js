// =====================================================================
// 抽卡演出：卡包 → 手指/滑鼠劃開 → 卡包裂開碎片掉落 → 卡片飛出 → 資訊面板
// 用法：const action = await DrawFX.play({...});  // 回傳 "again" 或 "close"
// =====================================================================
const DrawFX = (() => {
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const sleep = (ms) => new Promise((r) => setTimeout(r, reduceMotion ? 0 : ms));
  const GLOW = { MUR: "gold", SAR: "rainbow", SR: "silver", AR: "aqua", RR: "warm", 原盒: "silver", 散包: "silver" };
  const HIGH = new Set(["MUR", "SAR", "SR"]);

  const el = (html) => {
    const t = document.createElement("template");
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  };

  // ---------- 1. 等使用者劃開卡包 ----------
  function waitForSlash(pack, hint) {
    return new Promise((resolve) => {
      const svg = pack.querySelector(".fx-slash");
      const poly = svg.querySelector("polyline");
      let pts = null;

      const local = (e) => {
        const r = pack.getBoundingClientRect();
        return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, w: r.width, h: r.height };
      };
      const draw = () => {
        const { w, h } = pack.getBoundingClientRect();
        svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
        poly.setAttribute("points", pts.map((p) => `${p.x * w},${p.y * h}`).join(" "));
      };
      const done = (line) => {
        pack.removeEventListener("pointerdown", down);
        pack.removeEventListener("pointermove", move);
        pack.removeEventListener("pointerup", up);
        pack.removeEventListener("pointercancel", up);
        resolve(line);
      };
      function down(e) {
        e.preventDefault();
        pack.setPointerCapture(e.pointerId);
        pts = [local(e)];
        svg.classList.remove("fade");
        draw();
      }
      function move(e) {
        if (!pts) return;
        pts.push(local(e));
        draw();
      }
      function up() {
        if (!pts) return;
        const xs = pts.map((p) => p.x);
        const span = Math.max(...xs) - Math.min(...xs);
        const a = pts[0], b = pts[pts.length - 1];
        pts = null;
        if (span >= 0.45) return done({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
        svg.classList.add("fade");
        hint.querySelector(".fx-hint-text").textContent = "再劃長一點，要劃過整個卡包！";
      }
      pack.addEventListener("pointerdown", down);
      pack.addEventListener("pointermove", move);
      pack.addEventListener("pointerup", up);
      pack.addEventListener("pointercancel", up);
      hint.querySelector(".fx-auto").onclick = () => done({ x1: 0, y1: 0.2, x2: 1, y2: 0.12 });
    });
  }

  // ---------- 2. 沿著刀痕撕開 ----------
  async function tear(pack, line) {
    const slope = (line.y2 - line.y1) / (line.x2 - line.x1 || 1e-6);
    const clamp = (v) => Math.min(0.92, Math.max(0.08, v));
    const yL = clamp(line.y1 - slope * line.x1);
    const yR = clamp(yL + slope);

    const face = pack.querySelector(".fx-pack-face");
    const a = face.cloneNode(true), b = face.cloneNode(true);
    a.classList.add("fx-piece", "a");
    b.classList.add("fx-piece", "b");
    a.style.clipPath = `polygon(0 0, 100% 0, 100% ${yR * 100}%, 0 ${yL * 100}%)`;
    b.style.clipPath = `polygon(0 ${yL * 100}%, 100% ${yR * 100}%, 100% 100%, 0 100%)`;
    face.replaceWith(a, b);
    pack.classList.add("torn");

    // 刀痕發光
    const { width: w, height: h } = pack.getBoundingClientRect();
    const cut = pack.querySelector(".fx-slash");
    cut.classList.remove("fade");
    cut.setAttribute("viewBox", `0 0 ${w} ${h}`);
    cut.querySelector("polyline").setAttribute("points", `${-0.05 * w},${(yL - slope * 0.05) * h} ${1.05 * w},${(yR + slope * 0.05) * h}`);
    cut.classList.add("cut");

    // 碎片
    for (let i = 0; i < 18; i++) {
      const t = Math.random();
      const s = el(`<span class="fx-shard"></span>`);
      s.style.left = `${t * 100}%`;
      s.style.top = `${(yL + (yR - yL) * t) * 100}%`;
      s.style.setProperty("--dx", `${(Math.random() - 0.5) * 260}px`);
      s.style.setProperty("--dy", `${120 + Math.random() * 380}px`);
      s.style.setProperty("--rot", `${(Math.random() - 0.5) * 720}deg`);
      s.style.animationDelay = `${Math.random() * 120}ms`;
      pack.appendChild(s);
    }

    await sleep(280);
    a.classList.add("go");
    b.classList.add("go");
    cut.classList.add("fade");
    await sleep(650);
  }

  // ---------- 3. 卡片飛出 ----------
  async function showCard(center, info) {
    const glow = GLOW[info.rare] || "plain";
    const card = el(`
      <div class="fx-card glow-${glow} ${HIGH.has(info.rare) ? "holo" : ""}">
        <img src="${info.img}" alt="${esc(info.name)}" />
        <span class="fx-shine"></span>
        <span class="tier-badge big ${info.isLast ? "last" : ""}">${esc(info.tier)}</span>
      </div>`);
    center.innerHTML = "";
    if (HIGH.has(info.rare)) center.appendChild(el(`<div class="fx-flash"></div>`));
    center.appendChild(card);

    // 滑鼠 / 手指移動時卡片微微傾斜
    const tilt = (e) => {
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      card.style.setProperty("--rx", `${-y * 14}deg`);
      card.style.setProperty("--ry", `${x * 18}deg`);
      card.style.setProperty("--mx", `${(x + 0.5) * 100}%`);
    };
    center.onpointermove = tilt;
    center.onpointerleave = () => { card.style.setProperty("--rx", "0deg"); card.style.setProperty("--ry", "0deg"); };
    await sleep(800);
  }

  // ---------- 4. 資訊面板 ----------
  function showPanel(panel, info, buttons) {
    panel.innerHTML = `
      <div class="fx-panel-name"><span class="tier-badge ${info.isLast ? "last" : ""}">${esc(info.tier)}</span> ${esc(info.name)}</div>
      <div class="fx-panel-grid">
        <div><small>編號</small><strong>${esc(info.no)}</strong></div>
        <div><small>稀有度</small><strong>${esc(info.rare)}</strong></div>
        <div><small>參考價</small><strong>${info.refPrice != null ? "$" + info.refPrice.toLocaleString() : "—"}</strong></div>
      </div>
      <div class="fx-panel-actions">
        ${buttons.map((b) => `<button class="${b.primary ? "fx-btn primary" : "fx-btn"}" data-v="${b.value}">${b.label}</button>`).join("")}
      </div>`;
    panel.hidden = false;
    return new Promise((resolve) => {
      panel.querySelectorAll("button").forEach((btn) => (btn.onclick = () => resolve(btn.dataset.v)));
    });
  }

  // 一次完整的「開包 → 出卡」
  async function openOne(stage, packLabel, info, gold) {
    const center = stage.querySelector(".fx-center");
    const hint = stage.querySelector(".fx-hint");
    const panel = stage.querySelector(".fx-panel");
    panel.hidden = true;

    center.onpointermove = center.onpointerleave = null;
    center.innerHTML = "";
    const pack = el(`
      <div class="fx-pack ${gold ? "gold" : ""}">
        <div class="fx-pack-face">
          <span class="fx-crimp top"></span>
          <span class="fx-pack-big">${gold ? "LAST" : "抽"}</span>
          <span class="fx-pack-label">${esc(packLabel)}</span>
          <span class="fx-crimp bottom"></span>
        </div>
        <svg class="fx-slash"><polyline /></svg>
      </div>`);
    center.appendChild(pack);
    hint.hidden = false;
    hint.innerHTML = `<span class="fx-hint-text">用手指或滑鼠「劃過」卡包把它撕開</span><button class="fx-auto">直接開</button>`;

    const line = await waitForSlash(pack, hint);
    hint.hidden = true;
    await tear(pack, line);
    await showCard(center, info);
  }

  async function play(o) {
    const stage = el(`
      <div class="fx-stage" role="dialog" aria-modal="true" aria-label="抽卡">
        <div class="fx-top"><span>${esc(o.boxTitle)}</span><span>第 ${o.ticketNo} 號籤</span></div>
        <div class="fx-center"></div>
        <div class="fx-hint"></div>
        <div class="fx-panel" hidden></div>
      </div>`);
    document.body.appendChild(stage);
    document.body.classList.add("fx-lock");

    try {
      await openOne(stage, `第 ${o.ticketNo} 號籤`, { ...o.card, tier: o.tier }, false);

      let action;
      if (o.lastPrize) {
        await showPanel(stage.querySelector(".fx-panel"), { ...o.card, tier: o.tier }, [{ label: "🏆 你抽到最後一張！領取最後賞", value: "last", primary: true }]);
        await openOne(stage, "最後賞", { ...o.lastPrize, tier: "最後賞", isLast: true }, true);
        action = await showPanel(stage.querySelector(".fx-panel"), { ...o.lastPrize, tier: "最後賞", isLast: true }, [{ label: "完成", value: "close", primary: true }]);
      } else {
        action = await showPanel(stage.querySelector(".fx-panel"), { ...o.card, tier: o.tier }, [
          { label: "完成", value: "close" },
          ...(o.canAgain ? [{ label: "再抽一張", value: "again", primary: true }] : []),
        ]);
      }
      return action;
    } finally {
      stage.classList.add("out");
      await sleep(250);
      stage.remove();
      document.body.classList.remove("fx-lock");
    }
  }

  return { play };
})();
