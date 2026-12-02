// =====================================================================
// 對戰規則引擎（純邏輯，不碰畫面）
//
// 規則（自訂簡化版）：
//  - 牌組 6 張。開局：牌組第 1 張自動上場當「戰鬥卡」，再抽 3 張到手牌。
//  - 回合開始：抽 1 張；自己的戰鬥卡 +1 能量。
//  - 回合中可以：
//      · 把手牌放到備戰區（最多 3 張；沒有戰鬥卡時會直接上場）
//      · 撤退：戰鬥卡和備戰區的卡交換（每回合 1 次，能量跟著卡走）
//      · 攻擊：能量 ≥ 招式消耗才能攻擊，攻擊後回合結束（先攻玩家第 1 回合不能攻擊）
//  - 擊倒對手戰鬥卡得分：一般卡 1 分，RR / SR / SAR / MUR 得 2 分。
//  - 先拿到 3 分、或對手場上手上牌組都沒卡可出 → 獲勝。超過 40 回合 → 平手。
//  - 數值依稀有度決定，並依卡片編號做小幅變化（同一張卡數值固定）。
// =====================================================================
const Battle = (() => {
  const DECK_SIZE = 6;
  const WIN_POINTS = 3;
  const BENCH_MAX = 3;
  const MAX_TURNS = 40;

  const BASE = {
    C: { hp: 60, atk: 20, cost: 1 },
    U: { hp: 70, atk: 30, cost: 1 },
    R: { hp: 90, atk: 40, cost: 2 },
    AR: { hp: 100, atk: 50, cost: 2 },
    RR: { hp: 130, atk: 60, cost: 2 },
    SR: { hp: 160, atk: 80, cost: 3 },
    SAR: { hp: 180, atk: 90, cost: 3 },
    MUR: { hp: 200, atk: 100, cost: 3 },
  };
  const BIG = new Set(["RR", "SR", "SAR", "MUR"]);

  function hash(s) {
    let h = 2166136261;
    for (const ch of String(s)) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
    return h >>> 0;
  }

  // 卡片數值（同一張卡永遠一樣）
  function stats(c) {
    const b = BASE[c.rare] || { hp: 50, atk: 10, cost: 1 };
    const h = hash(c.cardNo + c.rare);
    const hp = b.hp + ((h % 3) - 1) * 10;
    const atk = Math.max(10, b.atk + (((h >>> 3) % 3) - 1) * 10);
    return { hp, atk, cost: b.cost, points: BIG.has(c.rare) ? 2 : 1 };
  }

  const clone = (o) => JSON.parse(JSON.stringify(o));
  const other = (p) => (p === "p1" ? "p2" : "p1");

  function toUnit(c) {
    const s = stats(c);
    return { uid: c.uid, packId: c.packId, cardNo: c.cardNo, cardName: c.cardName, rare: c.rare, hp: s.hp, maxHp: s.hp, atk: s.atk, cost: s.cost, points: s.points, energy: 0 };
  }
  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // players：{ p1: {name, deck:[cards]}, p2: {...} }
  function newGame(players) {
    const s = { id: "g" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), turn: Math.random() < 0.5 ? "p1" : "p2", turnNo: 1, retreated: false, winner: null, log: [], players: {} };
    for (const p of ["p1", "p2"]) {
      const deck = shuffle(players[p].deck.map(toUnit));
      if (deck.length !== DECK_SIZE) throw new Error(`${players[p].name} 的牌組不是 ${DECK_SIZE} 張`);
      s.players[p] = { name: players[p].name, active: deck.shift(), bench: [], hand: deck.splice(0, 3), deck, discard: [], points: 0 };
    }
    s.log.push(`🎲 ${s.players[s.turn].name} 先攻（第 1 回合不能攻擊）`);
    startTurn(s, true);
    return s;
  }

  function startTurn(s, first) {
    const me = s.players[s.turn];
    if (me.deck.length) me.hand.push(me.deck.shift());
    ensureActive(s, s.turn);
    if (me.active) me.active.energy += 1;
    s.retreated = false;
    if (!first) s.log.push(`— 第 ${s.turnNo} 回合：${me.name} —`);
    checkOut(s, s.turn);
  }

  // 沒有戰鬥卡時，自動從備戰區（血最多的）或手牌補上
  function ensureActive(s, p) {
    const pl = s.players[p];
    if (pl.active) return;
    if (pl.bench.length) {
      pl.bench.sort((a, b) => b.hp - a.hp);
      pl.active = pl.bench.shift();
    } else if (pl.hand.length) {
      pl.active = pl.hand.shift();
    } else return;
    s.log.push(`${pl.name} 派出 ${pl.active.cardName}`);
  }
  function checkOut(s, p) {
    const pl = s.players[p];
    if (!s.winner && !pl.active && !pl.bench.length && !pl.hand.length) {
      s.winner = other(p);
      s.log.push(`🏆 ${pl.name} 沒有卡可以出了，${s.players[s.winner].name} 獲勝！`);
    }
  }
  function endTurn(s) {
    s.turn = other(s.turn);
    s.turnNo += 1;
    if (s.turnNo > MAX_TURNS) {
      s.winner = "draw";
      s.log.push("⏱ 超過回合上限，平手");
      return;
    }
    startTurn(s, false);
  }

  // 執行動作，回傳新的狀態（不改動傳入的 state）
  // action：{type:'bench', hand} | {type:'retreat', bench} | {type:'attack'} | {type:'end'} | {type:'surrender'}
  function act(state, who, action) {
    if (state.winner) throw new Error("對戰已經結束");
    const s = clone(state);
    const me = s.players[who], opp = s.players[other(who)];

    if (action.type === "surrender") {
      s.winner = other(who);
      s.log.push(`🏳 ${me.name} 投降，${opp.name} 獲勝！`);
      return s;
    }
    if (s.turn !== who) throw new Error("還沒輪到你");

    switch (action.type) {
      case "bench": {
        const c = me.hand[action.hand];
        if (!c) throw new Error("沒有這張手牌");
        if (!me.active) {
          me.active = c;
          s.log.push(`${me.name} 派出 ${c.cardName}`);
        } else {
          if (me.bench.length >= BENCH_MAX) throw new Error(`備戰區最多 ${BENCH_MAX} 張`);
          me.bench.push(c);
          s.log.push(`${me.name} 把 ${c.cardName} 放到備戰區`);
        }
        me.hand.splice(action.hand, 1);
        return s;
      }
      case "retreat": {
        if (s.retreated) throw new Error("這回合已經撤退過了");
        const c = me.bench[action.bench];
        if (!c || !me.active) throw new Error("沒有可以交換的卡");
        me.bench[action.bench] = me.active;
        me.active = c;
        s.retreated = true;
        s.log.push(`${me.name} 撤退，換上 ${c.cardName}`);
        return s;
      }
      case "attack": {
        if (s.turnNo === 1) throw new Error("先攻的第 1 回合不能攻擊");
        const a = me.active, d = opp.active;
        if (!a) throw new Error("你沒有戰鬥卡");
        if (!d) throw new Error("對手沒有戰鬥卡");
        if (a.energy < a.cost) throw new Error(`能量不足（需要 ${a.cost}，目前 ${a.energy}）`);
        d.hp -= a.atk;
        s.log.push(`⚔ ${a.cardName} 攻擊 ${d.cardName}，造成 ${a.atk} 傷害`);
        s.lastHit = { by: who, dmg: a.atk, ko: d.hp <= 0 };
        if (d.hp <= 0) {
          me.points += d.points;
          opp.discard.push(d);
          opp.active = null;
          s.log.push(`💥 ${d.cardName} 被擊倒！${me.name} 得到 ${d.points} 分（${me.points}/${WIN_POINTS}）`);
          if (me.points >= WIN_POINTS) {
            s.winner = who;
            s.log.push(`🏆 ${me.name} 獲勝！`);
            return s;
          }
          ensureActive(s, other(who));
          checkOut(s, other(who));
          if (s.winner) return s;
        }
        endTurn(s);
        return s;
      }
      case "end":
        s.lastHit = null;
        endTurn(s);
        return s;
      default:
        throw new Error("不認得的動作");
    }
  }

  return { DECK_SIZE, WIN_POINTS, BENCH_MAX, MAX_TURNS, stats, newGame, act, other };
})();
