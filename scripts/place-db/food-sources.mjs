// 음식 출처 파일 → 공통 모양(item). 출처: 상가정보 1개 · 동작구 인허가 3개.
// 업종 규칙 = food 2026-12-28 노트(departments/food/specs/2026-12-28-동작구-맛집-출처-역할.md ③, 매니저 잠정 채택)

// 줄 → 칸. 따옴표 안의 쉼표 · 줄바꿈 · "" 를 처리한다
export async function* parseCsv(lines) {
  let record = '';
  for await (const line of lines) {
    record = record ? `${record}\n${line}` : line;
    if ((record.split('"').length - 1) % 2) continue; // 따옴표가 안 닫혔다 — 다음 줄까지 한 칸이다
    if (record) {
      yield [...record.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => m[1]?.replaceAll('""', '"') ?? m[2]);
    }
    record = '';
  }
  if (record) throw new Error('CSV 가 따옴표 안에서 끝났다 — 파일이 잘렸을 수 있다');
}

// 도로명 + 건물번호. 인허가 주소에 붙는 층 · 호 · (동)을 떼고 비교하려고 쓴다
export function roadKey(address) {
  // 「상도로55길 1」의 55 는 건물번호가 아니라 도로명이다 — 뒤에 「길」 · 「가길」이 붙는 숫자는 건물번호로 읽지 않는다
  const m = /[가-힣]+구\s+(\S+(?:로|길))\s*(지하)?\s*(\d+(?:-\d+)?)(?![\d-]|[가-힣]*길)/.exec(address ?? '');
  return m ? `${m[1]}${m[2] ?? ''} ${m[3].replace(/-0$/, '')}` : (address ?? '');
}

const text = (v) => (v ?? '').trim();
const number = (v) => (text(v) === '' ? null : Number(v));
const compact = (raw) => Object.fromEntries(Object.entries(raw).filter(([, v]) => text(v) !== ''));

// ─── 상가(상권)정보 — 공공데이터포털 파일 15083033 ─────────────────────────────
// 상가 업종은 「구내식당」인데 일반 식당으로 영업 허가를 받은 곳이 있다(예: 고유부) — 이 업종만 인허가 업태를 믿는다
export const CANTEEN = '구내식당';
const SBIZ_EXCLUDED = [['I211', '주점'], ['I20701', CANTEEN], ['I21002', '떡/한과'], ['I21099', '그 외 기타 간이']]; // 코드 앞부분 → 이유
const SBIZ_CAFE = ['I21201', 'I21001', 'I21008']; // 카페 · 빵/도넛 · 아이스크림/빙수. 나머지는 음식점

export const SBIZ = {
  catalog: {
    source: 'sbiz.store',
    display_name: '소상공인시장진흥공단 상가(상권)정보',
    attribution: '출처: 소상공인시장진흥공단 상가(상권)정보(공공데이터포털)',
    url: 'https://www.data.go.kr/data/15083033/fileData.do',
    license_note: '이용허락범위 제한 없음 · departments/food/sources/sbiz-store-info.md',
  },
  encoding: 'utf-8',
  srs: 'EPSG:4326',
  // 분기마다 사라짐 4~16% · 새로 나타남 6~19%(ID 기준, 2025-12~2026-09 실측) → 그 위로 여유를 둔 30%
  stopRatio: 0.3,
  mayShrink: true,
  columns: ['상가업소번호', '상호명', '지점명', '상권업종대분류코드', '상권업종소분류코드', '상권업종소분류명',
    '시도코드', '시군구코드', '행정동명', '지번주소', '도로명주소', '경도', '위도'],
  // 이 지역의 음식 업종 행만 센다
  inScope: (raw, region) => raw['시군구코드'] === region && raw['상권업종대분류코드'] === 'I2',
  exclude: (raw) => SBIZ_EXCLUDED.find(([code]) => raw['상권업종소분류코드'].startsWith(code))?.[1],
  toItem: (raw) => ({
    id: text(raw['상가업소번호']),
    name: [text(raw['상호명']), text(raw['지점명'])].filter(Boolean).join(' '),
    address: text(raw['도로명주소']) || text(raw['지번주소']) || null,
    kind: SBIZ_CAFE.includes(raw['상권업종소분류코드']) ? '카페' : '음식점',
    x: number(raw['경도']), y: number(raw['위도']),
    raw: compact(raw),
  }),
};

// ─── 동작구 인허가 — 서울 열린데이터광장(일반 · 휴게 · 제과). 세 파일의 칼럼이 같다 ─────────
const LICENSE_MEAL = ['한식', '중국식', '일식', '경양식', '분식', '식육(숯불구이)', '횟집', '통닭(치킨)', '패스트푸드', '외국음식전문점(인도,태국등)',
  '뷔페식', '김밥(도시락)', '탕류(보신용)', '냉면집', '패밀리레스트랑', '복어취급'];
const LICENSE_CAFE = ['커피숍', '까페', '다방', '전통찻집', '떡카페', '아이스크림', '과자점', '제과점영업'];
const LICENSE_NEVER = ['편의점', '출장조리'];
// 상가와 묶이지 않았을 때만 업태로 뺀다(상가 업종이 업태보다 먼저다). 「호프/통닭」은 치킨집과 술집이 섞여 있다
const LICENSE_OFF_MENU = ['정종/대포집/소주방', '호프/통닭', '라이브카페', '푸드트럭', '키즈카페', '백화점', '철도역구내'];
const CAFE_NAME = /카페|커피|디저트|베이커리/;
// 업태가 「기타」 · 「일반조리판매」 · 빈 값 · 표에 없는 값 — 폐업 · 신규는 좇되 식사 후보로는 안 나온다(뷰의 spot_role 이 NULL)
export const UNSORTED = '음식 미분류';
function licenseKind(type, name) {
  if (LICENSE_CAFE.includes(type)) return '카페';
  if (LICENSE_MEAL.includes(type)) return '음식점';
  return !LICENSE_OFF_MENU.includes(type) && CAFE_NAME.test(name) ? '카페' : UNSORTED;
}

const license = (source, label, oa) => ({
  catalog: {
    source,
    display_name: `서울 동작구 ${label} 인허가`,
    attribution: `출처: 서울 열린데이터광장 동작구 ${label} 인허가 정보`,
    url: `https://data.seoul.go.kr/dataList/${oa}/S/1/datasetView.do`,
    license_note: '이용허락범위 제한 없음 · departments/food/sources/seoul-open-data.md',
  },
  encoding: 'euc-kr', // WHATWG 의 euc-kr = CP949
  srs: 'EPSG:5174',
  // 2026년 동작구 폐업은 많은 달이 87건, 신규는 55건(food 집계) = 영업 중의 2% 안팎. 석 달을 건너뛰어도 10% 를 넘지 않는다
  stopRatio: 0.1,
  mayShrink: false, // 폐업한 곳도 행으로 남는 자료라 줄어들 이유가 없다
  columns: ['관리번호', '인허가일자', '영업상태코드', '영업상태명', '폐업일자', '지번주소', '도로명주소', '사업장명', '최종수정일자', '업태구분명', '좌표정보(X)', '좌표정보(Y)'],
  inScope: () => true,
  exclude: (raw) => (LICENSE_NEVER.includes(raw['업태구분명']) ? raw['업태구분명'] : undefined),
  toItem: (raw) => {
    const type = text(raw['업태구분명']);
    const name = text(raw['사업장명']);
    return {
      id: text(raw['관리번호']),
      name,
      address: text(raw['도로명주소']) || text(raw['지번주소']) || null,
      kind: licenseKind(type, name),
      x: number(raw['좌표정보(X)']), y: number(raw['좌표정보(Y)']),
      closed: text(raw['영업상태코드']) !== '01',
      statusText: text(raw['영업상태명']),
      openedOn: text(raw['인허가일자']) || null,
      closedOn: text(raw['폐업일자']) || null,
      offMenu: LICENSE_OFF_MENU.includes(type) ? type : null,
      raw: compact(raw),
    };
  },
});
export const LICENSES = {
  general: license('localdata.food.general', '일반음식점', 'OA-18671'),
  rest: license('localdata.food.rest', '휴게음식점', 'OA-18696'),
  bakery: license('localdata.food.bakery', '제과점영업', 'OA-18421'),
};
// 대조용 — 적재하지 않는다. 음식점을 닫고 즉석판매제조가공업으로 이어 가는 곳을 「폐업」으로 단정하지 않으려고 본다(food 노트 ② 예외 2)
export const INSTANT = license('localdata.food.instant', '즉석판매제조가공업', 'OA-18446');

// 동작구 모범음식점 — 장소가 아니라 속성(주된음식)이다. 허가(신고)번호 = 인허가 관리번호. 맛 · 인기의 근거로 쓰지 않는다
export const MODEL = {
  catalog: {
    source: 'seoul.model_restaurant',
    display_name: '서울 동작구 모범음식점 지정 현황',
    attribution: '출처: 서울 열린데이터광장 동작구 모범음식점 지정 현황',
    url: 'https://data.seoul.go.kr/dataList/OA-10602/S/1/datasetView.do',
    license_note: '이용허락범위 제한 없음 · departments/food/sources/seoul-open-data.md',
  },
  encoding: 'euc-kr',
  columns: ['지정년도', '지정번호', '지정일자', '업소명', '허가(신고)번호', '주된음식'],
  inScope: () => true,
  exclude: (raw) => (text(raw['주된음식']) ? undefined : '주된음식 없음'),
  toItem: (raw) => ({
    id: `${text(raw['허가(신고)번호'])} ${text(raw['지정년도'])}-${text(raw['지정번호'])}`,
    name: text(raw['업소명']),
    licenseId: text(raw['허가(신고)번호']),
    dish: text(raw['주된음식']),
    designatedOn: /^\d{8}$/.test(text(raw['지정일자'])) ? text(raw['지정일자']).replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3') : null,
  }),
};
// 이름이 달라 규칙으로는 못 묶지만 같은 가게로 확인한 것. 이름 비교를 느슨하게 하는 대신 번호로 한 건씩 적는다.
// ids 의 첫 번째가 있는 장소에 나머지를 붙인다.
export const SAME_PLACE = [{
  ids: ['sbiz.store MA010120220800434021', 'localdata.food.rest 3190000-104-1984-01169'],
  reason: '상가 「터방내」와 인허가 「터방네」는 주소(흑석로 101-7)가 같고 표기만 다른 한 카페(food 리서치 03aa36c · 매니저 확정)',
  checkedOn: '2026-12-28',
}];
// 구내식당에서 살린 곳이 일반 손님을 받는다는 근거로 치는 속성(food 15ff7da). 모범음식점 지정은 MODEL 로 따로 본다.
// emochu_pick = 직접 고른 목록 · open_to_public = 고르지는 않았지만 인정맛집 · 취재 · 제보 · 직접 확인으로 손님을 받는 것을 안 곳
export const PUBLIC_ATTRS = ['emochu_pick', 'open_to_public'];
export const isLicense = (source) => source.startsWith('localdata.food.');

// 파일 하나를 읽는다. 원본 건수(count) = items + excludedItems + 반복 · 빈 값(excluded 에 이유별로)
export async function readFeed(spec, lines, region) {
  let header;
  let rows = 0;
  let count = 0;
  let lastModified = '';
  const items = new Map();
  const excluded = {};
  const excludedItems = [];
  const exclude = (reason) => { excluded[reason] = (excluded[reason] ?? 0) + 1; };
  for await (const cells of parseCsv(lines)) {
    if (!header) {
      header = cells.map((c) => c.replace(/^\uFEFF/, ''));
      const missing = spec.columns.filter((c) => !header.includes(c));
      if (missing.length) throw new Error(`${spec.catalog.source} 파일의 칼럼이 바뀌었다 — 없는 칼럼: ${missing.join(', ')}`);
      continue;
    }
    rows += 1;
    if (cells.length !== header.length) throw new Error(`${spec.catalog.source} ${rows}번째 행의 칸 수가 ${cells.length} — 머리글은 ${header.length}`);
    const raw = Object.fromEntries(header.map((h, i) => [h, cells[i]]));
    if (!spec.inScope(raw, region)) continue;
    count += 1;
    const modified = text(raw['최종수정일자']).slice(0, 10);
    if (modified > lastModified) lastModified = modified;
    const item = spec.toItem(raw);
    const reason = spec.exclude(raw);
    if (!item.id || !item.name) exclude('ID 또는 이름 없음');
    else if (items.has(item.id)) exclude('같은 ID 반복');
    else if (reason) {
      exclude(reason);
      excludedItems.push({ ...item, reason });
    } else items.set(item.id, item);
  }
  return { ...spec, rows, count, lastModified: lastModified || null, items: [...items.values()], excluded, excludedItems };
}
