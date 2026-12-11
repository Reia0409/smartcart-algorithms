// 이마트 왕십리점 2F 판매구역의 상대 위치를 나타낸 SmartCart 학습용 도식.
// 2020년 연구의 그림 3은 식품 판매층을 ‘이마트 1층’으로 표기한다. 건물 층수는 현재 점포 공식 안내의 2F를 따른다.
// 구역을 독립적으로 단순화해 그렸다. 선반 외곽, 고객 동선 연결과 길이는 실측치가 아닌 모델 입력이다.
(function (root, build) {
  const store = build();
  if (typeof module === "object" && module.exports) module.exports = store;
  else root.WangsimniMap = store;
})(globalThis, function () {
  "use strict";

  const sources = [
    {
      title: "이마트 왕십리점 공식 점포 안내 · 2F",
      url: "https://eapp.emart.com/branch/view.do?id=1090",
      use: "건물의 층수, 판매 부문과 블랑제리·와인매장·몰리스샵 등의 운영 층"
    },
    {
      title: "주쉐잉·남경숙, 「대형마트 쇼핑 과정에서의 UX디자인 분석과 개선안 제안」, 한국실내디자인학회, 2020년 11월, 292쪽 그림 3",
      url: "https://www.kiid.or.kr/download/conference/2020f/part_10.pdf#page=12",
      use: "식품층의 주요 판매 구역, 고객 출입구와 계산대의 상대 위치"
    }
  ];

  // zone의 x,y는 상품을 담는 '통로 쪽 접점'이다. shelf는 화면상 진열 영역이다.
  // aisleX,aisleY는 바로 앞 고객 통로의 연결 지점이다. 상품을 여러 개 사도 구역은 한 번만 방문한다.
  function zone(id, label, icon, area, rect, pickup, aisle, basis) {
    const [x, y, width, height] = rect;
    return {
      id, label, icon, area, kind: "zone",
      shelf: {x, y, width, height}, x: pickup[0], y: pickup[1],
      aisleX: aisle[0], aisleY: aisle[1], basis: basis || "2020년 도면의 구역 상대 위치"
    };
  }
  const zones = [
    zone("fish", "수산", "🐟", "fresh", [18,54,84,94], [102,98], [124,98]),
    zone("meat", "축산", "🥩", "fresh", [18,164,84,72], [102,202], [124,202]),
    zone("dairy", "냉장식품", "🥛", "chilled", [18,248,84,70], [102,280], [124,280]),
    zone("deli", "즉석조리", "🍱", "grocery", [18,332,84,74], [102,371], [124,371]),
    zone("veg", "채소", "🥬", "fresh", [144,70,74,48], [181,70], [181,54]),
    zone("fruit", "과일", "🍎", "fresh", [237,70,76,48], [275,70], [275,54]),
    zone("grain", "양곡", "🌾", "grocery", [237,133,76,45], [313,155], [332,155]),
    zone("pantry", "가공식품", "🥫", "grocery", [145,199,168,54], [145,227], [124,227]),
    zone("drink", "음료·주류", "🥤", "grocery", [145,263,168,44], [145,285], [124,285],
      "2F 판매는 공식 안내에서 확인. 이 도식에서는 가공식품 인접 구역으로 추정 배치"),
    zone("frozen", "냉장·냉동", "🧊", "chilled", [145,337,168,51], [229,337], [229,323]),
    zone("bakery", "베이커리", "🍞", "grocery", [145,435,95,37], [192,435], [192,419],
      "2020년 밀크앤허니 위치를 베이커리 구역으로 단순화. 현재 블랑제리의 2F 운영은 공식 안내에서 확인"),
    zone("kitchen", "주방용품", "🍳", "life", [349,72,163,67], [431,72], [431,54]),
    zone("home", "가정용품", "🏠", "life", [547,79,82,183], [547,172], [524,172]),
    zone("beauty", "뷰티·위생", "🧴", "life", [547,280,82,115], [547,339], [524,339]),
    zone("clean", "세제·제지", "🧻", "life", [377,434,132,38], [443,434], [443,419]),
    zone("pet", "원예·반려", "🐾", "life", [535,12,95,30], [584,42], [584,54])
  ];

  const entrance = {id:"in", label:"입구", kind:"entrance", x:680, y:96, aisleX:648, aisleY:96};
  const checkout = {id:"out", label:"계산대", kind:"checkout", x:680, y:275, aisleX:648, aisleY:275};
  // 2F 고객 통로를 주요 가로·세로 중심선으로 축약했다. 건물의 다른 층으로 가는 통로는 경로에 쓰지 않는다.
  const corridors = [
    [124,54,648,54], [124,188,524,188], [524,269,648,269],
    [124,323,524,323], [124,419,648,419],
    [124,54,124,419], [332,54,332,419], [524,54,524,419], [648,54,648,419]
  ];
  const landmarks = [
    {x:349,y:151,width:163,height:29,label:"무빙워크"},
    {x:349,y:203,width:163,height:43,label:"햇빛광장"},
    {x:349,y:263,width:163,height:29,label:"무빙워크"},
    {x:349,y:344,width:163,height:40,label:"인테리어·공구"}
  ];

  const aislePoints = new Map();
  function addAisle(x, y) {
    const id = "a" + x + "-" + y;
    if (!aislePoints.has(id)) aislePoints.set(id, {id, x, y, kind:"aisle", label:"판매 통로"});
    return aislePoints.get(id);
  }
  function onCorridor(x, y, [x1,y1,x2,y2]) {
    return x >= x1 && x <= x2 && y >= y1 && y <= y2;
  }
  for (const [x1,y1,x2,y2] of corridors) {
    addAisle(x1,y1);
    addAisle(x2,y2);
  }
  const horizontal = corridors.filter(([,y1,,y2]) => y1 === y2);
  const vertical = corridors.filter(([x1,,x2]) => x1 === x2);
  for (const row of horizontal) {
    for (const column of vertical) {
      const x = column[0], y = row[1];
      if (onCorridor(x,y,row) && onCorridor(x,y,column)) addAisle(x,y);
    }
  }
  const stops = [...zones, entrance, checkout];
  for (const stop of stops) addAisle(stop.aisleX, stop.aisleY);

  // 정수 가중치(m)는 도식 길이 8단위를 약 1m로 가정하고 구간마다 반올림한 추정치이다.
  const drawingUnitsPerMeter = 8;
  const edges = [];
  function connect(from, to) {
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const meters = Math.max(1, Math.round(length / drawingUnitsPerMeter));
    edges.push([from.id,to.id,meters]);
  }
  for (const corridor of corridors) {
    const points = [...aislePoints.values()].filter(p => onCorridor(p.x,p.y,corridor));
    points.sort((a,b) => a.x - b.x || a.y - b.y);
    for (let i = 1; i < points.length; i++) connect(points[i-1], points[i]);
  }
  for (const stop of stops) connect(addAisle(stop.aisleX,stop.aisleY),stop);

  return {
    name:"이마트 왕십리점", floor:"2F", entrance:entrance.id, checkout:checkout.id,
    zones, nodes:[...zones, ...aislePoints.values(), entrance, checkout], edges, sources,
    layout:{width:752, height:484, landmarks, drawingUnitsPerMeter},
    distanceNote:"2020년 도면을 바탕으로 단순화한 추정 거리이며, 현재 진열 위치와 다를 수 있습니다."
  };
});
