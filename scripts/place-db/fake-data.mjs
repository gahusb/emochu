// 장소 DB 시험 적재용 가짜 데이터 (스키마 v2) — 외부 호출 없음, 시드가 같으면 결과가 같다.
// 비율은 규모추정 리포트의 가정을 따른다(departments/engineering/reports/2026-12-16-place-db-규모추정.md):
//   변화 기록 = 장소당 1.2(첫 등록 1 + 상태 변화 0.2) · 인기 신호 = 장소 20% × 주 1회 × 2종 × 52주
// 규모추정에 없던 것은 아래 RATIOS 가정으로 따로 잰다. 공사 응답 형식(modifiedtime 등)은 흉내일 뿐 근거가 아니다.

export const RATIOS = {
  changeStatusPerPlace: 0.2,
  signalPlaceShare: 0.2,
  signalKinds: 2,
  signalWeeks: 52,
  secondSourceShare: 0.3,   // 장소의 30% 가 두 번째 출처(인허가형)를 가진다
  textShare: 0.6,           // 공사 출처의 60% 가 소개문을 가진다
  imagesPerSource: 2,       // 공사 출처당 이미지 평균 2장
  barrierFreeShare: 0.1,    // 장소의 10% 에 무장애 정보
  createdShare: 0.05,       // 첫 적재 뒤 새로 나타난 곳(나머지는 baseline)
  goodPriceShare: 0.05,     // 음식점의 5% 가 착한가격업소 지정
  scanRegions: 255,         // 지역별 주 1회 훑기
  scanSources: 2,
  regionTopicSignals: 17,   // 시도 × 테마 1개 × 52주
  nationalTopics: 5,        // 전국 테마 × 52주
};

const KINDS = [
  // [kind, contenttypeid, 비중, cat3]
  ['관광지', 12, 0.3, 'A01010100'], ['문화시설', 14, 0.1, 'A02060100'], ['축제', 15, 0.05, 'A02070200'],
  ['레포츠', 28, 0.05, 'A03020200'], ['숙박', 32, 0.08, 'B02010100'], ['쇼핑', 38, 0.02, 'A04010100'],
  ['음식점', 39, 0.34, 'A05020100'], ['카페', 39, 0.06, 'A05020900'],
];
const STATUSES = ['영업 중', '영업 중', '영업 중', '영업 중', '영업 중', '영업 중', '영업 중', '미확인', '휴업', '폐업'];
const SYLLABLES = '가나다라마바사아자차카타파하강남북동서산천해솔빛들숲달별바람구름';
const BASE_DAY = Date.UTC(2027, 0, 1);

function rng(seed) {
  // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const day = (offset) => new Date(BASE_DAY + offset * 86400000).toISOString().slice(0, 10);

export function generateFakeData(n, seed = 1) {
  const r = rng(seed);
  const int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const word = (len) => Array.from({ length: len }, () => pick(SYLLABLES)).join('');
  const pickKind = () => {
    let x = r();
    for (const k of KINDS) { if ((x -= k[2]) < 0) return k; }
    return KINDS[KINDS.length - 1];
  };

  const out = {
    // tourapi.* 는 schema.sql 이 넣는다. 아래는 가짜 출처 이름
    catalog: [
      { source: 'localdata.food.general', display_name: '(가짜) 일반음식점 인허가', attribution: '(가짜) 출처 표기', url: null, license_note: null },
      { source: 'mois.good_price', display_name: '(가짜) 착한가격업소', attribution: '(가짜) 출처 표기', url: null, license_note: null },
      { source: 'fake.tour_stats', display_name: '(가짜) 방문 통계', attribution: '(가짜) 출처 표기', url: null, license_note: null },
      { source: 'fake.search_trend', display_name: '(가짜) 검색 추세', attribution: '(가짜) 출처 표기', url: null, license_note: null },
    ],
    places: [], sources: [], scans: [], texts: [], images: [], barrierFree: [], attributes: [], changes: [], signals: [],
  };
  let sourceId = 0;

  for (let id = 1; id <= n; id++) {
    const [kind, typeId, , cat3] = pickKind();
    const sido = String(int(1, 17)).padStart(2, '0');
    const sigungu = `${sido}${String(int(1, 15)).padStart(3, '0')}`; // 시도 17 × 시군구 15 = 255 지역
    const lat = 33.1 + r() * 5.4, lng = 124.6 + r() * 7.2;           // 대한민국 범위 안
    const name = `${word(int(2, 4))}${kind === '음식점' ? '식당' : kind === '카페' ? '카페' : kind === '숙박' ? '스테이' : '공원'}`;
    const address = `${word(2)}시 ${word(2)}구 ${word(3)}로 ${int(1, 300)}`;
    const tel = `0${int(2, 64)}-${int(100, 999)}-${int(1000, 9999)}`;
    const status = pick(STATUSES);
    const firstSeen = int(-30, 0);
    const checked = day(int(-60, 0));
    const festival = kind === '축제';
    const eventStart = int(-10, 200);
    out.places.push({
      id, kind, name, address, tel, region_sido: sido, region_sigungu: sigungu, lat, lng, status,
      last_checked_on: checked, first_seen_on: day(firstSeen),
      hours_raw: '09:00~18:00 (입장 마감 17:00, 동절기 17:00까지)', hours_checked_on: checked,
      closed_days_raw: '매주 월요일, 1월 1일, 설·추석 당일',
      facilities: { parking: r() < 0.7, restroom: true, ...(r() < 0.3 ? { babyCarriage: true } : {}), ...(r() < 0.2 ? { pet: false } : {}) },
      event_start: festival ? day(eventStart) : null, event_end: festival ? day(eventStart + int(1, 20)) : null,
      playtime_raw: festival ? '10:00~21:00 (개막식 18:00)' : null,
    });

    // 공사형 출처 1건 — overview 는 raw 에 넣지 않는다(place_text 에만)
    const contentId = String(100000 + id);
    out.sources.push({
      id: ++sourceId, place_id: id, source: 'tourapi.kor', source_item_id: contentId,
      first_seen_on: day(firstSeen), last_seen_on: day(0), source_status: null, source_opened_on: null, source_closed_on: null,
      coord_x: lng, coord_y: lat, coord_srs: 'EPSG:4326',
      content_type_id: typeId, cat1: cat3.slice(0, 3), cat2: cat3.slice(0, 5), cat3, modified_at: `${day(int(-400, 0))}T00:00:00Z`,
      raw: {
        addr1: address, addr2: '', areacode: sido, sigungucode: sigungu.slice(2), cat1: cat3.slice(0, 3), cat2: cat3.slice(0, 5), cat3,
        contentid: contentId, contenttypeid: String(typeId), createdtime: '20190312101530', modifiedtime: '20261201093000',
        firstimage: `http://tong.visitkorea.or.kr/cms/resource/${int(10, 99)}/${contentId}_image2_1.jpg`,
        firstimage2: `http://tong.visitkorea.or.kr/cms/resource/${int(10, 99)}/${contentId}_image3_1.jpg`,
        mapx: lng.toFixed(10), mapy: lat.toFixed(10), mlevel: '6', tel,
        title: name, zipcode: String(int(10000, 63999)), lDongRegnCd: sido, lDongSignguCd: sigungu.slice(2),
        lclsSystm1: 'NA', lclsSystm2: 'NA04', lclsSystm3: 'NA040500',
      },
    });
    const tourSourceId = sourceId;

    if (r() < RATIOS.textShare) {
      out.texts.push({ place_source_id: tourSourceId, original: Array.from({ length: 30 }, () => word(int(2, 5))).join(' ') + '.' });
    }
    for (let i = 1; i <= RATIOS.imagesPerSource; i++) {
      out.images.push({ place_source_id: tourSourceId, url: `http://tong.visitkorea.or.kr/cms/resource/${int(10, 99)}/${contentId}_image2_${i}.jpg` });
    }

    // 인허가형 두 번째 출처 — 원본 좌표계 EPSG:5174, 출처가 말한 개업일
    if (r() < RATIOS.secondSourceShare) {
      out.sources.push({
        id: ++sourceId, place_id: id, source: 'localdata.food.general', source_item_id: `3000000-101-2019-${String(id).padStart(5, '0')}`,
        first_seen_on: day(firstSeen), last_seen_on: day(0), source_status: '영업/정상',
        source_opened_on: day(int(-3000, 0)), source_closed_on: null,
        coord_x: 190000 + r() * 20000, coord_y: 440000 + r() * 20000, coord_srs: 'EPSG:5174',
        content_type_id: null, cat1: null, cat2: null, cat3: null, modified_at: null,
        raw: { 관리번호: `3000000-101-2019-${id}`, 영업상태명: '영업/정상', 업태구분명: '한식', 사업장명: name, 소재지전체주소: address },
      });
    }

    if (r() < RATIOS.barrierFreeShare) {
      out.barrierFree.push({
        place_source_id: tourSourceId, checked_on: day(0),
        mobility: { parking: '장애인 주차구역 있음', route: '경사로 있음', wheelchair: '대여 가능' },
        visual: { braileblock: '점자블록 있음' }, hearing: { signguide: '' }, infant: { stroller: '유모차 대여 가능' },
      });
    }

    if (kind === '음식점' && r() < RATIOS.goodPriceShare) {
      out.attributes.push({ place_id: id, attr: 'good_price', value: '지정', source: 'mois.good_price', evidence: '착한가격업소 2027-1분기 파일', checked_on: day(0) });
    }

    const isNew = r() < RATIOS.createdShare;
    out.changes.push({ place_id: id, changed_at: `${day(firstSeen)}T00:00:00Z`, field: isNew ? 'created' : 'baseline', from_value: null, to_value: status, evidence: `tourapi.kor ${contentId}`, source: 'tourapi.kor' });
    if (r() < RATIOS.changeStatusPerPlace) {
      out.changes.push({ place_id: id, changed_at: `${day(int(1, 365))}T00:00:00Z`, field: 'status', from_value: '영업 중', to_value: status, evidence: `점검 run 2027-xx · tourapi.kor ${contentId} 목록에서 사라짐`, source: 'tourapi.kor' });
    }

    if (r() < RATIOS.signalPlaceShare) {
      for (let w = 0; w < RATIOS.signalWeeks; w++) {
        const period = { period_start: day(w * 7), period_end: day(w * 7 + 6) };
        out.signals.push({ place_id: id, signal: 'visitors', value: int(0, 20000), value_kind: 'absolute', unit: '명/주', source: 'fake.tour_stats', ...period });
        if (RATIOS.signalKinds > 1) {
          out.signals.push({ place_id: id, signal: 'search_trend', value: int(0, 100), value_kind: 'relative', unit: '지수(요청 내 최댓값=100)', batch: `trend-${w}-${id % 5}`, source: 'fake.search_trend', source_ref: { keywordGroup: name, timeUnit: 'week' }, ...period });
        }
      }
    }
  }

  // 지역 × 테마 · 전국 테마 신호
  for (let w = 0; w < RATIOS.signalWeeks; w++) {
    const period = { period_start: day(w * 7), period_end: day(w * 7 + 6) };
    for (let s = 1; s <= RATIOS.regionTopicSignals; s++) {
      out.signals.push({ region_sido: String(s).padStart(2, '0'), topic: '칼국수', signal: 'search_trend', value: int(0, 100), value_kind: 'relative', unit: '지수(요청 내 최댓값=100)', batch: `region-topic-${w}`, source: 'fake.search_trend', ...period });
    }
    for (const topic of ['단풍', '캠핑', '벚꽃', '야경', '온천'].slice(0, RATIOS.nationalTopics)) {
      out.signals.push({ topic, signal: 'search_trend', value: int(0, 100), value_kind: 'relative', unit: '지수(요청 내 최댓값=100)', batch: `topic-${w}`, source: 'fake.search_trend', ...period });
    }
  }

  // 지역별 주 1회 훑은 기록
  for (let w = 0; w < RATIOS.signalWeeks; w++) {
    for (const source of ['tourapi.kor', 'localdata.food.general'].slice(0, RATIOS.scanSources)) {
      for (let g = 0; g < RATIOS.scanRegions; g++) {
        const ok = r() > 0.01;
        out.scans.push({
          source, scope: `${String((g % 17) + 1).padStart(2, '0')}${String(Math.floor(g / 17) + 1).padStart(3, '0')}`,
          started_at: `${day(w * 7)}T03:00:00Z`, finished_at: ok ? `${day(w * 7)}T03:00:07Z` : null,
          item_count: ok ? int(10, 400) : null, ok, error: ok ? null : 'HTTP 503',
        });
      }
    }
  }
  return out;
}
