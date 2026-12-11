"""참가격 공개 조회 화면에서 왕십리점의 조사 가격을 재현한다. Python 3 표준 라이브러리만 사용."""

import argparse
from collections import Counter
import csv
from datetime import date
from hashlib import sha256
from html import unescape
from io import StringIO
import json
import os
from pathlib import Path
import re
from tempfile import NamedTemporaryFile
from urllib.parse import urlencode
from urllib.request import Request, urlopen


BASE = "https://www.price.go.kr/tprice/"
PRICE_PAGE = BASE + "portal/dailynecessitypriceinfo/priceiteminfo/getPriceItemInfoList.do"
DATASET_URL = "https://www.data.go.kr/data/15083256/fileData.do"
CSV_URL = ("https://www.data.go.kr/cmm/cmm/fileDownload.do?"
           "atchFileId=FILE_000000007781972&fileDetailSn=1&insertDataPrcus=N")
CSV_SHA256 = "7096cf1822a9539e0eee43e2ac5991f6670c45676c9c7255c6c4f2a315f0e472"
SHOP_CODE = "931"
SHOP_NAME = "이마트왕십리점"
AREA = "020100000"  # 참가격 서울특별시 코드
PAGE_SIZE = 100  # 조회 화면에서 제공하는 '100개씩' 옵션


def get_page(url, fields=None):
    body = urlencode(fields).encode() if fields is not None else None
    request = Request(url, data=body, headers={"User-Agent": "SmartCart-course-project/1.0",
                                                "Referer": PRICE_PAGE})
    with urlopen(request, timeout=100) as response:
        return response.read().decode("utf-8")


def visible_text(markup):
    return " ".join(unescape(re.sub(r"<[^>]*>", " ", markup)).split())


def classes_on_site():
    pattern = r'getPriceItemInfoList\.do\?goodClassCode=(\d+)"[^>]*>\s*([^<]+)'
    classes = dict(re.findall(pattern, get_page(PRICE_PAGE)))
    if not classes:
        raise ValueError("공식 페이지에 상품 분류가 없습니다.")
    return {code: visible_text(label) for code, label in classes.items()}


def monthly_csv(survey_date):
    """공개 CSV 원본에서 추출한 양수 판매가격만 사용한다."""
    with urlopen(CSV_URL, timeout=100) as response:
        raw = response.read()
    if sha256(raw).hexdigest() != CSV_SHA256:
        raise ValueError("지정한 2026년 11월 CSV와 다운로드한 파일의 해시가 다릅니다.")
    rows = [row for row in csv.DictReader(StringIO(raw.decode("cp949")))
            if row["조사일"] == survey_date.isoformat() and row["판매업소"] == SHOP_NAME]
    if not rows or any(int(row["판매가격"]) <= 0 for row in rows):
        raise ValueError("지정한 조사일의 판매업소 가격을 확인할 수 없습니다.")
    return rows


def read_class(group_code, group_name, survey_date):
    fields = {"inspectYear": survey_date.strftime("%Y"), "inspectMonth": survey_date.strftime("%m"),
              "inspectDay": survey_date.strftime("%d"), "entpAreaCode": AREA, "entpId": SHOP_CODE,
              "goodClassCode": group_code, "goodSmlclsCode": "", "goodId": "",
              "searchType": "tabSearch", "entpTypeTab": "LM", "entpTypeArr": "LM", "pageUnit": PAGE_SIZE}
    products = []
    unavailable = 0
    page_no = 1
    while True:
        page = get_page(PRICE_PAGE, {**fields, "pageNo": page_no})
        expected_fields = {"hid_entpId": SHOP_CODE, "hid_goodClassCode": group_code,
                           "hid_inspectYear": fields["inspectYear"], "hid_inspectMonth": fields["inspectMonth"],
                           "hid_inspectDay": fields["inspectDay"]}
        header = dict(re.findall(r'<input[^>]* id="(hid_\w+)" value="([^"]*)"', page))
        if any(header.get(key) != value for key, value in expected_fields.items()):
            raise ValueError("서버 응답과 조회 조건이 일치하지 않습니다.")
        count = int(re.search(r'전체\((\d+)\)', page).group(1))
        sub_select = re.search(r'<select id="goodSmlclsCode"[^>]*>(.*?)</select>', page, re.S).group(1)
        subcategories = {code: visible_text(label) for code, label in
                         re.findall(r'<option value="(\d+)"[^>]*>(.*?)</option>', sub_select, re.S)}
        for table_row in re.findall(r'<tr(?:\s[^>]*)?>(.*?)</tr>', page, re.S):
            raw = dict(re.findall(r'<input[^>]* name="(hid_\w+)" value="([^"]*)"', table_row))
            if "hid_cartGoodId" not in raw:
                continue
            if raw["hid_cartEntpId"] != SHOP_CODE or unescape(raw["hid_entpName"]) != SHOP_NAME:
                raise ValueError("다른 지점이 섞인 응답입니다.")
            price_text = raw["hid_goodPrice"].replace(",", "").strip()
            if not price_text or price_text == "0":
                unavailable += 1
                continue
            price = int(price_text)
            product_id = raw["hid_cartGoodId"]
            subcode = raw["hid_smlclsCode"]
            record = {"id": "kca-" + product_id, "sourceProductId": product_id,
                      "name": unescape(raw["hid_cartGoodName"]).strip(), "price": price,
                      "category": subcategories[subcode], "group": group_name,
                      "categoryCode": subcode, "groupCode": group_code}
            # 공식 가격 칸의 첫 줄은 판매가격/판매단위, 두 번째 줄은 비교를 위한 단위가격이다.
            price_cell = re.search(r'name="hid_smlclsCode"[^>]*>\s*</td>\s*<td[^>]*>(.*?)</td>',
                                   table_row, re.S).group(1)
            display = visible_text(re.split(r"<br\s*/?>", price_cell, maxsplit=1, flags=re.I)[0])
            sale = re.fullmatch(r"([\d,]+)\s*원\s*/\s*(.+)", display)
            if sale:
                if int(sale.group(1).replace(",", "")) != price:
                    raise ValueError(f"{record['name']}의 표시 가격이 원문 가격과 다릅니다.")
                record["unit"] = sale.group(2)
            if not record["name"] or price <= 0:
                raise ValueError("상품명 또는 판매가격이 올바르지 않습니다.")
            products.append(record)
        if page_no * PAGE_SIZE >= count:
            break
        page_no += 1
    print(f"{group_name}: 조회목록 {count}개, 확보한 지점 가격 {len(products)}개, 가격 없는 행 {unavailable}개")
    return products


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--date", default="2026-11-20", type=date.fromisoformat,
                        help="참가격 조회 화면에 등록된 조사일 YYYY-MM-DD")
    parser.add_argument("--output", type=Path, default=Path(__file__).resolve().parents[1] / "data/wangsimni-prices.js")
    args = parser.parse_args()
    stores = json.loads(get_page(BASE + "common/code/getEntpList.do",
                                 {"entpTypeCode": "LM", "entpAreaCode": AREA, "memberId": ""}))["json"]
    if not any(str(s["CODE"]) == SHOP_CODE and s["CODE_NAME"] == SHOP_NAME for s in stores):
        raise ValueError("공식 서울 대형마트 목록에서 지점을 확인할 수 없습니다.")
    authoritative = monthly_csv(args.date)
    classified = []
    for code, name in sorted(classes_on_site().items()):
        classified.extend(read_class(code, name, args.date))
    index = {item["name"]: item for item in classified}
    if len(index) != len(classified):
        raise ValueError("같은 상품명이 여러 번 나타나 자동 분류를 중단합니다.")
    rows = []
    for source in authoritative:
        name = source["상품명"]
        price = int(source["판매가격"])
        item = index.pop(name)
        if item["price"] != price:
            raise ValueError(f"{name}: 월간 CSV와 참가격 조사 화면의 판매가격이 다릅니다.")
        # 가격·제조사는 원본 CSV, 상품 ID·분류·판매규격은 같은 날 같은 지점의 참가격 상세 행.
        item["price"] = price
        if source["제조사"]:
            item["manufacturer"] = source["제조사"]
        if source["세일여부"]:
            item["sale"] = source["세일여부"]
        if source["원플러스원"]:
            item["onePlusOne"] = source["원플러스원"]
        rows.append(item)
    if index:
        raise ValueError("참가격에만 있는 상품이 있습니다. 두 자료의 조사 회차를 확인하세요.")
    product_ids = Counter(p["id"] for p in rows)
    if not rows or any(n != 1 for n in product_ids.values()):
        raise ValueError("결과가 없거나 같은 조사일·지점의 같은 상품이 중복되었습니다.")
    rows.sort(key=lambda p: (p["groupCode"], p["categoryCode"], int(p["sourceProductId"])))
    payload = {"branch": SHOP_NAME, "branchCode": SHOP_CODE, "date": args.date.isoformat(),
               "source": "한국소비자원 · 생필품 가격 정보 (2026년 11월)",
               "sourceUrl": DATASET_URL, "downloadUrl": CSV_URL, "sourceSha256": CSV_SHA256,
               "classificationUrl": PRICE_PAGE,
               "products": rows}
    # 스냅샷은 설치 없이 file:// 및 Node.js에서 동일하게 읽을 수 있는 데이터 파일로 저장한다.
    source = """// 한국소비자원 참가격 왕십리점 조사 가격. 금액은 원 단위이며 당시 조사값입니다.
// tools/fetch_wangsimni_prices.py로 조회·재현합니다. category는 공식 품목, group은 공식 상위 분류입니다.
(function (root, build) {
  const data = build();
  if (typeof module === "object" && module.exports) module.exports = data;
  else root.WangsimniPrices = data;
})(globalThis, function () {
  "use strict";
  return """ + json.dumps(payload, ensure_ascii=False, indent=2) + ";\n});\n"
    with NamedTemporaryFile(mode="w", encoding="utf-8", newline="\n", dir=args.output.parent,
                            delete=False) as tmp:
        tmp.write(source)
    os.replace(tmp.name, args.output)
    print(f"{SHOP_NAME} {args.date} | {len(rows)}종 | 각 1개 총액 {sum(p['price'] for p in rows):,}원")


if __name__ == "__main__":
    main()
