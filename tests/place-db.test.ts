import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { generateFakeData, RATIOS } from '../scripts/place-db/fake-data.mjs';
import { applySchema, createDb } from '../scripts/place-db/db.mjs';
import { loadData, explainPick, explainRadius, PICK_QUERY, RADIUS_QUERY } from '../scripts/place-db/load-fake.mjs';

describe('place-db 가짜 데이터 생성기', () => {
  it('시드가 같으면 같은 데이터를 만든다', () => {
    expect(generateFakeData(50, 7)).toEqual(generateFakeData(50, 7));
  });

  it('변화 기록 · 인기 신호가 규모추정 가정 비율을 따른다', () => {
    const n = 2000;
    const d = generateFakeData(n, 3);
    expect(d.places).toHaveLength(n);
    expect(d.changes.length / n).toBeCloseTo(1 + RATIOS.changeStatusPerPlace, 1);
    const placeSignals = d.signals.filter((s) => s.place_id).length;
    const signalPerPlace = RATIOS.signalPlaceShare * RATIOS.signalWeeks * RATIOS.signalKinds;
    expect(placeSignals / n / signalPerPlace).toBeGreaterThan(0.85);
    expect(placeSignals / n / signalPerPlace).toBeLessThan(1.15);
    for (const p of d.places) {
      expect(p.lat).toBeGreaterThan(33);
      expect(p.lat).toBeLessThan(38.6);
    }
  });
});

describe('place-db 스키마 v3 (PGlite + PostGIS)', () => {
  let db: PGlite;
  const data = generateFakeData(300, 11);
  const one = async <T,>(sql: string) => (await db.query<T>(sql)).rows[0];

  beforeAll(async () => {
    db = createDb();
    await applySchema(db);
    await loadData(db, data);
  }, 30_000);
  afterAll(() => db.close());

  it('가짜 데이터가 제약을 통과해 전부 들어가고 대표 출처가 정해진다', async () => {
    expect((await one<{ n: number }>('SELECT count(*)::int AS n FROM place_signal')).n).toBe(data.signals.length);
    expect((await one<{ n: number }>('SELECT count(*)::int AS n FROM place WHERE primary_source_id IS NULL')).n).toBe(0);
  });

  it('변화 기록은 고치거나 지울 수 없다', async () => {
    await expect(db.query("UPDATE place_change SET evidence = 'x'")).rejects.toThrow(/추가만/);
    await expect(db.query('DELETE FROM place_change')).rejects.toThrow(/추가만/);
  });

  // 지시서 A1~A12 · C2 의 CHECK 하나에 하나씩
  it.each([
    ['PRD 밖 상태 값', "UPDATE place SET status = '영업중' WHERE id = 1", /place_status_check/],
    ['상태 기본값 없음(A3)', "INSERT INTO place (kind, name) VALUES ('관광지', 'x')", /not-null/],
    ['영업 중인데 확인일 없음(A12)', "INSERT INTO place (kind, name, status) VALUES ('관광지', 'x', '영업 중')", /place_open_needs_checked_on/],
    ['자기 자신으로 묶기(A7)', 'UPDATE place SET merged_into = id WHERE id = 1', /place_not_self_merged/],
    ['동행 편의시설 모르는 키(A10)', `UPDATE place SET facilities = '{"wifi": true}' WHERE id = 1`, /place_facilities_check/],
    ['축제 아닌 곳의 개최기간(A10)', "UPDATE place SET event_start = DATE '2027-05-01' WHERE kind = '관광지' AND id IN (SELECT id FROM place WHERE kind = '관광지' LIMIT 1)", /place_event_only_festival/],
    ['끝이 시작보다 빠른 개최기간(A10)', "INSERT INTO place (kind, name, status, event_start, event_end) VALUES ('축제', 'x', '후보', DATE '2027-05-02', DATE '2027-05-01')", /place_event_order/],
    ['여행코스 25 적재(A9)', `INSERT INTO place_source (place_id, source, source_item_id, content_type_id, raw) VALUES (1, 'tourapi.kor', 'c25', 25, '{}')`, /place_source_content_type_known/],
    ['목록에 없는 출처(design)', `INSERT INTO place_source (place_id, source, source_item_id, raw) VALUES (1, 'unknown.src', 'u1', '{}')`, /source_fkey/],
    ['raw 에 overview 중복(B 4-a)', `INSERT INTO place_source (place_id, source, source_item_id, content_type_id, raw) VALUES (1, 'tourapi.kor', 'ov1', 12, '{"overview":"x"}')`, /place_source_no_overview_in_raw/],
    ['유형 모르는 이미지를 1유형으로(A8)', 'UPDATE place_image SET kogl_type = 1 WHERE id = 1', /place_image_unknown_is_type3/],
    ['정의 밖 변화 종류(A1)', "INSERT INTO place_change (place_id, field, evidence) VALUES (1, 'opened', 'x')", /place_change_field_check/],
    ['성공했다면서 건수 없음(A4)', "INSERT INTO source_scan (source, scope, started_at, ok) VALUES ('tourapi.kor', 'all', now(), true)", /source_scan_ok_complete/],
    ['장소 신호에 테마(C2)', `INSERT INTO place_signal (place_id, topic, signal, value, value_kind, unit, period_start, period_end, source) VALUES (1, '단풍', 'visitors', 1, 'absolute', '명', DATE '2027-01-01', DATE '2027-01-07', 'fake.search_trend')`, /place_signal_subject/],
    ['시군구와 시도를 한 행에(A5)', `INSERT INTO place_signal (region_sigungu, region_sido, signal, value, value_kind, unit, period_start, period_end, source) VALUES ('01001', '01', 'visitors', 1, 'absolute', '명', DATE '2027-01-01', DATE '2027-01-07', 'fake.search_trend')`, /place_signal_subject/],
    ['대상이 하나도 없는 신호(C2)', `INSERT INTO place_signal (signal, value, value_kind, unit, period_start, period_end, source) VALUES ('visitors', 1, 'absolute', '명', DATE '2027-01-01', DATE '2027-01-07', 'fake.search_trend')`, /place_signal_subject/],
    ['좌표 한쪽만(v3)', "UPDATE place SET lng = NULL WHERE id = 1", /place_coord_pair/],
    ['좌표계 표기 형식(v3)', "UPDATE place_source SET coord_srs = '5174' WHERE id = 1", /place_source_coord_srs_format/],
    ['공사 출처인데 타입 없음(v2 잔여)', `INSERT INTO place_source (place_id, source, source_item_id, raw) VALUES (1, 'tourapi.kor', 'nt1', '{}')`, /place_source_tourapi_needs_type/],
    ['신호 출처가 목록에 없음(v3)', `INSERT INTO place_signal (topic, signal, value, value_kind, unit, period_start, period_end, source) VALUES ('단풍', 'visitors', 1, 'absolute', '명', DATE '2027-01-01', DATE '2027-01-07', 'unknown.src')`, /place_signal_source_fkey/],
    ['속성 출처가 목록에 없음(v3)', "INSERT INTO place_attribute (place_id, attr, source, evidence, checked_on) VALUES (1, 'good_price', 'unknown.src', 'x', CURRENT_DATE)", /place_attribute_source_fkey/],
    ['변화 출처가 목록에 없음(v3)', "INSERT INTO place_change (place_id, field, evidence, source) VALUES (1, 'status', 'x', 'unknown.src')", /place_change_source_fkey/],
    ['훑은 기록의 출처가 목록에 없음(v2 잔여)', "INSERT INTO source_scan (source, scope, started_at, ok) VALUES ('unknown.src', 'all', now(), false)", /source_scan_source_fkey/],
    ['신호 기간 순서(v2 잔여)', `INSERT INTO place_signal (topic, signal, value, value_kind, unit, period_start, period_end, source) VALUES ('단풍', 'visitors', 1, 'absolute', '명', DATE '2027-01-07', DATE '2027-01-01', 'fake.search_trend')`, /place_signal_period_order/],
    ['묶음 없는 상대값(A5)', `INSERT INTO place_signal (topic, signal, value, value_kind, unit, period_start, period_end, source) VALUES ('단풍', 'search_trend', 1, 'relative', '지수', DATE '2027-01-01', DATE '2027-01-07', 'fake.search_trend')`, /place_signal_relative_needs_batch/],
  ])('거부: %s', async (_label, sql, reason) => {
    await expect(db.query(sql)).rejects.toThrow(reason);
  });

  it('지역 × 테마 · 전국 테마 신호는 들어가고 단위(scope)가 붙는다(C2 · design)', async () => {
    await db.query(`INSERT INTO place_signal (region_sido, topic, signal, value, value_kind, unit, batch, period_start, period_end, source)
                    VALUES ('01', '칼국수', 'search_trend', 50, 'relative', '지수', 'b1', DATE '2027-01-01', DATE '2027-01-07', 'fake.search_trend')`);
    const scopes = await db.query<{ scope: string }>('SELECT DISTINCT scope FROM place_signal ORDER BY scope');
    expect(scopes.rows.map((r) => r.scope)).toEqual(['national', 'place', 'sido']);
  });

  it('엔진용 뷰가 kind 에서 SpotRole 을 유도하고 좌표 없는 곳 · 묶인 곳을 뺀다(A2 · A12)', async () => {
    const roles = await db.query<{ kind: string; spot_role: string | null }>('SELECT DISTINCT kind, spot_role FROM place_candidate');
    const map = Object.fromEntries(roles.rows.map((r) => [r.kind, r.spot_role]));
    expect(map['음식점']).toBe('restaurant');
    expect(map['카페']).toBe('cafe');
    expect(map['문화시설']).toBe('culture');
    expect(map['축제'] ?? null).toBeNull();
    await db.query('UPDATE place SET lat = NULL, lng = NULL WHERE id = 2');
    await db.query('UPDATE place SET merged_into = 4 WHERE id = 3');
    const ids = (await db.query<{ id: number }>('SELECT id FROM place_candidate WHERE id IN (2, 3, 4)')).rows.map((r) => r.id);
    expect(ids).toEqual([4]);
  });

  it('후보 고르기는 영업 중만 돌려주고 place_pick_idx 를 쓸 수 있다', async () => {
    const region = data.places[0].region_sigungu;
    const { rows } = await db.query<{ id: number }>(PICK_QUERY, [region, data.places[0].kind]);
    const ids = new Set(rows.map((r) => r.id));
    for (const p of data.places) {
      if (ids.has(p.id)) expect(p.status).toBe('영업 중');
    }
    await db.exec('SET enable_seqscan = off'); // 300행은 작아서 플래너가 순차 스캔을 고를 수 있다 — 인덱스가 맞는지만 본다
    expect(await explainPick(db, region)).toContain('place_pick_idx');
    await db.exec('RESET enable_seqscan');
  });

  it('반경 조회는 직접 계산한 거리와 같은 장소를 돌려주고 place_geog_idx 를 쓸 수 있다(C1)', async () => {
    const { lat, lng } = data.places[0];
    const meters = 80_000;
    const { rows } = await db.query<{ id: number }>(RADIUS_QUERY, [lat, lng, meters, '음식점']);
    const got = new Set(rows.map((r) => r.id));
    const { rows: truth } = await db.query<{ id: number }>(
      `SELECT id FROM place_candidate WHERE kind = '음식점' AND status = '영업 중'
         AND ST_Distance(geog, ST_MakePoint($2, $1)::geography) <= $3`, [lat, lng, meters]);
    expect(got).toEqual(new Set(truth.map((r) => r.id)));
    expect(got.size).toBeGreaterThan(0);
    await db.exec('SET enable_seqscan = off');
    expect(await explainRadius(db, lat, lng, meters)).toContain('place_geog_idx');
    await db.exec('RESET enable_seqscan');
  });

  it('EPSG:5174 원본을 WGS84 로 바꾼다 — 정확도는 실데이터 대조 전까지 미확인(C1)', async () => {
    const { rows: [p] } = await db.query<{ x: number; y: number }>(
      "SELECT ST_X(w) AS x, ST_Y(w) AS y FROM source_point_wgs84(198000, 451000, 'EPSG:5174') w");
    // 서울 도심 근처로 떨어지는지만 본다(수백 m 단위 정확도는 이 테스트가 보장하지 않는다)
    expect(p.x).toBeGreaterThan(126.9);
    expect(p.x).toBeLessThan(127.1);
    expect(p.y).toBeGreaterThan(37.5);
    expect(p.y).toBeLessThan(37.6);
  });
});
