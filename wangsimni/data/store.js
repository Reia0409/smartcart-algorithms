// 브라우저와 검증 코드가 같은 가격 스냅숏, 대표 진열 구역, 예시 장바구니를 읽는다.
(function (root, build) {
  if (typeof module === "object" && module.exports) {
    module.exports = build(require("./wangsimni-prices.js"), require("./wangsimni-map.js"));
  } else {
    root.SmartData = build(root.WangsimniPrices, root.WangsimniMap);
  }
})(globalThis, function (snapshot, store) {
  "use strict";

  // 참가격의 상품 분류는 공식 자료, 아래 진열 구역 연결은 왕십리점 참고 도식용 추정이다.
  const groupZones = {
    "정육·난류": "meat", "채소": "veg", "곡물": "grain", "곡물가공품": "pantry",
    "수산가공품": "dairy", "낙농·축산가공품": "dairy", "조미료·장류·식용유": "pantry",
    "과자·빙과류": "pantry", "차·음료·주류": "drink", "기타 가공식품": "pantry",
    "이미용품": "beauty", "세탁·주방·가사용품": "home"
  };
  const categoryZones = {
    "빵": "bakery", "냉동만두": "frozen", "두부": "dairy", "냉면": "dairy",
    "떡볶이": "dairy", "볶음밥": "frozen", "우동": "dairy", "유부초밥": "dairy",
    "핫도그": "frozen", "참치캔": "pantry", "젓갈": "fish", "분유": "pantry",
    "냉동돈가스": "frozen", "치킨너겟": "frozen", "아이스크림": "frozen",
    "포기김치": "dairy", "단무지": "dairy", "화장지": "clean", "미용티슈": "clean",
    "물티슈": "clean", "위생백": "kitchen", "랩": "kitchen", "호일": "kitchen",
    "고무장갑": "kitchen", "섬유유연제": "clean", "주방세제": "clean",
    "키친타월": "clean", "청소포": "clean", "반려동물 사료": "pet", "반려견패드": "pet"
  };
  // 같은 공식 품목 안에서도 통조림 햄과 봉지 우동은 상온 가공식품 구역으로 연결한다.
  const productZones = {"kca-1263": "pantry", "kca-1801": "pantry"};
  const shelves = new Map(store.nodes.filter(node => node.kind === "zone").map(node => [node.id, node]));
  const products = snapshot.products.map(product => {
    const zone = productZones[product.id] ?? categoryZones[product.category] ?? groupZones[product.group];
    const shelf = shelves.get(zone);
    if (!shelf) throw new Error("진열 구역이 없는 상품: " + product.name);
    return {...product, zone, icon: shelf.icon};
  });

  const demo = {
    budget: 24000,
    rows: [
      {id: "kca-224", required: true, priority: 3},   // 서울우유 흰우유
      {id: "kca-553", required: true, priority: 3},   // 신라면
      {id: "kca-1395", required: true, priority: 3},  // 행복한콩 콩나물
      {id: "kca-1329", required: false, priority: 3}, // 코디 키친타월
      {id: "kca-1341", required: false, priority: 5}, // 탕종숙식빵
      {id: "kca-1381", required: false, priority: 4}, // 비비고 왕교자
      {id: "kca-740", required: false, priority: 3},  // 아이시스
      {id: "kca-1149", required: false, priority: 4}  // 투게더
    ]
  };
  const {branch, date, sourceUrl} = snapshot;
  return {products, store, demo, survey: {branch, date, sourceUrl}};
});
