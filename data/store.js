// 출처: SmartCart 과제용으로 직접 구성한 모의 매장, 상품 및 장보기 입력 데이터.
// 상품 가격은 1개(표시된 판매 단위)당 원, 통로 간선은 도보 거리(m)이다.
// 좌표(x, y)는 640 × 340 지도에 표시할 위치이며 거리 계산에는 간선 가중치를 사용한다.
(function (root, build) {
  const data = build();
  if (typeof module === "object" && module.exports) module.exports = data;
  else root.SmartData = data;
})(globalThis, function () {
  "use strict";

  const sections = [
    ["veg", "채소", "🥬"], ["fruit", "과일", "🍎"],
    ["meat", "정육", "🥩"], ["fish", "수산", "🐟"],
    ["dairy", "유제품", "🥛"], ["bakery", "베이커리", "🍞"],
    ["pantry", "가공식품", "🥫"], ["home", "생활용품", "🧻"]
  ];
  const labels = new Map(sections.map(([id, label]) => [id, label]));
  const products = [
    ["spinach", "시금치", "1단", 1980, "veg", "🥬"],
    ["carrot", "당근", "500g", 2200, "veg", "🥕"],
    ["potato", "감자", "1kg", 3980, "veg", "🥔"],
    ["broccoli", "브로콜리", "1송이", 2800, "veg", "🥦"],
    ["apple", "사과", "3개입", 4900, "fruit", "🍎"],
    ["banana", "바나나", "1송이", 3980, "fruit", "🍌"],
    ["orange", "오렌지", "4개입", 5900, "fruit", "🍊"],
    ["grape", "청포도", "500g", 6500, "fruit", "🍇"],
    ["chicken", "닭가슴살", "500g", 6980, "meat", "🍗"],
    ["pork", "돼지 앞다리살", "600g", 8500, "meat", "🥩"],
    ["beef", "소고기 국거리", "300g", 10900, "meat", "🥩"],
    ["duck", "훈제오리", "400g", 8900, "meat", "🍖"],
    ["salmon", "연어 필렛", "250g", 8900, "fish", "🐟"],
    ["shrimp", "손질 새우", "300g", 7900, "fish", "🦐"],
    ["squid", "손질 오징어", "2마리", 6500, "fish", "🦑"],
    ["mackerel", "고등어", "2손", 5500, "fish", "🐟"],
    ["milk", "흰 우유", "1L", 2980, "dairy", "🥛"],
    ["cheese", "슬라이스 치즈", "10매", 3800, "dairy", "🧀"],
    ["yogurt", "플레인 요거트", "400g", 3400, "dairy", "🥣"],
    ["butter", "무염 버터", "200g", 5500, "dairy", "🧈"],
    ["bread", "우유 식빵", "1봉", 3200, "bakery", "🍞"],
    ["bagel", "플레인 베이글", "2개입", 3600, "bakery", "🥯"],
    ["croissant", "버터 크루아상", "2개입", 4200, "bakery", "🥐"],
    ["baguette", "바게트", "1개", 2900, "bakery", "🥖"],
    ["tuna", "참치 통조림", "150g", 3200, "pantry", "🥫"],
    ["noodle", "봉지 라면", "5개입", 4100, "pantry", "🍜"],
    ["pasta", "스파게티 면", "500g", 2980, "pantry", "🍝"],
    ["rice", "즉석밥", "3개입", 4500, "pantry", "🍚"],
    ["toiletpaper", "두루마리 휴지", "6롤", 6900, "home", "🧻"],
    ["soap", "손 세정제", "250mL", 3500, "home", "🧴"],
    ["sponge", "주방 수세미", "3개입", 2200, "home", "🧽"],
    ["toothbrush", "칫솔", "3개입", 3900, "home", "🪥"]
  ].map(([id, name, unit, price, zone, icon]) => ({
    id, name, unit, price, zone, icon, category: labels.get(zone)
  }));

  const nodes = sections.map(([id, label, icon], index) => ({
    id, label, icon, kind: "zone",
    x: [80, 240, 400, 560][index % 4], y: index < 4 ? 48 : 184
  }));
  const edges = [];
  const aisleColumns = [30, 80, 240, 320, 400, 560, 610];
  const aisleLengths = [3, 8, 4, 4, 8, 3];
  for (const [row, y] of [["u", 106], ["l", 246]]) {
    aisleColumns.forEach((x, index) => {
      const id = row + x;
      nodes.push({id, x, y, kind: "aisle", label: "통로 교차점"});
      if (index > 0) edges.push([row + aisleColumns[index - 1], id, aisleLengths[index - 1]]);
    });
  }
  for (const x of [30, 320, 610]) edges.push(["u" + x, "l" + x, 7]);
  for (const zone of nodes.filter(node => node.kind === "zone")) {
    edges.push([zone.id, (zone.y === 48 ? "u" : "l") + zone.x, 3]);
  }
  nodes.push(
    {id: "in", label: "입구", kind: "entrance", x: 80, y: 307},
    {id: "out", label: "계산대", kind: "checkout", x: 560, y: 307}
  );
  edges.push(["in", "l80", 3], ["l560", "out", 3]);
  const store = {nodes, edges, entrance: "in", checkout: "out"};

  const demo = {
    budget: 24000,
    rows: [
      {id: "milk", required: true, priority: 3},
      {id: "chicken", required: true, priority: 3},
      {id: "bread", required: true, priority: 3},
      {id: "apple", required: false, priority: 5},
      {id: "toiletpaper", required: false, priority: 2},
      {id: "spinach", required: false, priority: 3},
      {id: "tuna", required: false, priority: 4},
      {id: "salmon", required: false, priority: 3}
    ]
  };
  return {products, store, demo};
});
