import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { applySchema, createDb } from '../scripts/place-db/db.mjs';
import { INSTANT, LICENSES, MODEL, readFeed, roadKey, SAME_PLACE, SBIZ } from '../scripts/place-db/food-sources.mjs';
import { attachMainDish, syncRegion } from '../scripts/place-db/sync.mjs';
import { pickSample } from '../scripts/place-db/load-food.mjs';

// 모두 지어낸 가게다
const DONGJAK = '11590';
const csv = (cells: string[]) => cells.map((v) => `"${v.replaceAll('"', '""')}"`).join(',');
const road = (n: number | string) => `서울특별시 동작구 가상로 ${n}`;

const SHOP_HEADER = '상가업소번호,상호명,지점명,상권업종대분류코드,상권업종소분류코드,상권업종소분류명,시도코드,시군구코드,행정동명,지번주소,도로명주소,경도,위도';
type Shop = { id: string; name: string; branch?: string; code?: string; gu?: string; at?: string; lat?: string; lng?: string };
const shopLine = ({ id, name, branch = '', code = 'I20101', gu = DONGJAK, at = road(id), lat = '37.5', lng = '126.95' }: Shop) =>
  csv([id, name, branch, code.slice(0, 2), code, '업종', '11', gu, '상도1동', '지번', at, lat && lng, lat]);
const readShops = (rows: Shop[]) => readFeed(SBIZ, [SHOP_HEADER, ...rows.map(shopLine)], DONGJAK);

const LICENSE_HEADER = '관리번호,인허가일자,영업상태코드,영업상태명,폐업일자,지번주소,도로명주소,사업장명,최종수정일자,업태구분명,좌표정보(X),좌표정보(Y)';
type License = { id: string; name: string; type?: string; opened?: string; closed?: string; at?: string };
const licenseLine = ({ id, name, type = '한식', opened = '2020-01-01', closed = '', at = road(id) }: License) =>
  csv([id, opened, closed ? '03' : '01', closed ? '폐업' : '영업/정상', closed, '지번', `${at}, 1층 (상도동)`, name, '2026-12-24 00:00:00', type, '198000', '451000']);
const readLicenses = (rows: License[], spec: typeof INSTANT = LICENSES.general) => readFeed(spec, [LICENSE_HEADER, ...rows.map(licenseLine)], DONGJAK);

const shops = (n: number, from = 1): Shop[] => Array.from({ length: n }, (_, i) => ({ id: `S${from + i}`, name: `가게${from + i}`, at: road(from + i) }));
const licenses = (n: number, from = 1): License[] => Array.from({ length: n }, (_, i) => ({ id: `L${from + i}`, name: `가게${from + i}`, at: road(from + i) }));
const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);

describe('출처 파일 읽기', () => {
  it('상가: 원본의 동작구 음식 건수 = 대상 + 제외(이유별), 카페 · 음식점은 업종코드로 가른다', async () => {
    const r = await readShops([
      { id: 'A', name: '한식집' }, { id: 'B', name: '커피집', code: 'I21201' }, { id: 'C', name: '도넛집', code: 'I21001' },
      { id: 'D', name: '카페 이름의 술집', code: 'I21104' }, { id: 'E', name: '급식', code: 'I20701' }, { id: 'F', name: '떡집', code: 'I21002' },
      { id: 'H', name: '무엇', code: 'I21099' }, { id: 'A', name: '한식집' }, { id: 'G', name: ' ' },
      { id: 'X', name: '옆 구', gu: '11620' }, { id: 'Y', name: '옷가게', code: 'G20901' },
    ]);
    expect(r.items.map((i) => [i.id, i.kind])).toEqual([['A', '음식점'], ['B', '카페'], ['C', '카페']]);
    expect(r.excluded).toEqual({ 주점: 1, 구내식당: 1, '떡/한과': 1, '그 외 기타 간이': 1, '같은 ID 반복': 1, 'ID 또는 이름 없음': 1 });
    expect(r.count).toBe(9);
    expect(r.items.length + sum(r.excluded)).toBe(r.count);
  });

  it.each([
    ['한식', '가게', '음식점'], ['외국음식전문점(인도,태국등)', '가게', '음식점'], ['커피숍', '가게', '카페'], ['제과점영업', '가게', '카페'],
    ['기타', '가게', '음식 미분류'], ['일반조리판매', '가게', '음식 미분류'], ['', '가게', '음식 미분류'], ['처음 보는 업태', '가게', '음식 미분류'],
    ['기타', '어느 디저트', '카페'], ['', '어느커피', '카페'],
  ])('인허가 업태 「%s」 · 이름 「%s」 → %s', async (type, name, kind) => {
    expect((await readLicenses([{ id: 'A', name, type }])).items[0].kind).toBe(kind);
  });

  it('인허가의 편의점 · 출장조리는 뺀다', async () => {
    const r = await readLicenses([{ id: 'A', name: '가', type: '편의점' }, { id: 'B', name: '나', type: '출장조리' }, { id: 'C', name: '다' }]);
    expect(r.excluded).toEqual({ 편의점: 1, 출장조리: 1 });
    expect(r.lastModified).toBe('2026-12-24');
  });

  it('도로명 + 건물번호로 비교한다 — 층 · 동 · 지하가 섞여도', () => {
    expect(roadKey('서울특별시 동작구 상도로55길 1, 2층 201호 (상도동)')).toBe(roadKey('서울특별시 동작구 상도로55길 1'));
    expect(roadKey('서울특별시 동작구 상도로 55-1')).not.toBe(roadKey('서울특별시 동작구 상도로 55'));
    expect(roadKey('서울특별시 동작구 상도로 지하 55')).not.toBe(roadKey('서울특별시 동작구 상도로 55'));
  });

  it.each([
    ['여의대방로22길 121', '여의대방로22길 121'], ['여의대방로22길 129, 1층 (신대방동)', '여의대방로22길 129'], ['여의대방로 22', '여의대방로 22'],
    ['서달로14나길 5-1', '서달로14나길 5-1'], ['동작대로33가길 9', '동작대로33가길 9'], ['국사봉1길 24', '국사봉1길 24'], ['사당로27길12', '사당로27길 12'],
    ['가상로 18-0', '가상로 18'], ['가상로 18-10', '가상로 18-10'], ['상도로55길 지하 3', '상도로55길지하 3'],
    ['상도로55길', '서울특별시 동작구 상도로55길'], // 건물번호가 없으면 「상도로 55」로 읽지 않는다
  ])('도로명을 끝까지 읽는다: %s → %s', (address, key) => {
    expect(roadKey(`서울특별시 동작구 ${address}`)).toBe(key);
  });

  it('따옴표 안의 쉼표 · 따옴표 · 줄바꿈을 한 칸으로 읽고, 칼럼이 바뀌거나 잘린 파일은 읽지 않는다', async () => {
    const lines = shopLine({ id: 'A', name: '김밥, "천국"\n본점' }).split('\n');
    expect((await readFeed(SBIZ, [`\uFEFF${SHOP_HEADER}`, ...lines], DONGJAK)).items[0].name).toBe('김밥, "천국"\n본점');
    await expect(readFeed(SBIZ, [SHOP_HEADER.replace('경도', 'lon')], DONGJAK)).rejects.toThrow(/경도/);
    await expect(readFeed(SBIZ, [SHOP_HEADER, '"A","끊긴'], DONGJAK)).rejects.toThrow(/잘렸/);
    await expect(readFeed(SBIZ, [SHOP_HEADER, '"A","짧은 행"'], DONGJAK)).rejects.toThrow(/칸 수/);
  });
});

describe('장소 DB 와 맞추기', () => {
  let db: PGlite;
  beforeAll(async () => {
    db = createDb();
    await applySchema(db);
  }, 60_000);
  afterAll(() => db.close());
  beforeEach(() => db.exec('TRUNCATE place, place_source, place_change, place_attribute, source_scan RESTART IDENTITY CASCADE'));

  type Input = { model?: string[]; samePlace?: { ids: string[]; reason: string; checkedOn: string }[]; shop: Shop[]; license: License[]; instant?: License[]; shopAsOf?: string; licenseAsOf?: string };
  const readModel = (rows: string[][]) => readFeed(MODEL, ['지정년도,지정번호,지정일자,업소명,허가(신고)번호,주된음식', ...rows.map(csv)], DONGJAK);
  const sync = async ({ model, samePlace, shop, license, instant = [], shopAsOf = '2026-09-30', licenseAsOf = '2026-12-24' }: Input) => syncRegion(db, {
    samePlace,
    model: model && await readModel(model.map((id) => ['2026', '0001', '20261126', '지정집', id, '김밥'])),
    region: DONGJAK, sido: '11',
    feeds: [{ ...await readShops(shop), asOf: shopAsOf }, { ...await readLicenses(license), asOf: licenseAsOf }],
    instant: await readLicenses(instant, INSTANT),
  });
  const all = async <T>(sql: string) => (await db.query<T>(sql)).rows;
  const changes = () => all<{ field: string; from_value: string | null; to_value: string | null; evidence: string }>(
    "SELECT field, from_value, to_value, evidence FROM place_change WHERE field <> 'baseline' ORDER BY id");
  const place = async (name: string) => (await all<{ status: string; checked: string | null; kind: string; lat: number | null; lng: number | null }>(
    `SELECT status, last_checked_on::text AS checked, kind, lat, lng FROM place WHERE name = '${name}'`))[0];
  const snapshot = () => all('SELECT p.*, s.source_item_id, s.source_as_of, s.raw FROM place p JOIN place_source s ON s.place_id = p.id ORDER BY s.id');

  it('첫 적재 상태 — 규칙 1~5', async () => {
    const r = await sync({
      shop: [{ id: 'S1', name: '하나식당', at: road(1) }, { id: 'S4', name: '넷식당', at: road(4) }, { id: 'S5', name: '다섯식당', at: road(5) }, { id: 'S6', name: '여섯식당본점', at: road(6) }],
      license: [{ id: 'L1', name: '하나 식당', at: road(1) }, { id: 'L2', name: '둘식당', opened: '2026-10-15' }, { id: 'L3', name: '셋식당' },
        { id: 'L5', name: '다섯식당', closed: '2025-01-01', at: road(5) }, { id: 'L6', name: '여섯식당', closed: '2025-01-01', at: road(6) }],
    });
    expect(r).toMatchObject({ stopped: null, created: 6, byField: { baseline: 6 } });
    expect(await place('하나식당')).toMatchObject({ status: '영업 중', checked: '2026-09-30', lat: 37.5 });
    expect(await place('둘식당')).toMatchObject({ status: '영업 중', checked: '2026-10-15' });
    expect(await place('셋식당')).toMatchObject({ status: '미확인', checked: null });
    expect(await place('넷식당')).toMatchObject({ status: '미확인', checked: null });
    expect(await place('다섯식당')).toMatchObject({ status: '폐업' });
    expect(await place('여섯식당본점')).toMatchObject({ status: '미확인' });
  });

  it('같은 이름 · 주소에 영업과 폐업 인허가가 다 있으면 영업이다', async () => {
    await sync({ shop: [{ id: 'S1', name: '가게', at: road(1) }], license: [{ id: 'L1', name: '가게', closed: '2020-01-01', at: road(1) }, { id: 'L2', name: '가게', at: road(1) }] });
    expect(await place('가게')).toMatchObject({ status: '영업 중' });
  });

  it('5번 예외 — 같은 주소에 같은 상표가 영업 중이거나 같은 이름이 즉석판매제조가공업이면 폐업으로 단정하지 않는다', async () => {
    await sync({
      shop: [{ id: 'S1', name: '빵나라대학교점', at: road(1) }, { id: 'S2', name: '즉석집', at: road(2) }],
      license: [{ id: 'L1', name: '빵나라대학교점', closed: '2020-01-01', at: road(1) }, { id: 'L9', name: '빵나라병원점', at: road(1) }, { id: 'L2', name: '즉석집', closed: '2020-01-01', at: road(2) }],
      instant: [{ id: 'I1', name: '즉석집', at: road(77) }],
    });
    expect(await place('빵나라대학교점')).toMatchObject({ status: '미확인' });
    expect(await place('즉석집')).toMatchObject({ status: '미확인' });
    expect(await all("SELECT 1 FROM place_source WHERE source_item_id = 'I1'")).toEqual([]);
  });

  it('같은 길의 다른 건물은 이름이 같아도 묶지 않는다', async () => {
    const at = (n: number) => `서울특별시 동작구 가상로22길 ${n}`;
    const r = await sync({ shop: [{ id: 'S1', name: '가게', at: at(121) }], license: [{ id: 'L1', name: '가게', at: at(129) }, { id: 'L2', name: '가게', closed: '2025-01-01', at: at(7) }] });
    expect(r.rules).toEqual({ '3번 미확인': 1, '4번 미확인': 1 });
  });

  it('5번 — 괄호 안이 영문뿐이면 떼고 같은 이름으로 본다. 한글 · 숫자 괄호는 떼지 않고, 묶을 때는 쓰지 않는다', async () => {
    const names: [string, string, string][] = [['홀로', '홀로(Holo)', '폐업'], ['와플집', '와플집(어느점)', '미확인'], ['백년집', '백년집(1930)', '미확인'], ['섞인집', '섞인집(Cafe 본점)', '미확인']];
    await sync({ shop: names.map(([name], i) => ({ id: `S${i}`, name, at: road(i + 1) })), license: names.map(([, name], i) => ({ id: `L${i}`, name, closed: '2025-01-01', at: road(i + 1) })) });
    for (const [name, , status] of names) expect(await place(name), name).toMatchObject({ status });
    // 묶는 단계에서는 떼지 않으므로 둘은 따로 남는다
    await db.exec('TRUNCATE place, place_source, place_change, place_attribute, source_scan RESTART IDENTITY CASCADE');
    await sync({ shop: [{ id: 'S9', name: '딴집', at: road(9) }], license: [{ id: 'L1', name: '홀로(Holo)', at: road(1) }, { id: 'L2', name: '홀로', at: road(1) }] });
    expect(await all("SELECT 1 FROM place WHERE name LIKE '홀로%'")).toHaveLength(2);
  });

  it('원본 건수 = 적재 + 제외. 상가에서 뺀 주점은 인허가에서도 빠지고, 안 묶인 옛 폐업은 적재하지 않는다', async () => {
    const r = await sync({
      shop: [{ id: 'S1', name: '밥집', at: road(1) }, { id: 'S2', name: '술집', code: 'I21103', at: road(2) }],
      license: [{ id: 'L1', name: '밥집', at: road(1) }, { id: 'L2', name: '술집', at: road(2) }, { id: 'L3', name: '옛집', closed: '2001-01-01' },
        { id: 'L4', name: '맥주집', type: '호프/통닭' }, { id: 'L5', name: '편의', type: '편의점' }],
    });
    const { 원본, 적재, 제외 } = r.report['localdata.food.general'];
    expect(제외).toEqual({ 편의점: 1, '상가 업종이 제외 대상(주점)': 1, '상가와 안 묶임 · 업태 호프/통닭': 1, '폐업 · 적재한 곳과 안 묶임': 1 });
    expect(적재 + sum(제외)).toBe(원본);
  });

  it('상가가 「구내식당」이어도 일반 음식점 인허가가 영업 중이면 살린다. 카페 · 술집 업태와 다른 제외 업종은 그대로 뺀다', async () => {
    const canteen = (id: string, name: string, n: number, code = 'I20701') => ({ id, name, code, at: road(n) });
    const input = {
      shop: [canteen('S1', '분식집', 1), canteen('S2', '회사식당', 2), canteen('S3', '소주방', 3), canteen('S4', '떡집', 4, 'I21002'), canteen('S5', '문닫은분식', 5), ...shops(20, 10)],
      license: [{ id: 'L1', name: '분식집', type: '분식', at: road(1) }, { id: 'L2', name: '회사식당', type: '커피숍', at: road(2) }, { id: 'L3', name: '소주방', type: '정종/대포집/소주방', at: road(3) },
        { id: 'L4', name: '떡집', type: '분식', at: road(4) }, { id: 'L5', name: '문닫은분식', type: '분식', closed: '2025-01-01', at: road(5) }, ...licenses(20, 10)],
    };
    const r = await sync(input);
    expect(await place('분식집')).toMatchObject({ status: '영업 중', kind: '음식 미분류', checked: '2026-09-30' });
    for (const name of ['회사식당', '소주방', '떡집', '문닫은분식']) expect(await place(name), name).toBeUndefined();
    expect(r.report['localdata.food.general'].제외).toMatchObject({ '상가 업종이 제외 대상(구내식당)': 2, '상가 업종이 제외 대상(떡/한과)': 1 });
    expect(await sync(input)).toMatchObject({ changes: 0 });
    const closed = { ...input, license: input.license.map((l) => (l.id === 'L1' ? { ...l, closed: '2026-12-30' } : l)), licenseAsOf: '2026-12-31' };
    expect(await sync(closed)).toMatchObject({ statusChanges: { '영업 중→폐업': 1 } });
  });

  describe('구내식당에서 살린 곳은 일반 손님을 받는다는 근거가 붙기 전에는 추천에 안 나간다', () => {
    const canteen: Shop = { id: 'S1', name: '분식집', code: 'I20701', at: road(1) };
    const input = { shop: [canteen, ...shops(20, 10)], license: [{ id: 'L1', name: '분식집', type: '분식', at: road(1) }, ...licenses(20, 10)] };
    const later = { ...input, shopAsOf: '2026-12-31', licenseAsOf: '2027-01-31' };
    const role = async () => (await all<{ status: string; spot_role: string | null }>("SELECT status, spot_role FROM place_candidate WHERE name = '분식집'"))[0];
    const attribute = (attr: string, validTo = 'NULL') => db.exec(`
      INSERT INTO source_catalog (source, display_name, attribution, license_note) VALUES ('emochu.pick', '직접 고른 목록', '이모추 선정', '우리가 만든 목록') ON CONFLICT DO NOTHING;
      INSERT INTO place_attribute (place_id, attr, value, source, evidence, valid_to, checked_on) SELECT id, '${attr}', '예', 'emochu.pick', '제보', ${validTo}, CURRENT_DATE FROM place WHERE name = '분식집'`);
    const held = { status: '영업 중', spot_role: null };
    const shown = { status: '영업 중', spot_role: 'restaurant' };

    it('근거가 없으면 상태는 영업 중이고 역할만 빈다. 다시 점검해도, 상가 목록에서 사라져도 그대로다', async () => {
      expect(await sync({ ...input, model: [] })).toMatchObject({ created: 21 });
      expect(await role()).toEqual(held);
      expect(await sync({ ...input, model: [] })).toMatchObject({ changes: 0 });
      expect(await sync({ ...later, shop: shops(20, 10), model: [] })).toMatchObject({ stopped: null });
      expect(await role()).toMatchObject({ spot_role: null });
    });
    it('모범음식점이면 처음부터 나가고, 나중에 지정되면 그 점검에서 저절로 풀린다', async () => {
      await sync({ ...input, model: ['L1'] });
      expect(await role()).toEqual(shown);
      await db.exec('TRUNCATE place, place_source, place_change, place_attribute, source_scan RESTART IDENTITY CASCADE');
      await sync({ ...input, model: ['L10'] });
      expect(await role()).toEqual(held);
      expect(await sync({ ...input, model: ['L1'] })).toMatchObject({ created: 0, changes: 1, byField: { kind: 1 } });
      expect(await role()).toEqual(shown);
      expect(await sync({ ...input, model: ['L1'] })).toMatchObject({ changes: 0 });
    });
    it.each(['emochu_pick', 'open_to_public'])('%s 가 붙으면 다음 점검에서 풀린다. 끝난 근거와 다른 속성은 치지 않는다', async (attr) => {
      await sync({ ...input, model: [] });
      await attribute(attr, "'2026-01-01'");
      await attribute('good_price');
      expect(await sync({ ...input, model: [] })).toMatchObject({ changes: 0 });
      await attribute(attr);
      expect(await sync({ ...input, model: [] })).toMatchObject({ changes: 1 });
      expect(await role()).toEqual(shown);
    });
    it('다음 분기에 새로 나타난 구내식당은 추천에 안 들어가고, 있던 식당의 상가 업종이 구내식당으로 바뀌어도 빠진다', async () => {
      await sync({ ...input, shop: [{ ...canteen, code: 'I20101' }, ...shops(20, 10)], model: [] });
      expect(await role()).toEqual(shown);
      const license = [...input.license, { id: 'L2', name: '새급식', at: road(2) }];
      await sync({ ...later, license, shop: [...input.shop, { id: 'S2', name: '새급식', code: 'I20701', at: road(2) }], model: [] });
      expect(await role()).toEqual(held);
      expect(await all("SELECT status, spot_role FROM place_candidate WHERE name = '새급식'")).toEqual([held]);
      // 상가가 다시 일반 음식점으로 적으면 풀린다
      expect(await sync({ ...later, license, shop: [{ ...canteen, code: 'I20101' }, ...shops(20, 10)], shopAsOf: '2027-03-31', model: [] })).toMatchObject({ stopped: null });
      expect(await role()).toMatchObject({ spot_role: 'restaurant' });
    });
  });

  describe('번호로 적은 묶기 예외', () => {
    const pair = [{ ids: ['sbiz.store S1', 'localdata.food.general L1'], reason: '표기만 다른 한 가게', checkedOn: '2026-12-28' }];
    const input = { shop: [{ id: 'S1', name: '갑을내', at: road(1) }, ...shops(20, 10)], license: [{ id: 'L1', name: '갑을네', at: road(1) }, ...licenses(20, 10)] };
    const ours = () => all<{ id: number; name: string; status: string; merged: number | null; sources: number }>(
      "SELECT p.id::int, name, status, merged_into::int AS merged, (SELECT count(*) FROM place_source s WHERE s.place_id = p.id)::int AS sources FROM place p WHERE name LIKE '갑을%' ORDER BY id");

    it('갈라져 있던 두 장소를 상가 쪽으로 합치고 이유와 확인일을 남긴다. 다음 점검에서 다시 갈라지지 않는다', async () => {
      await sync(input);
      const [shop, license] = await ours();
      expect([shop, license].map((p) => p.status)).toEqual(['미확인', '미확인']);
      const r = await sync({ ...input, samePlace: pair });
      expect(r).toMatchObject({ created: 0, byField: { merge: 2, status: 1 }, statusChanges: { '미확인→영업 중': 1 } });
      const merged = [{ ...shop, status: '영업 중', sources: 2 }, { ...license, merged: shop.id, sources: 0 }];
      expect(await ours()).toEqual(merged);
      expect((await changes()).filter((c) => c.field === 'merge').every((c) => c.evidence.includes('표기만 다른 한 가게') && c.evidence.includes('2026-12-28'))).toBe(true);
      expect(await all("SELECT name FROM place_candidate WHERE name LIKE '갑을%'")).toEqual([{ name: '갑을내' }]);
      expect(await sync({ ...input, samePlace: pair })).toMatchObject({ created: 0, changes: 0 });
      // 다음 분기 — 상가 번호가 새로 매겨져도 한 장소다
      const next = { ...input, shop: input.shop.map((s) => (s.id === 'S1' ? { ...s, id: 'S1-NEW' } : s)), shopAsOf: '2026-12-31', licenseAsOf: '2027-01-31', samePlace: pair };
      expect(await sync(next)).toMatchObject({ created: 0, byField: { merge: 1 } });
      expect(await ours()).toEqual([{ ...merged[0], sources: 3 }, merged[1]]);
    });
    it('빈 DB 에 처음 넣을 때도 한 장소로 들어간다', async () => {
      await sync({ ...input, samePlace: pair });
      expect(await ours()).toMatchObject([{ name: '갑을내', status: '영업 중', sources: 2 }]);
      expect((await all<{ evidence: string }>("SELECT evidence FROM place_change WHERE evidence LIKE '%예외로 묶음%'"))).toHaveLength(1);
    });
    it('실제 예외는 터방내 한 건이다. 대박김치찌개와 대박집은 묶지 않는다', async () => {
      expect(SAME_PLACE.map((e) => e.ids)).toEqual([['sbiz.store MA010120220800434021', 'localdata.food.rest 3190000-104-1984-01169']]);
      await sync({ shop: [{ id: 'S1', name: '대박김치찌개', at: road(5) }], license: [{ id: 'L1', name: '대박집', at: road(5) }] });
      expect(await all("SELECT 1 FROM place WHERE name LIKE '대박%'")).toHaveLength(2);
    });
  });

  it('업태로 못 가른 곳은 적재하되 식사 후보로 나오지 않는다. 상가 업종이 있으면 그쪽을 따른다', async () => {
    await sync({ shop: [{ id: 'S2', name: '밥집', at: road(2) }], license: [{ id: 'L1', name: '모르는집', type: '기타' }, { id: 'L2', name: '밥집', type: '기타', at: road(2) }] });
    expect(await place('모르는집')).toMatchObject({ kind: '음식 미분류' });
    expect(await place('밥집')).toMatchObject({ kind: '음식점' });
    expect(await all("SELECT name, spot_role FROM place_candidate ORDER BY name")).toEqual([{ name: '모르는집', spot_role: null }, { name: '밥집', spot_role: 'restaurant' }]);
  });

  // 지어낸 인허가 좌표(198000, 451000)는 위도 37.5613, 상가 좌표는 따로 적지 않으면 37.5 다
  it('좌표는 상가가 먼저고, 상가 좌표가 없을 때만 인허가 좌표를 바꿔 채운다', async () => {
    const input = {
      shop: [...shops(10), { id: 'S98', name: '좌표없는상가', at: road(98), lat: '' }],
      license: [...licenses(10), { id: 'L98', name: '좌표없는상가', at: road(98) }, { id: 'L99', name: '새집', at: road(99) }],
    };
    await sync(input);
    expect(await place('가게1')).toMatchObject({ lat: 37.5 });
    expect((await place('좌표없는상가')).lat).toBeCloseTo(37.5613, 3);
    expect((await place('새집')).lat).toBeCloseTo(37.5613, 3);
    expect(await all("SELECT coord_x, coord_srs FROM place_source WHERE source_item_id = 'L99'")).toEqual([{ coord_x: 198000, coord_srs: 'EPSG:5174' }]);
    expect(await sync(input)).toMatchObject({ changes: 0 });
  });

  it('인허가 좌표를 쓰던 곳에 상가가 붙으면 30m 안이어도 상가 좌표로 바뀐다. 상가가 사라져도 그 좌표를 지킨다', async () => {
    const license = [...licenses(10), { id: 'L99', name: '새집', at: road(99) }];
    await sync({ shop: shops(10), license });
    const { lat, lng } = await place('새집');
    const near = String(lat! + 0.0001); // 약 11m
    const withShop = { shop: [...shops(10), { id: 'S99', name: '새집', at: road(99), lat: near, lng: String(lng) }], license, shopAsOf: '2026-12-31', licenseAsOf: '2027-02-01' };
    expect(await sync(withShop)).toMatchObject({ byField: { coord: 1 } });
    expect((await place('새집')).lat).toBe(Number(near));
    expect(await sync({ shop: shops(10), license, shopAsOf: '2027-03-31', licenseAsOf: '2027-04-01' })).not.toMatchObject({ byField: { coord: 1 } });
    expect((await place('새집')).lat).toBe(Number(near));
  });

  it('좌표가 비어 있던 기존 장소는 재점검 때 채워진다', async () => {
    const input = { shop: shops(10), license: [...licenses(10), { id: 'L99', name: '새집', at: road(99) }] };
    await sync(input);
    await db.exec("UPDATE place SET lat = NULL, lng = NULL WHERE name = '새집'");
    expect(await sync(input)).toMatchObject({ changes: 1, byField: { coord: 1 } });
    expect((await changes())[0]).toMatchObject({ field: 'coord', from_value: null });
  });

  it('같은 파일을 다시 넣으면 변화 0건이고, 훑은 기록에는 자료 기준일이 따로 남는다', async () => {
    const input = { shop: [...shops(10), { id: 'S50', name: '상가만', at: road(50) }], license: [...licenses(12), { id: 'L51', name: '상가만', closed: '2026-01-01', at: road(50) }] };
    await sync(input);
    const before = await snapshot();
    expect(await sync(input)).toMatchObject({ stopped: null, created: 0, changes: 0 });
    expect(await snapshot()).toEqual(before);
    expect(await all("SELECT ok, item_count, source_as_of::text AS as_of, started_at::date = CURRENT_DATE AS today FROM source_scan WHERE source = 'sbiz.store'"))
      .toEqual(Array(2).fill({ ok: true, item_count: 11, as_of: '2026-09-30', today: true }));
  });

  it('신규 — 새 인허가는 created, 첫 적재는 baseline', async () => {
    await sync({ shop: shops(20), license: licenses(20) });
    const r = await sync({ shop: shops(20), license: [...licenses(20), { id: 'L21', name: '새집', opened: '2026-12-28' }], licenseAsOf: '2026-12-31' });
    expect(r).toMatchObject({ created: 1, changes: 1, byField: { created: 1 } });
    expect(await place('새집')).toMatchObject({ status: '영업 중', checked: '2026-12-28' });
  });

  it('사라짐 — 상가에서만 사라지면 폐업이 아니라 미확인이고 확인일은 그대로다. 다시 나타나면 되살린다', async () => {
    const license = licenses(20);
    await sync({ shop: shops(20), license });
    const gone = await sync({ shop: shops(19), license, shopAsOf: '2026-12-31' });
    expect(gone).toMatchObject({ byField: { source_status: 1, status: 1 }, statusChanges: { '영업 중→미확인': 1 } });
    expect(await place('가게20')).toMatchObject({ status: '미확인', checked: '2026-09-30' });
    expect(await all("SELECT 1 FROM place WHERE status = '폐업'")).toEqual([]);
    expect((await changes())[0]).toMatchObject({ from_value: '목록에 있음', to_value: '목록에 없음' });
    expect(await sync({ shop: shops(19), license, shopAsOf: '2027-03-31' })).toMatchObject({ changes: 0 });
    expect(await sync({ shop: shops(20), license, shopAsOf: '2027-06-30', licenseAsOf: '2027-08-01' })).toMatchObject({ statusChanges: { '미확인→영업 중': 1 } });
  });

  it('폐업 — 인허가가 폐업으로 바뀌면 상가에 남아 있어도 폐업이다', async () => {
    await sync({ shop: shops(20), license: licenses(20) });
    const license = licenses(20).map((l) => (l.id === 'L3' ? { ...l, closed: '2026-12-26' } : l));
    expect(await sync({ shop: shops(20), license, licenseAsOf: '2026-12-31' })).toMatchObject({ byField: { source_status: 1, status: 1 }, statusChanges: { '영업 중→폐업': 1 } });
    expect(await place('가게3')).toMatchObject({ status: '폐업', checked: '2026-12-31' });
  });

  it('값 바뀜을 남긴다. 띄어쓰기 · 30m 안의 좌표 흔들림은 바뀜이 아니고, ID 만 바뀐 같은 가게는 새 장소가 아니다', async () => {
    await sync({ shop: shops(20), license: licenses(20) });
    const next = shops(20).map((s) => ({
      S1: { ...s, name: '가 게1', lat: '37.5001' }, S2: { ...s, name: '새 이름', code: 'I21201', lat: '37.51' }, S3: { ...s, id: 'NEW3' },
    } as Record<string, Shop>)[s.id] ?? s);
    const r = await sync({ shop: next, license: licenses(20), shopAsOf: '2026-12-31', licenseAsOf: '2026-12-24' });
    expect(r).toMatchObject({ created: 0, byField: { name: 1, kind: 1, coord: 1, merge: 1 }, changes: 4 });
    expect(await place('가게3')).toMatchObject({ status: '영업 중' });
  });

  const closed = (n: number) => licenses(600).map((l, i) => (i < n ? { ...l, closed: '2026-12-27' } : l));
  it.each<[string, Partial<Input>, string, RegExp]>([
    ['상가 급감', { shop: shops(13) }, 'sbiz.store', /사라짐 · 폐업 7\/20/],
    ['상가 ID 통째 재발급', { shop: shops(20).map((s) => ({ ...s, id: `R${s.id}` })) }, 'sbiz.store', /20\/20.*새로 나타남 20\/20/],
    ['상가 폭증', { shop: shops(27) }, 'sbiz.store', /새로 나타남 7\/20/],
    ['빈 목록', { shop: [] }, 'sbiz.store', /비었다/],
    ['더 이른 파일', { shopAsOf: '2026-06-30' }, 'sbiz.store', /이르다/],
    ['인허가 전체 행 감소', { license: licenses(599) }, 'localdata.food.general', /600 → 599/],
    ['인허가 한 주 폐업 51건', { license: closed(51) }, 'localdata.food.general', /폐업 · 사라짐 51건/],
  ])('멈춤: %s — 장소는 그대로, 훑은 기록에 이유만 남고 정상 파일이 오면 이어진다', async (_name, broken, source, reason) => {
    const base = { shop: shops(20), license: licenses(600) };
    await sync(base);
    const before = await snapshot();
    const later = { shopAsOf: '2026-12-31', licenseAsOf: '2026-12-31' };
    const r = await sync({ ...base, ...later, ...broken });
    expect(r.stopped?.[source]).toMatch(reason);
    expect(await snapshot()).toEqual(before);
    expect(await changes()).toEqual([]);
    expect(await all(`SELECT ok, error FROM source_scan WHERE source = '${source}' ORDER BY id DESC LIMIT 1`)).toEqual([{ ok: false, error: expect.stringMatching(reason) }]);
    expect(await all('SELECT DISTINCT ok FROM source_scan WHERE id > 2')).toEqual([{ ok: false }]); // 함께 넣은 출처도 반영하지 않았다
    expect(await sync({ ...base, ...later })).toMatchObject({ stopped: null, changes: 0 });
  });

  it('폐업 51건도 두 주에 걸친 것이면 멈추지 않는다', async () => {
    await sync({ shop: shops(20), license: licenses(600) });
    expect(await sync({ shop: shops(20), license: closed(51), licenseAsOf: '2027-01-07' })).toMatchObject({ stopped: null, statusChanges: { '영업 중→폐업': 20, '미확인→폐업': 31 } });
  });

  it('중간에 실패하면 반쯤 넣은 것을 되돌린다', async () => {
    await sync({ shop: shops(10), license: licenses(10) });
    const before = await snapshot();
    await expect(sync({ shop: [...shops(10), { id: 'BAD', name: '좌표 이상', lat: '999' }], license: licenses(10), shopAsOf: '2026-12-31' })).rejects.toThrow(/place_lat_range/);
    expect(await snapshot()).toEqual(before);
  });

  it('모범음식점 주된음식을 관리번호로 붙인다. 다시 넣어도 늘지 않고, 목록에서 빠지면 끝난 날을 적는다', async () => {
    await sync({ shop: [], license: licenses(2) }).then((r) => expect(r.stopped).toBeTruthy()); // 상가가 비면 멈춘다
    await sync({ shop: shops(2), license: licenses(2) });
    const rows = [['2025', '0007', '20251128', '가게1', 'L1', '국밥'], ['2025', '0008', '20251128', '없는집', 'L77', '회'], ['2025', '0009', '20251128', '가게2', 'L2', '']];
    expect(await attachMainDish(db, await readModel(rows))).toMatchObject({ 원본: 3, 붙임: 1, 제외: { '주된음식 없음': 1, '적재하지 않은 곳': 1 }, 새로: 1 });
    expect(await attachMainDish(db, await readModel(rows))).toMatchObject({ 새로: 0, 끝남: 0 });
    expect(await attachMainDish(db, await readModel(rows.slice(1)))).toMatchObject({ 끝남: 1 });
    expect(await all('SELECT attr, value, valid_from::text AS f, valid_to IS NOT NULL AS ended FROM place_attribute')).toEqual([{ attr: 'main_dish', value: '국밥', f: '2025-11-28', ended: true }]);
  });
});

it('표본은 다섯 경우를 똑같이 돌고 동을 고르게 섞으며, 다시 뽑아도 같다', () => {
  const rows = Array.from({ length: 200 }, (_, i) => ({ item_id: `S${i}`, case: `${(i % 5) + 1}번`, dong: `동${i % 7}`, category: `업종${i % 11}` }));
  const picked = pickSample(rows, 20);
  expect(new Set(picked.map((r) => r.item_id)).size).toBe(20);
  for (const c of ['1번', '2번', '3번', '4번', '5번']) expect(picked.filter((r) => r.case === c)).toHaveLength(4);
  expect(new Set(picked.map((r) => r.dong)).size).toBe(7);
  expect(pickSample([...rows].reverse(), 20)).toEqual(picked);
});
