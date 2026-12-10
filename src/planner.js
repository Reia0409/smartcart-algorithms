// 브라우저에서는 SmartPlanner, Node.js에서는 require(... )로 같은 함수를 사용한다.
(function (root, build) {
  const api = build();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SmartPlanner = api;
})(globalThis, function () {
  "use strict";

  function optimizeCart(products, rows, budget) {
    if (!Number.isSafeInteger(budget) || budget < 0) throw new RangeError("예산은 0 이상의 정수 원이어야 합니다.");

    // 자료구조: 해시 맵은 상품 ID로 가격을 찾고, 집합은 중복 장바구니 행을 구별한다.
    const productById = new Map(products.map(product => [product.id, product]));
    const selected = new Set();
    const seen = new Set();
    const optional = [];
    let requiredCost = 0;
    for (const row of rows) {
      const product = productById.get(row.id);
      if (!product || seen.has(row.id)) throw new Error("장바구니에 잘못되거나 중복된 상품 ID가 있습니다.");
      if (!Number.isSafeInteger(product.price) || product.price < 0) throw new RangeError("가격은 0 이상의 정수 원이어야 합니다.");
      seen.add(row.id);
      if (row.required) {
        requiredCost += product.price;
        selected.add(row.id);
      } else {
        if (!Number.isInteger(row.priority) || row.priority < 1 || row.priority > 5) {
          throw new RangeError("선택 상품의 선호도는 1부터 5까지의 정수여야 합니다.");
        }
        optional.push({id: row.id, price: product.price, priority: row.priority});
      }
    }
    if (requiredCost > budget) return {feasible: false, selectedIds: [], total: 0, score: 0, requiredCost};

    // 알고리즘/전략: 0/1 배낭 동적 계획법. minCost[s]는 선호도 s를 정확히 만드는 최소 가격.
    // 자료구조: 점수 인덱스 배열(minCost). 배열 길이는 예산과 무관하게 선택 상품의 선호도 총합+1이다.
    const maxScore = optional.reduce((sum, product) => sum + product.priority, 0);
    const minCost = new Float64Array(maxScore + 1).fill(Infinity);
    minCost[0] = 0;
    const took = [];
    let reachableScore = 0;
    for (const product of optional) {
      reachableScore += product.priority;
      const choices = new Uint8Array(maxScore + 1);
      // 높은 점수부터 순회해 한 상품이 같은 단계에서 두 번 선택되는 것을 막는다.
      for (let score = reachableScore; score >= product.priority; score--) {
        const including = minCost[score - product.priority] + product.price;
        if (including < minCost[score]) {
          minCost[score] = including;
          choices[score] = 1;
        }
      }
      took.push(choices);
    }
    let bestScore = maxScore;
    while (minCost[bestScore] > budget - requiredCost) bestScore--;
    // 각 단계의 선택을 역추적한다. 점수·가격이 모두 같으면 기존 조합을 유지한다.
    let score = bestScore;
    for (let i = optional.length - 1; i >= 0; i--) {
      if (took[i][score]) {
        selected.add(optional[i].id);
        score -= optional[i].priority;
      }
    }
    return {
      feasible: true, selectedIds: rows.filter(row => selected.has(row.id)).map(row => row.id),
      total: requiredCost + minCost[bestScore], score: bestScore, requiredCost
    };
  }

  // 자료구조: 배열 기반 이진 최소 힙(우선순위 큐). 거리 후보 삽입과 최솟값 추출은 O(log n).
  class MinHeap {
    constructor() { this.items = []; }

    push(entry) {
      const items = this.items;
      let index = items.length;
      items.push(entry);
      while (index > 0) {
        const parent = Math.floor((index - 1) / 2);
        if (items[parent].distance <= entry.distance) break;
        items[index] = items[parent];
        index = parent;
      }
      items[index] = entry;
    }

    pop() {
      const items = this.items;
      const first = items[0];
      const last = items.pop();
      if (items.length === 0) return first;
      let index = 0;
      while (2 * index + 1 < items.length) {
        let child = 2 * index + 1;
        if (child + 1 < items.length && items[child + 1].distance < items[child].distance) child++;
        if (items[child].distance >= last.distance) break;
        items[index] = items[child];
        index = child;
      }
      items[index] = last;
      return first;
    }
  }

  function makeGraph(store) {
    // 자료구조: 가중치 무방향 그래프의 인접 리스트. 실제로 연결된 통로만 저장한다.
    const adjacency = new Map(store.nodes.map(node => [node.id, []]));
    for (const [from, to, meters] of store.edges) {
      if (!adjacency.has(from) || !adjacency.has(to) || !Number.isFinite(meters) || meters < 0) {
        throw new Error("매장 통로의 연결 또는 거리가 올바르지 않습니다.");
      }
      adjacency.get(from).push({to, meters});
      adjacency.get(to).push({to: from, meters});
    }
    return adjacency;
  }

  function shortestPaths(adjacency, start) {
    // 알고리즘: 다익스트라. 그리디 전략으로 현재 최단 거리 정점부터 꺼내 이웃 거리를 갱신한다.
    const distance = new Map([[start, 0]]);
    const previous = new Map();
    const queue = new MinHeap();
    queue.push({id: start, distance: 0});
    while (queue.items.length > 0) {
      const current = queue.pop();
      if (distance.get(current.id) !== current.distance) continue;
      for (const edge of adjacency.get(current.id)) {
        const candidate = current.distance + edge.meters;
        if (candidate < (distance.get(edge.to) ?? Infinity)) {
          distance.set(edge.to, candidate);
          previous.set(edge.to, current.id);
          queue.push({id: edge.to, distance: candidate});
        }
      }
    }
    return {distance, previous};
  }

  function orderStops(zones, entrance, checkout, meters) {
    // 알고리즘/전략: Held–Karp 비트마스크 동적 계획법. 입구와 계산대가 다른 열린 경로를 푼다.
    // cost[mask * k + last]: mask에 포함된 진열 구역을 방문하고 last에서 끝나는 최소 거리.
    const k = zones.length;
    if (k === 0) return [];
    const all = (1 << k) - 1;
    const cost = new Float64Array((all + 1) * k).fill(Infinity);
    const parent = new Int16Array(cost.length).fill(-1);
    for (let i = 0; i < k; i++) cost[(1 << i) * k + i] = meters(entrance, zones[i]);
    for (let mask = 1; mask <= all; mask++) {
      for (let last = 0; last < k; last++) {
        const soFar = cost[mask * k + last];
        if (!Number.isFinite(soFar)) continue;
        for (let next = 0; next < k; next++) {
          const bit = 1 << next;
          if ((mask & bit) !== 0) continue;
          const index = (mask | bit) * k + next;
          const candidate = soFar + meters(zones[last], zones[next]);
          if (candidate < cost[index]) {
            cost[index] = candidate;
            parent[index] = last;
          }
        }
      }
    }
    let best = Infinity;
    let lastStop = -1;
    for (let i = 0; i < k; i++) {
      const ending = cost[all * k + i] + meters(zones[i], checkout);
      if (ending < best) {
        best = ending;
        lastStop = i;
      }
    }
    let mask = all;
    const reversed = [];
    while (lastStop !== -1) {
      reversed.push(zones[lastStop]);
      const previous = parent[mask * k + lastStop];
      mask ^= 1 << lastStop;
      lastStop = previous;
    }
    return reversed.reverse();
  }

  function expandRoute(waypoints, searches) {
    // 각 구간의 이전 정점 포인터를 따라 실제 통로를 복원한다.
    const path = [waypoints[0]];
    let distance = 0;
    for (let i = 1; i < waypoints.length; i++) {
      const from = waypoints[i - 1];
      const to = waypoints[i];
      const search = searches.get(from);
      const reversed = [];
      for (let node = to; node !== from; node = search.previous.get(node)) reversed.push(node);
      path.push(...reversed.reverse());
      distance += search.distance.get(to);
    }
    return {path, distance};
  }

  function planRoute(store, zoneIds) {
    const {entrance, checkout} = store;
    const adjacency = makeGraph(store);
    // 자료구조: 순서를 보존하는 집합으로 같은 구역의 상품은 한 번만 방문하게 한다.
    const zones = [...new Set(zoneIds)].filter(id => id !== entrance && id !== checkout);
    const searches = new Map();
    for (const from of [entrance, ...zones]) {
      if (!adjacency.has(from)) throw new Error("매장 지도에 없는 위치입니다.");
      searches.set(from, shortestPaths(adjacency, from));
    }
    const meters = (from, to) => searches.get(from).distance.get(to);
    for (const destination of [...zones, checkout]) {
      if (meters(entrance, destination) === undefined) throw new Error("연결되지 않은 매장 위치입니다.");
    }
    const stops = orderStops(zones, entrance, checkout, meters);
    const optimal = expandRoute([entrance, ...stops, checkout], searches);
    const baseline = expandRoute([entrance, ...zones, checkout], searches);
    return {
      ...optimal, stops, baselineDistance: baseline.distance, baselinePath: baseline.path, baselineStops: zones
    };
  }

  return {optimizeCart, planRoute};
});
