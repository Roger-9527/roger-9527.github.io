// 示範用獎賞箱：第一次打開首頁時自動放進去，讓主畫面一開始就有東西可以抽。
// 格式：[卡片編號, 稀有度, 數量]；最後賞只有 [編號, 稀有度]
const DEMO_BOXES = [
  {
    title: "烈空坐賞・綠寶石風暴",
    price: 300,
    prizes: [["M6-110", "SAR", 1], ["M6-108", "SAR", 2], ["M6-095", "SR", 3], ["M6-084", "AR", 4], ["M6-058", "RR", 8], ["M6-001", "C", 12]],
    last: ["M6-113", "MUR"],
  },
  {
    title: "傳說三神箱",
    price: 150,
    prizes: [["M6-084", "AR", 2], ["M6-080", "AR", 2], ["M6-031", "R", 4], ["M6-039", "R", 8], ["M6-018", "R", 8]],
    last: ["M6-095", "SR"],
  },
  {
    title: "新手入門箱",
    price: 80,
    prizes: [["M6-102", "SR", 1], ["M6-088", "AR", 2], ["M6-024", "RR", 5], ["M6-011", "R", 12]],
    last: ["M6-112", "SAR"],
  },
];

// 對戰用補充箱：卡多、便宜，抽完就能組出 20 張對戰牌組
const DEMO_BOXES_BATTLE = [
  {
    title: "對戰補充箱（湊牌組用）",
    price: 30,
    prizes: [
      ["M6-033", "RR", 1], ["M6-098", "SR", 1], ["M6-043", "R", 2], ["M6-011", "R", 2], ["M6-052", "R", 1],
      ["M6-023", "U", 2], ["M6-067", "U", 3], ["M6-068", "U", 2], ["M6-064", "U", 2], ["M6-065", "U", 2],
      ["M6-010", "C", 4], ["M6-022", "C", 4], ["M6-041", "C", 4], ["M6-042", "C", 3], ["M6-032", "C", 4],
      ["M6-050", "C", 3], ["M6-051", "C", 2], ["M6-063", "C", 3],
    ],
    last: ["M6-109", "SAR"],
  },
];

// 把 [編號, 稀有度] 轉成完整卡片資料（從 PACK_M6 查卡名）
function demoCard(no, rare) {
  const c = PACK_M6.cards.find((c) => c[0] === no && c[2] === rare);
  if (!c) throw new Error(`示範資料找不到卡片 ${no} ${rare}`);
  return { packId: PACK_M6.packId, cardNo: c[0], cardName: c[1], rare: c[2] };
}

function demoBoxInputs(list = DEMO_BOXES) {
  return list.map((b) => ({
    title: b.title,
    price: b.price,
    prizes: b.prizes.map(([no, rare, qty]) => ({ ...demoCard(no, rare), qty })),
    lastPrize: b.last ? demoCard(...b.last) : null,
  }));
}
