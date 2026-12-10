(function () {
  "use strict";

  const {products, store, demo} = window.SmartData;
  const {optimizeCart, planRoute} = window.SmartPlanner;
  // 자료구조: 해시 맵(Map). 장바구니의 상품 ID로 이름, 가격, 진열 구역을 조회한다.
  const byId = new Map(products.map(product => [product.id, product]));
  const nodes = new Map(store.nodes.map(node => [node.id, node]));
  const categories = [...new Set(products.map(product => product.category))];
  const number = new Intl.NumberFormat("ko-KR");
  const money = value => number.format(value) + "원";
  const $ = id => document.getElementById(id);
  const svgNS = "http://www.w3.org/2000/svg";
  let rows = [];
  let budget = null;
  let mode = "best";
  let route = null;
  let result = null;

  function element(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value !== undefined) node.textContent = value;
    return node;
  }

  function svg(tag, attributes, value) {
    const node = document.createElementNS(svgNS, tag);
    for (const [key, attr] of Object.entries(attributes)) node.setAttribute(key, attr);
    if (value !== undefined) node.textContent = value;
    return node;
  }

  function icon(name) {
    const graphic = svg("svg", {class: "icon", "aria-hidden": "true"});
    graphic.append(svg("use", {href: "#i-" + name}));
    return graphic;
  }

  function productInfo(product, detail, state) {
    const main = element("div", "product-main");
    const picture = element("span", "product-icon", product.icon);
    picture.setAttribute("aria-hidden", "true");
    const info = element("div", "product-info");
    const meta = element("div", "product-details", detail);
    if (state) {
      const omitted = state === "제외";
      meta.append(element("span", "row-status" + (omitted ? " omitted" : ""), "· " + state));
    }
    info.append(element("span", "product-name", product.name), meta);
    main.append(picture, info);
    return main;
  }

  function optionSelect(className, label, options, value) {
    const select = element("select", className);
    select.setAttribute("aria-label", label);
    for (const [key, text] of options) select.add(new Option(text, key));
    select.value = value;
    return select;
  }

  function renderCatalog() {
    const search = $("search").value.trim().toLocaleLowerCase("ko");
    const category = $("category").value;
    const added = new Set(rows.map(row => row.id));
    // 알고리즘: 선형 탐색. 상품 목록을 한 번 훑어 카테고리와 부분 문자열 조건을 모두 만족하는 항목을 찾는다.
    const visible = products.filter(product =>
      (!category || category === product.category) && product.name.toLocaleLowerCase("ko").includes(search));
    $("catalog-count").textContent = visible.length + "개 상품";
    const list = $("catalog-list");
    list.replaceChildren();
    for (const product of visible) {
      const row = element("div", "catalog-row");
      const button = element("button", "add-button");
      button.type = "button";
      button.dataset.add = product.id;
      button.disabled = added.has(product.id);
      button.title = button.disabled ? "이미 담은 상품" : product.name + " 담기";
      button.setAttribute("aria-label", product.name + (button.disabled ? " 담김" : " 담기"));
      button.append(icon(button.disabled ? "check" : "plus"));
      row.append(productInfo(product, product.category + " · " + product.unit), element("span", "catalog-price", money(product.price)), button);
      list.append(row);
    }
    if (!visible.length) list.append(element("p", "empty", "검색 결과가 없습니다. 상품명이나 카테고리를 변경해 보세요."));
  }

  function renderCart() {
    $("cart-count").textContent = rows.length;
    const list = $("cart-list");
    list.replaceChildren();
    if (!rows.length) list.append(element("p", "empty", "아직 담은 상품이 없습니다. 상품 찾기에서 장바구니에 담아보세요."));
    const selected = new Set(result?.selectedIds || []);
    for (const item of rows) {
      const product = byId.get(item.id);
      const row = element("div", "cart-row");
      row.dataset.id = item.id;
      const included = result?.feasible ? (selected.has(item.id) ? "추천" : "제외") : "";
      row.append(productInfo(product, product.unit + " · " + money(product.price), included));
      const tools = element("div", "cart-tools");
      const type = optionSelect("type-select", product.name + " 구매 구분", [["optional","선택"],["required","필수"]], item.required ? "required" : "optional");
      type.dataset.action = "type";
      const priority = optionSelect("priority-select", product.name + " 선택 선호도", [1,2,3,4,5].map(n => [String(n), "선호 " + n]), String(item.priority));
      priority.disabled = item.required;
      priority.title = item.required ? "필수 상품은 항상 포함되므로 선호도를 사용하지 않습니다." : "선호도 1점(낮음)부터 5점(높음)";
      priority.dataset.action = "priority";
      const remove = element("button", "remove");
      remove.type = "button";
      remove.dataset.action = "remove";
      remove.title = product.name + " 삭제";
      remove.setAttribute("aria-label", remove.title);
      remove.append(icon("x"));
      tools.append(type, priority, remove);
      row.append(tools);
      list.append(row);
    }
  }

  function metric(label, value, detail) {
    const box = element("div", "metric");
    box.append(element("span", "", label), element("strong", "", value), element("small", "", detail));
    return box;
  }

  function price(label, amount) {
    const box = element("div");
    const amountText = element("div", "big-price", number.format(amount));
    amountText.append(element("small", "", "원"));
    box.append(element("p", "summary-label", label), amountText);
    return box;
  }

  function renderSummary() {
    const container = $("summary-content");
    const pill = $("summary-state");
    container.replaceChildren();
    pill.className = "state-pill";
    if (budget === null || !rows.length || !result?.feasible) {
      const invalid = budget === null;
      const missing = !rows.length;
      pill.textContent = invalid ? "예산 확인" : missing ? "대기 중" : "예산 부족";
      if (invalid || !missing) pill.classList.add("problem");
      if (!invalid && !missing) {
        container.append(price("필수 상품 합계", result.requiredCost),
          element("p", "summary-notice", "현재 예산보다 " + money(result.requiredCost - budget) + " 많습니다. 예산을 늘리거나 일부 필수 상품을 선택 상품으로 바꿔주세요."));
      } else {
        container.append(element("p", "summary-notice", invalid ? "예산을 정수 금액으로 입력하면 추천 결과를 확인할 수 있습니다." : "상품 찾기에서 구매할 상품을 담으면 예산과 동선을 계산합니다."));
      }
      return;
    }
    const fullCost = rows.reduce((total, item) => total + byId.get(item.id).price, 0);
    const count = result.selectedIds.length;
    pill.textContent = "예산 이내";
    container.append(price("예상 결제 금액", result.total));
    const meter = element("div", "meter");
    const fill = element("span");
    fill.style.width = (budget ? Math.min(100, result.total / budget * 100) : 0) + "%";
    meter.append(fill);
    const balance = element("div", "balance");
    balance.append(element("span", "", "예산 " + money(budget)), element("strong", "", "잔액 " + money(budget - result.total)));
    const metrics = element("div", "summary-metrics");
    metrics.append(metric("전체 목록 대비 지출 감소", money(fullCost - result.total), "전체 " + money(fullCost) + " → 추천 " + money(result.total)));
    if (route) {
      metrics.append(metric("등록 순서 대비 거리 단축", number.format(route.baselineDistance - route.distance) + "m",
        "같은 상품 · 등록 순서 " + route.baselineDistance + "m → 최적 " + route.distance + "m"));
    } else {
      metrics.append(metric("등록 순서 대비 거리 단축", "—", "담을 수 있는 상품이 없어 이동 동선을 생략했습니다."));
    }
    const numRequired = rows.filter(item => item.required).length;
    container.append(meter, balance, metrics, element("p", "score-info",
      "총 " + rows.length + "개 중 " + count + "개 추천 · 필수 " + numRequired + "개 포함 · 선택 선호도 합계 " + result.score + "점"));
  }

  function linePoints(ids) {
    return ids.map(id => {
      const node = nodes.get(id);
      return node.x + "," + node.y;
    }).join(" ");
  }

  function drawShelves(graphic, stops, color) {
    const sequence = new Map(stops.map((id, index) => [id, index + 1]));
    for (const node of store.nodes.filter(item => item.kind === "zone")) {
      const active = sequence.has(node.id);
      const group = svg("g", {});
      const tint = active ? "#e7efd6" : "#eeeee4";
      const edge = active ? "#b4c7a1" : "#cfd4c3";
      const ink = active ? "#294e36" : "#626c60";
      group.append(svg("rect", {x: node.x-43, y: node.y-33, width: 86, height: 40, rx: 7, fill: tint, stroke: edge, "stroke-width": 1.3}));
      group.append(svg("path", {d: "M" + (node.x-36) + " " + (node.y+2) + "h72", stroke: edge, "stroke-width": 2}));
      const text = svg("text", {x: node.x, y: node.y-9, fill: ink, "text-anchor":"middle", "font-size": 13.5, "font-weight": 700});
      text.textContent = node.icon + " " + node.label;
      group.append(text);
      if (active) {
        group.append(svg("circle", {cx: node.x, cy: node.y+5, r: 9.2, fill: color, stroke: "#f8faf2", "stroke-width": 1.4}),
          svg("text", {x: node.x, y: node.y+8.7, "text-anchor":"middle", fill: "white", "font-size": 10.5, "font-weight": 750}, sequence.get(node.id)));
      } else {
        group.append(svg("circle", {cx: node.x, cy: node.y+5, r: 3.3, fill: "#93a087"}));
      }
      graphic.append(group);
    }
  }

  function drawEnds(graphic) {
    for (const id of [store.entrance, store.checkout]) {
      const node = nodes.get(id);
      const fill = id === store.entrance ? "#deedbc" : "#d8e5d5";
      graphic.append(svg("rect", {x:node.x-37, y:node.y-12, width:74, height:26, rx:12, fill, stroke:"#a9bea1"}),
        svg("text", {x:node.x, y:node.y+5.5, "text-anchor":"middle", fill:"#264e38", "font-size":14, "font-weight":750}, node.label));
    }
  }

  function renderMap() {
    const graphic = $("store-map");
    graphic.replaceChildren();
    const base = mode === "base";
    const stops = route ? (base ? route.baselineStops : route.stops) : [];
    const path = route ? (base ? route.baselinePath : route.path) : [];
    const color = base ? "#995934" : "#266244";
    const description = base ? "등록 순서 동선" : "최적 동선";
    const length = route ? (base ? route.baselineDistance : route.distance) : 0;
    graphic.setAttribute("aria-label", route ? description + " 지도 · " + length + "m" : "모의 매장 기본 지도");
    const defs = svg("defs", {});
    const pattern = svg("pattern", {id:"floor-pattern", width:13, height:13, patternUnits:"userSpaceOnUse"});
    pattern.append(svg("circle", {cx:2, cy:2, r:.8, fill:"#d3dbca"}));
    defs.append(pattern);
    graphic.append(defs, svg("rect",{width:640, height:340, fill:"url(#floor-pattern)"}));
    const aisles = svg("g", {fill:"none", stroke:"#d9dfcf", "stroke-width":8, "stroke-linecap":"round"});
    for (const [from, to] of store.edges) aisles.append(svg("polyline", {points: linePoints([from,to])}));
    graphic.append(aisles);
    if (path.length) {
      const points = linePoints(path);
      graphic.append(svg("polyline",{points, fill:"none", stroke:"#fffef6", "stroke-width":9, "stroke-linecap":"round", "stroke-linejoin":"round"}));
      const stroke = {points, fill:"none", stroke:color, "stroke-width":4.6, "stroke-linecap":"round", "stroke-linejoin":"round"};
      if (base) stroke["stroke-dasharray"] = "7 5";
      graphic.append(svg("polyline",stroke));
    }
    drawShelves(graphic, stops, color);
    drawEnds(graphic);
    for (const key of ["best","base"]) {
      $("mode-" + key).setAttribute("aria-pressed", mode === key);
      $("mode-" + key).disabled = !route;
    }
    const mapKey = $("map-key");
    mapKey.replaceChildren();
    if (route) mapKey.append(element("i", "key-line" + (base ? " base" : "")), document.createTextNode(description + " · " + length + "m"));
    else mapKey.textContent = "매장 기본 지도";
    const directions = $("itinerary");
    directions.replaceChildren();
    if (!route) {
      directions.textContent = "추천 상품이 있으면 방문 순서가 표시됩니다.";
      return;
    }
    directions.append(element("strong", "", "방문 순서"));
    for (const [index, id] of [store.entrance, ...stops, store.checkout].entries()) {
      if (index) directions.append(element("span", "arrow", "›"));
      directions.append(element("span", [store.entrance, store.checkout].includes(id) ? "endpoint" : "", nodes.get(id).label));
    }
  }

  function updatePlan() {
    result = budget === null ? null : optimizeCart(products, rows, budget);
    route = result?.feasible && result.selectedIds.length
      ? planRoute(store, result.selectedIds.map(id => byId.get(id).zone))
      : null;
    renderCart();
    renderSummary();
    renderMap();
  }

  function restore() {
    rows = demo.rows.map(row => ({...row}));
    budget = demo.budget;
    mode = "best";
    $("budget").value = String(budget);
    $("budget").setAttribute("aria-invalid", "false");
    $("budget-error").textContent = "";
    $("search").value = "";
    $("category").value = "";
    renderCatalog();
    updatePlan();
  }

  function reportChange(message) {
    $("live-status").textContent = message;
  }

  // 목록을 새로 그려도 키보드 사용자는 같은 위치에서 다음 상품을 계속 처리할 수 있다.
  function focusAfterChange(list, selector, index) {
    const buttons = Array.from(list.querySelectorAll(selector));
    const next = buttons.slice(index).find(button => !button.disabled);
    const previous = buttons.slice(0, index).reverse().find(button => !button.disabled);
    (next || previous || $("search")).focus();
  }

  $("catalog-list").addEventListener("click", event => {
    const button = event.target.closest("button[data-add]");
    if (!button || button.disabled) return;
    const id = button.dataset.add;
    const list = $("catalog-list");
    const index = Array.from(list.querySelectorAll("[data-add]")).indexOf(button);
    rows.push({id, required:false, priority:3});
    renderCatalog();
    updatePlan();
    if (event.detail === 0) focusAfterChange(list, "[data-add]", index);
    reportChange(byId.get(id).name + "을 장바구니에 담았습니다.");
  });

  $("cart-list").addEventListener("change", event => {
    const select = event.target;
    const id = select.closest(".cart-row")?.dataset.id;
    const item = rows.find(row => row.id === id);
    if (!item) return;
    if (select.dataset.action === "type") item.required = select.value === "required";
    if (select.dataset.action === "priority") item.priority = Number(select.value);
    const action = select.dataset.action;
    updatePlan();
    const newRow = Array.from($("cart-list").children).find(row => row.dataset.id === id);
    newRow?.querySelector('[data-action="' + action + '"]')?.focus({preventScroll:true});
    reportChange(byId.get(id).name + " 변경을 추천에 반영했습니다.");
  });

  $("cart-list").addEventListener("click", event => {
    const button = event.target.closest('button[data-action="remove"]');
    if (!button) return;
    const id = button.closest(".cart-row").dataset.id;
    const index = rows.findIndex(row => row.id === id);
    rows.splice(index, 1);
    renderCatalog();
    updatePlan();
    if (event.detail === 0) focusAfterChange($("cart-list"), ".remove", index);
    reportChange(byId.get(id).name + "을 장바구니에서 삭제했습니다.");
  });

  $("budget").addEventListener("input", () => {
    const text = $("budget").value.trim();
    const valid = /^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(text);
    const amount = valid ? Number(text.replaceAll(",", "")) : NaN;
    budget = Number.isSafeInteger(amount) ? amount : null;
    $("budget").setAttribute("aria-invalid", String(budget === null));
    let message = "";
    if (!valid) message = "0 이상의 정수 금액을 입력하세요.";
    else if (budget === null) message = "예산은 " + money(Number.MAX_SAFE_INTEGER) + "까지 입력할 수 있습니다.";
    $("budget-error").textContent = message;
    updatePlan();
  });
  $("budget").addEventListener("blur", () => { if (budget !== null) $("budget").value = String(budget); });
  $("budget").addEventListener("keydown", event => { if (event.key === "Enter") $("budget").blur(); });
  $("search").addEventListener("input", renderCatalog);
  $("category").addEventListener("change", renderCatalog);
  for (const nextMode of ["best", "base"]) {
    $("mode-" + nextMode).addEventListener("click", () => { mode = nextMode; renderMap(); });
  }
  $("restore").addEventListener("click", () => { restore(); reportChange("기본 장보기 예시를 복원했습니다."); });
  for (const category of categories) $("category").add(new Option(category, category));
  restore();
})();
