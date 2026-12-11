(function () {
  "use strict";

  const {products, store, demo, survey} = window.SmartData;
  const {optimizeCart, planRoute} = window.SmartPlanner;
  // 자료구조: 해시 맵(Map). 장바구니의 상품 ID로 이름, 가격, 진열 구역을 조회한다.
  const byId = new Map(products.map(product => [product.id, product]));
  const nodes = new Map(store.nodes.map(node => [node.id, node]));
  const usedZones = new Set(products.map(product => product.zone));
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

  function searchKey(value) {
    return value.normalize("NFKC").toLocaleLowerCase("ko").replace(/\s+/g, "");
  }

  function renderCatalog() {
    const search = searchKey($("search").value);
    const zone = $("category").value;
    const added = new Set(rows.map(row => row.id));
    // 선형 탐색으로 대표 진열 구역과 공식 상품명·품목을 함께 검색한다.
    const visible = products.filter(product =>
      (!zone || zone === product.zone) &&
      [`${product.manufacturer ?? ""} ${product.name}`, product.category, nodes.get(product.zone).label]
        .some(value => searchKey(value).includes(search)));
    $("catalog-count").textContent = visible.length + " / " + products.length + "개 상품";
    const list = $("catalog-list");
    const results = document.createDocumentFragment();
    for (const product of visible) {
      const row = element("div", "catalog-row");
      const button = element("button", "add-button");
      button.type = "button";
      button.dataset.add = product.id;
      button.disabled = added.has(product.id);
      button.title = button.disabled ? "이미 담은 상품" : product.name + " 담기";
      button.setAttribute("aria-label", product.name + (button.disabled ? " 담김" : " 담기"));
      button.append(icon(button.disabled ? "check" : "plus"));
      const detail = [...new Set([product.manufacturer, product.category, nodes.get(product.zone).label])].filter(Boolean).join(" · ");
      row.append(productInfo(product, detail), element("span", "catalog-price", money(product.price)), button);
      results.append(row);
    }
    if (!visible.length) results.append(element("p", "empty", "검색 결과가 없습니다. 상품명이나 진열 구역을 바꿔 보세요."));
    list.replaceChildren(results);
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
      row.append(productInfo(product, [product.unit, money(product.price)].filter(Boolean).join(" · "), included));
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
      metrics.append(metric("예상 이동 거리 단축", "약 " + number.format(route.baselineDistance - route.distance) + "m",
        "추정 거리 · 등록 순서 " + route.baselineDistance + "m → 최적 " + route.distance + "m"));
    } else {
      metrics.append(metric("예상 이동 거리 단축", "—", "담을 수 있는 상품이 없어 이동 동선을 생략했습니다."));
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
    const colors = {fresh:"#e2ebd7", grocery:"#f0e8ce", chilled:"#e1eceb", life:"#e9e4f0"};
    for (const node of store.zones) {
      const active = sequence.has(node.id);
      const {x, y, width, height} = node.shelf;
      const cx = x + width / 2;
      const cy = y + height / 2;
      const group = svg("g", {});
      group.append(svg("title", {}, node.label + " · " + node.basis));
      group.append(svg("rect", {
        x, y, width, height, rx:5, fill:colors[node.area],
        stroke:active ? color : "#b8c3b3", "stroke-width":active ? 1.9 : 1.15
      }));
      const hasRoom = height >= 48;
      if (hasRoom) {
        group.append(svg("text", {
          x:cx, y:cy-4, "text-anchor":"middle", "font-size":17,
          "font-family":"'Segoe UI Emoji','Apple Color Emoji',sans-serif"
        }, node.icon));
      }
      group.append(svg("text", {
        x:cx, y:cy + (hasRoom ? 16 : 5), "text-anchor":"middle",
        fill:"#273c31", "font-size":15, "font-weight":active ? 750 : 600
      }, node.label));
      // 방문 번호는 도형의 중앙 대신 그래프의 실제 픽업 접점에 붙인다.
      if (active) {
        group.append(svg("circle", {cx:node.x, cy:node.y, r:10.2, fill:color, stroke:"white", "stroke-width":2}),
          svg("text", {x:node.x, y:node.y+4, "text-anchor":"middle", fill:"white", "font-size":11.5, "font-weight":750}, sequence.get(node.id)));
      } else {
        group.append(svg("circle", {cx:node.x, cy:node.y, r:2.4, fill:"#879781"}));
      }
      graphic.append(group);
    }
  }

  function drawLandmarks(graphic) {
    for (const item of store.layout.landmarks) {
      graphic.append(svg("rect", {
        x:item.x, y:item.y, width:item.width, height:item.height, rx:4,
        fill:"#f3f1e8", stroke:"#ced2c4", "stroke-dasharray":"4 3"
      }));
      graphic.append(svg("text", {
        x:item.x + item.width/2, y:item.y + item.height/2 + 4,
        "text-anchor":"middle", fill:"#626e60", "font-size":12.5
      }, item.label));
    }
  }

  function drawEnds(graphic) {
    for (const id of [store.entrance, store.checkout]) {
      const node = nodes.get(id);
      graphic.append(svg("circle", {cx:node.x, cy:node.y, r:6, fill:"#254f38", stroke:"white", "stroke-width":2}),
        svg("rect", {x:node.x+8,y:node.y-13,width:56,height:26,rx:6,fill:"#e4eed7",stroke:"#b7c5a9"}),
        svg("text", {x:node.x+36,y:node.y+5,"text-anchor":"middle",fill:"#254a32","font-size":15,"font-weight":750},node.label));
    }
  }

  function renderMap() {
    const graphic = $("store-map");
    graphic.replaceChildren();
    const base = mode === "base";
    const stops = route ? (base ? route.baselineStops : route.stops) : [];
    const path = route ? (base ? route.baselinePath : route.path) : [];
    const color = base ? "#995934" : "#206748";
    const description = base ? "등록 순서 동선" : "최적 동선";
    const length = route ? (base ? route.baselineDistance : route.distance) : 0;
    const {width, height} = store.layout;
    graphic.setAttribute("viewBox", "0 0 " + width + " " + height);
    const mapName = store.name + " " + store.floor + " 판매 구역도";
    graphic.setAttribute("aria-label", mapName + (route ? " · " + description + " 약 " + length + "m" : ""));
    graphic.append(svg("desc", {}, store.distanceNote));
    graphic.append(svg("rect", {width, height, fill:"#f8f9f1"}));
    graphic.append(svg("text", {x:18,y:31,fill:"#526850","font-size":17,"font-weight":750}, store.floor + "  " + store.name));
    drawLandmarks(graphic);
    const aisles = svg("g", {fill:"none", stroke:"#dce2d4", "stroke-width":6, "stroke-linecap":"round"});
    for (const [from, to] of store.edges) aisles.append(svg("polyline", {points:linePoints([from,to])}));
    graphic.append(aisles);
    if (path.length) {
      const points = linePoints(path);
      graphic.append(svg("polyline", {points, fill:"none", stroke:"white", "stroke-width":9, "stroke-linecap":"round", "stroke-linejoin":"round"}));
      const stroke = {points, fill:"none", stroke:color, "stroke-width":4.5, "stroke-linecap":"round", "stroke-linejoin":"round"};
      if (base) stroke["stroke-dasharray"] = "8 5";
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
    if (route) mapKey.append(element("i", "key-line" + (base ? " base" : "")), document.createTextNode(description + " · 약 " + length + "m"));
    else mapKey.textContent = store.name + " 판매 구역도";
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

  $("catalog-list").addEventListener("click", event => {
    const button = event.target.closest("button[data-add]");
    if (!button || button.disabled) return;
    const id = button.dataset.add;
    rows.push({id, required:false, priority:3});
    renderCatalog();
    updatePlan();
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
    rows = rows.filter(row => row.id !== id);
    renderCatalog();
    updatePlan();
    reportChange(byId.get(id).name + "을 장바구니에서 삭제했습니다.");
  });

  $("budget").addEventListener("input", () => {
    const text = $("budget").value.trim();
    const valid = /^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(text);
    const amount = valid ? Number(text.replaceAll(",", "")) : NaN;
    budget = Number.isSafeInteger(amount) ? amount : null;
    $("budget").setAttribute("aria-invalid", String(budget === null));
    $("budget-error").textContent = budget === null ? "0 이상의 정수 금액을 입력하세요." : "";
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
  for (const zone of store.nodes.filter(node => usedZones.has(node.id))) {
    $("category").add(new Option(zone.label, zone.id));
  }
  $("price-context").textContent = "한국소비자원 참가격 · " + survey.date + " 조사 · " + products.length + "개 상품";
  $("price-source").href = survey.sourceUrl;
  $("price-context").append(document.createElement("br"), "조사일 판매가격으로 계산하므로 오늘의 가격·재고와 다를 수 있습니다.");
  restore();
})();
