// 실행: 프로젝트 폴더에서 node tests/verify.js (외부 패키지 없음)
'use strict';

const assert = require('node:assert/strict');
const { optimizeCart, planRoute } = require('../src/planner.js');
const { products, store, demo } = require('../data/store.js');

// 실패한 사례를 같은 순서로 재현하도록 난수 시드를 고정한다.
let seed = 20261210;
function randomInt(limit) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return Math.floor(seed / 4294967296 * limit);
}

function exhaustiveCart(catalog, rows, budget) {
  const prices = new Map(catalog.map(p => [p.id, p.price]));
  const requiredCost = rows.filter(r => r.required).reduce((sum, r) => sum + prices.get(r.id), 0);
  const optional = rows.filter(r => !r.required);
  let best = null;
  // 검증용 전수 조사: 선택 상품을 살지 말지 결정하는 모든 조합을 직접 합산한다.
  for (let mask = 0; mask < 2 ** optional.length; mask++) {
    let total = requiredCost;
    let score = 0;
    for (let j = 0; j < optional.length; j++) {
      if ((mask & (1 << j)) === 0) continue;
      total += prices.get(optional[j].id);
      score += optional[j].priority;
    }
    if (total <= budget && (!best || score > best.score || (score === best.score && total < best.total))) {
      best = { score, total };
    }
  }
  return { requiredCost, best };
}

let cartCases = 0;
function checkCart(label, catalog, rows, budget) {
  const { requiredCost, best } = exhaustiveCart(catalog, rows, budget);
  const result = optimizeCart(catalog, rows, budget);
  assert.equal(result.feasible, best !== null, `${label} 가능 여부`);
  assert.equal(result.requiredCost, requiredCost, `${label} 필수 상품 합계`);
  if (best) {
    assert.equal(result.score, best.score, `${label} 최적 선호도 점수`);
    assert.equal(result.total, best.total, `${label} 같은 점수에서 최소 비용`);
    const ids = new Set(result.selectedIds);
    assert.equal(result.selectedIds.length, ids.size, `${label} 추천 상품 중복`);
    assert.ok([...ids].every(id => rows.some(r => r.id === id)), `${label} 미등록 상품 추천`);
    assert.ok(rows.filter(r => r.required).every(r => ids.has(r.id)), `${label} 필수 상품 누락`);
    const actualCost = catalog.filter(p => ids.has(p.id)).reduce((sum, p) => sum + p.price, 0);
    const actualScore = rows.filter(r => !r.required && ids.has(r.id)).reduce((sum, r) => sum + r.priority, 0);
    assert.equal(actualCost, result.total, `${label} 선택된 상품의 실제 가격`);
    assert.equal(actualScore, result.score, `${label} 선택된 상품의 실제 점수`);
  }
  cartCases++;
}

// 구간 거리의 독립 기준: Floyd–Warshall로 모든 정점 쌍의 거리를 구한다.
function allPairs(storeMap) {
  const index = new Map(storeMap.nodes.map((node, i) => [node.id, i]));
  const dist = storeMap.nodes.map((_, i) => storeMap.nodes.map((__, j) => i === j ? 0 : Infinity));
  for (const [a, b, meters] of storeMap.edges) {
    const i = index.get(a), j = index.get(b);
    dist[i][j] = dist[j][i] = Math.min(dist[i][j], meters);
  }
  for (let k = 0; k < dist.length; k++) {
    for (let i = 0; i < dist.length; i++) {
      for (let j = 0; j < dist.length; j++) {
        dist[i][j] = Math.min(dist[i][j], dist[i][k] + dist[k][j]);
      }
    }
  }
  return (a, b) => dist[index.get(a)][index.get(b)];
}

function exhaustiveDistance(from, remaining, checkout, meters) {
  if (remaining.length === 0) return meters(from, checkout);
  return Math.min(...remaining.map(zone => meters(from, zone) +
    exhaustiveDistance(zone, remaining.filter(other => other !== zone), checkout, meters)));
}

function checkWalk(label, storeMap, path, reportedDistance, orderedVisits) {
  assert.ok(Array.isArray(path) && path.length > 0, `${label} 경로 형식`);
  assert.equal(path[0], storeMap.entrance, `${label} 입구`);
  assert.equal(path[path.length - 1], storeMap.checkout, `${label} 계산대`);
  let actualDistance = 0;
  for (let step = 1; step < path.length; step++) {
    const prev = path[step - 1], next = path[step];
    const links = storeMap.edges.filter(([a, b]) => (a === prev && b === next) || (a === next && b === prev));
    assert.ok(links.length, `${label} 통로가 없는 이동 ${prev} → ${next}`);
    actualDistance += Math.min(...links.map(link => link[2]));
  }
  assert.equal(actualDistance, reportedDistance, `${label} 간선 길이의 실제 합계`);
  let previousIndex = -1;
  for (const zone of orderedVisits) {
    previousIndex = path.indexOf(zone, previousIndex + 1);
    assert.ok(previousIndex >= 0, `${label} 경유 순서에서 ${zone} 누락`);
  }
}

let routeCases = 0;
function checkRoute(label, storeMap, zones) {
  const meters = allPairs(storeMap);
  const unique = [...new Set(zones)];
  const baseline = [storeMap.entrance, ...unique, storeMap.checkout];
  const expectedBaseline = baseline.slice(1).reduce((sum, zone, i) => sum + meters(baseline[i], zone), 0);
  const expectedBest = exhaustiveDistance(storeMap.entrance, unique, storeMap.checkout, meters);
  const result = planRoute(storeMap, zones);
  assert.equal(result.baselineDistance, expectedBaseline, `${label} 등록 순서 거리`);
  assert.equal(result.distance, expectedBest, `${label} 전체 순열의 최소 거리`);
  assert.ok(result.distance <= result.baselineDistance, `${label} 비교 거리`);
  checkWalk(`${label} 등록 순서`, storeMap, result.baselinePath, result.baselineDistance, unique);
  assert.ok(Array.isArray(result.stops), `${label} 방문 순서 형식`);
  assert.equal(result.stops.length, unique.length, `${label} 최적 순서의 중복과 누락`);
  assert.deepEqual(new Set(result.stops), new Set(unique), `${label} 최적 순서의 방문 구역`);
  checkWalk(`${label} 최적 순서`, storeMap, result.path, result.distance, result.stops);
  routeCases++;
}

const product = (id, price) => ({ id, name: id, category: '식품', price, zone: 'A', unit: '1개' });
const row = (id, required, priority) => ({ id, required, priority });
const catalog = [product('x', 601), product('y', 450), product('z', 450), product('w', 600)];
checkCart('빈 장바구니', catalog, [], 0);
checkCart('필수만 있고 정확한 예산', catalog, [row('x', true, 5)], 601);
checkCart('필수 예산 1원 부족', catalog, [row('x', true, 5), row('w', false, 1)], 600);
checkCart('선택 예산 0원', catalog, [row('x', false, 5)], 0);
checkCart('높은 단품 선호도보다 나은 조합', catalog, [row('x', false, 5), row('y', false, 3), row('z', false, 3)], 900);
checkCart('동점에서 1원 저렴한 상품', catalog, [row('x', false, 4), row('w', false, 4)], 700);
checkCart('동점이면서 가격도 같은 조합', catalog, [row('y', false, 3), row('z', false, 3)], 450);
for (let trial = 0; trial < 100; trial++) {
  const size = 1 + randomInt(9);
  const list = Array.from({ length: size }, (_, i) => product(`p${i}`, 1 + randomInt(1500)));
  const rows = list.map(p => row(p.id, randomInt(4) === 0, 1 + randomInt(5)));
  const fullCost = list.reduce((total, p) => total + p.price, 0);
  checkCart(`무작위 예산 ${trial + 1}`, list, rows, randomInt(fullCost + 2));
}

const fixture = {
  entrance: 'IN', checkout: 'OUT',
  nodes: ['IN', 'A', 'B', 'C', 'OUT'].map((id, i) => ({ id, x: i * 10, y: 10 })),
  edges: [['IN', 'A', 3], ['A', 'B', 4], ['B', 'C', 2], ['C', 'OUT', 1], ['IN', 'C', 9]]
};
checkRoute('빈 구매 목록', fixture, []);
checkRoute('단일 구역', fixture, ['B']);
checkRoute('동일 구역 반복 및 우회', fixture, ['C', 'A', 'C', 'B']);
assert.ok(planRoute(fixture, ['C', 'A', 'B']).distance < planRoute(fixture, ['C', 'A', 'B']).baselineDistance);

for (let trial = 0; trial < 40; trial++) {
  const ids = Array.from({ length: 7 }, (_, i) => `n${i}`);
  const edges = [];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      if (j === i + 1 || randomInt(3) === 0) edges.push([ids[i], ids[j], 1 + randomInt(9)]);
    }
  }
  const layout = { entrance: ids[0], checkout: ids[6], nodes: ids.map((id, i) => ({ id, x: i * 12, y: 3 })), edges };
  const zones = Array.from({ length: randomInt(9) }, () => ids[1 + randomInt(5)]);
  checkRoute(`무작위 매장 ${trial + 1}`, layout, zones);
}

const sample = products.slice(0, 8);
assert.ok(sample.length > 0, '동봉한 상품 데이터');
const exampleRows = sample.map((p, i) => row(p.id, i === 0, 1 + i % 5));
checkCart('동봉 카탈로그', products, exampleRows, Math.max(sample[0].price, Math.floor(sample.reduce((s, p) => s + p.price, 0) * 0.6)));
const nodeIds = new Set(store.nodes.map(n => n.id));
assert.equal(nodeIds.size, store.nodes.length, '매장 정점 ID 중복');
assert.equal(new Set(products.map(p => p.id)).size, products.length, '상품 ID 중복');
assert.ok(products.every(p => Number.isInteger(p.price) && p.price > 0 && nodeIds.has(p.zone)), '상품 단가와 진열 구역');
assert.ok(store.edges.every(([a, b, m]) => nodeIds.has(a) && nodeIds.has(b) && Number.isInteger(m) && m > 0), '통로 끝점과 거리');
const storeZones = [...new Set(products.map(p => p.zone))];
checkRoute('동봉 매장 전체 구역 순회', store, storeZones.slice().reverse());
for (const zone of storeZones) checkRoute(`동봉 매장 단일 구역 ${zone}`, store, [zone]);

checkCart('기본 예시 장바구니', products, demo.rows, demo.budget);
const selected = new Set(optimizeCart(products, demo.rows, demo.budget).selectedIds);
const selectedZones = demo.rows.filter(r => selected.has(r.id)).map(r => products.find(p => p.id === r.id).zone);
checkRoute('기본 예시의 추천 상품 경로', store, selectedZones);

console.log(`검증 통과 · 예산 ${cartCases}건 · 경로 ${routeCases}건 · 상품 ${products.length}종의 데이터 정합성`);
