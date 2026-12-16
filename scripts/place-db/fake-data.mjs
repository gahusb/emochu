// 장소 DB 시험 적재용 가짜 데이터 — 외부 호출 없음, 시드가 같으면 결과가 같다.
// 비율은 규모추정 리포트의 가정을 따른다(departments/engineering/reports/2026-12-16-place-db-규모추정.md):
//   변화 기록 = 장소당 1.2(첫 등록 1 + 상태 변화 0.2) · 인기 신호 = 장소 20% × 주 1회 × 2종 × 52주
// 규모추정에 없던 것(출처 원본 · 소개문 · 이미지 · 무장애)은 아래 RATIOS 가정으로 따로 잰다.

export const RATIOS = {
  changeStatusPerPlace: 0.2,
  signalPlaceShare: 0.2,
  signalKinds: 2,
  signalWeeks: 52,
  secondSourceShare: 0.3,   // 장소의 30% 가 두 번째 출처(인허가형)를 가진다
  textShare: 0.6,           // 공사 출처의 60% 가 소개문을 가진다
  imagesPerSource: 2,       // 공사 출처당 이미지 평균 2장
  barrierFreeShare: 0.1,    // 장소의 10% 에 무장애 정보
};

const KINDS = [
  // [종류, contenttypeid, 역할, 비중]
  ['관광지', 12, 'spot', 0.3], ['문화시설', 14, 'spot', 0.1], ['축제', 15, 'festival', 0.05],
  ['레포츠', 28, 'spot', 0.05], ['숙박', 32, 'stay', 0.1], ['음식점', 39, 'food', 0.4],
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
    for (const k of KINDS) { if ((x -= k[3]) < 0) return k; }
    return KINDS[KINDS.length - 1];
  };

  const places = [], sources = [], texts = [], images = [], barrierFree = [], changes = [], signals = [];
  let sourceId = 0;

  for (let id = 1; id <= n; id++) {
    const [kind, typeId, role] = pickKind();
    const sido = String(int(1, 17)).padStart(2, '0');
    const sigungu = `${sido}${String(int(1, 15)).padStart(3, '0')}`; // 시도 17 × 시군구 15 = 255 지역
    const lat = 33.1 + r() * 5.4, lng = 124.6 + r() * 7.2;           // 대한민국 범위 안
    const name = `${word(int(2, 4))}${kind === '음식점' ? '식당' : kind === '숙박' ? '스테이' : '공원'}`;
    const address = `${word(2)}시 ${word(2)}구 ${word(3)}로 ${int(1, 300)}`;
    const status = pick(STATUSES);
    const firstSeen = int(-30, 0);
    places.push({
      id, kind, role, name, address, region_sido: sido, region_sigungu: sigungu, lat, lng, status,
      last_checked_on: day(int(-60, 0)), first_seen_on: day(firstSeen),
      hours_raw: '09:00~18:00 (입장 마감 17:00, 동절기 17:00까지)', closed_days_raw: '매주 월요일, 1월 1일, 설·추석 당일',
    });

    // 공사형 출처 1건
    const contentId = String(100000 + id);
    sources.push({
      id: ++sourceId, place_id: id, source: 'tourapi.kor', source_item_id: contentId,
      first_seen_on: day(firstSeen), last_seen_on: day(0), source_status: null,
      coord_x: lng, coord_y: lat, coord_srs: 'EPSG:4326',
      content_type_id: typeId, cat1: 'A01', cat2: 'A0101', cat3: 'A01010100', modified_at: `${day(int(-400, 0))}T00:00:00Z`,
      raw: {
        addr1: address, addr2: '', areacode: sido, sigungucode: sigungu.slice(2), cat1: 'A01', cat2: 'A0101', cat3: 'A01010100',
        contentid: contentId, contenttypeid: String(typeId), createdtime: '20190312101530', modifiedtime: '20261201093000',
        firstimage: `http://tong.visitkorea.or.kr/cms/resource/${int(10, 99)}/${contentId}_image2_1.jpg`,
        firstimage2: `http://tong.visitkorea.or.kr/cms/resource/${int(10, 99)}/${contentId}_image3_1.jpg`,
        cpyrhtDivCd: 'Type3', mapx: lng.toFixed(10), mapy: lat.toFixed(10), mlevel: '6', tel: `0${int(2, 64)}-${int(100, 999)}-${int(1000, 9999)}`,
        title: name, zipcode: String(int(10000, 63999)), lDongRegnCd: sido, lDongSignguCd: sigungu.slice(2),
        lclsSystm1: 'NA', lclsSystm2: 'NA04', lclsSystm3: 'NA040500',
      },
    });
    const tourSourceId = sourceId;

    if (r() < RATIOS.textShare) {
      texts.push({ place_source_id: tourSourceId, original: Array.from({ length: 30 }, () => word(int(2, 5))).join(' ') + '.' });
    }
    for (let i = 1; i <= RATIOS.imagesPerSource; i++) {
      images.push({ place_source_id: tourSourceId, url: `http://tong.visitkorea.or.kr/cms/resource/${int(10, 99)}/${contentId}_image2_${i}.jpg` });
    }

    // 인허가형 두 번째 출처 — 원본 좌표계 EPSG:5174
    if (r() < RATIOS.secondSourceShare) {
      sources.push({
        id: ++sourceId, place_id: id, source: 'localdata.food', source_item_id: `3000000-101-2019-${String(id).padStart(5, '0')}`,
        first_seen_on: day(firstSeen), last_seen_on: day(0), source_status: '영업/정상',
        coord_x: 190000 + r() * 20000, coord_y: 440000 + r() * 20000, coord_srs: 'EPSG:5174',
        content_type_id: null, cat1: null, cat2: null, cat3: null, modified_at: null,
        raw: { 관리번호: `3000000-101-2019-${id}`, 영업상태명: '영업/정상', 업태구분명: '한식', 사업장명: name, 소재지전체주소: address },
      });
    }

    if (r() < RATIOS.barrierFreeShare) {
      barrierFree.push({
        place_id: id, place_source_id: tourSourceId, checked_on: day(0),
        physical: { parking: '장애인 주차구역 있음', route: '경사로 있음', wheelchair: '대여 가능' },
        visual: { braileblock: '점자블록 있음' }, hearing: { signguide: '' }, infant: { stroller: '유모차 대여 가능' },
      });
    }

    changes.push({ place_id: id, changed_at: `${day(firstSeen)}T00:00:00Z`, field: 'created', from_value: null, to_value: '후보', evidence: `tourapi.kor ${contentId}`, source: 'tourapi.kor' });
    if (r() < RATIOS.changeStatusPerPlace) {
      changes.push({ place_id: id, changed_at: `${day(int(1, 365))}T00:00:00Z`, field: 'status', from_value: '영업 중', to_value: status, evidence: `점검 run 2027-xx · tourapi.kor ${contentId} 목록에서 사라짐`, source: 'tourapi.kor' });
    }

    if (r() < RATIOS.signalPlaceShare) {
      for (let w = 0; w < RATIOS.signalWeeks; w++) {
        for (const signal of ['입장객수', '검색추세'].slice(0, RATIOS.signalKinds)) {
          signals.push({ place_id: id, region_sigungu: null, signal, value: Math.round(r() * 10000), period_start: day(w * 7), period_end: day(w * 7 + 6), source: 'fake' });
        }
      }
    }
  }
  return { places, sources, texts, images, barrierFree, changes, signals };
}
