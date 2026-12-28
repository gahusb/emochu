import { readFile } from 'node:fs/promises';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { applySchema, createDb } from '../scripts/place-db/db.mjs';
import { assertProject, publish, readLedger } from '../scripts/place-db/export-service.mjs';

// 별도 메모리 Postgres(PGlite). 운영 DB · .env 를 읽지 않는다. 가게는 모두 지어낸 것이다.
const sql = (path: string) => readFile(new URL(`../supabase/${path}`, import.meta.url), 'utf8');
type Row = Record<string, unknown> & { id: number };
const row = (id: number, over: Partial<Row> = {}): Row => ({
  id, name: `가게${id}`, address: `서울특별시 동작구 가상로 ${id}`, lat: 37.5, lng: 126.95, region_sigungu: '11590', kind: '음식점', spot_role: 'restaurant',
  status: '영업 중', last_checked_on: '2026-09-30', category: '백반/한정식', source_name: '상가정보', source_attribution: '출처: 상가정보', source_as_of: '2026-09-30',
  tour_content_id: null, licensed_on: '2020-01-01', attributes: { main_dish: { value: '국밥', source: '모범음식점' } }, ...over,
});
const rows = (n: number) => Array.from({ length: n }, (_, i) => row(i + 1));

describe('018 wk_food_places', () => {
  let db: PGlite;
  beforeEach(async () => {
    db = new PGlite();
    // Supabase 처럼 새 표 · 함수에 익명 권한이 저절로 붙는 상태에서 시작한다
    await db.exec(`CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
      GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
      CREATE TABLE public.wk_courses (id int PRIMARY KEY); INSERT INTO public.wk_courses VALUES (1);`);
    await db.exec(await sql('migrations/018_food_places.sql'));
  });
  afterEach(() => db.close());

  const as = async <T>(role: string, query: string, params: unknown[] = []) => {
    await db.exec(`BEGIN; SET LOCAL ROLE ${role}`);
    try {
      const { rows: out } = await db.query<T>(query, params);
      await db.exec('COMMIT');
      return out;
    } catch (error) {
      await db.exec('ROLLBACK');
      throw error;
    }
  };
  const rpc = async (_fn: string, args: { p_rows: unknown; p_apply: boolean }) => {
    try {
      const [r] = await as<{ r: unknown }>('service_role', 'SELECT public.wk_replace_food_places($1::jsonb, $2) AS r', [JSON.stringify(args.p_rows), args.p_apply]);
      return { data: r.r, error: null };
    } catch (error) {
      return { data: null, error: error as Error };
    }
  };
  const table = () => as<Row>('service_role', 'SELECT * FROM public.wk_food_places ORDER BY id');

  it('미리보기는 쓰지 않고, 올리면 같은 내용이 되고, 다시 올리면 변화 0건이다', async () => {
    expect(await publish(rpc, rows(30))).toMatchObject({ applied: false, before: 0, after: 30, added: 30 });
    expect(await table()).toHaveLength(0);
    expect(await publish(rpc, rows(30), { write: true })).toMatchObject({ applied: true, added: 30, removed: 0, changed: 0 });
    expect((await table()).map((r) => r.name)).toEqual(rows(30).map((r) => r.name));
    expect(await publish(rpc, rows(30), { write: true })).toMatchObject({ before: 30, added: 0, removed: 0, changed: 0, samples: [] });
  });

  it('바뀐 행만 고치고 무엇이 바뀌는지 알린다. 폐업 행도 남는다', async () => {
    await publish(rpc, rows(30), { write: true });
    const next = [...rows(30).map((r) => (r.id === 3 ? { ...r, status: '폐업' } : r)), row(31)];
    const r = await publish(rpc, next, { write: true });
    expect(r).toMatchObject({ added: 1, removed: 0, changed: 1, statusChanges: { '영업 중→폐업': 1 } });
    expect(r.samples.map((s: { id: number }) => s.id)).toEqual([3, 31]);
    expect((await table())[2].status).toBe('폐업');
  });

  it.each<[string, Row[], RegExp]>([
    ['빈 목록', [], /비었다/],
    ['행 수 급감', rows(90), /100 → 90/],
    ['번호가 통째로 바뀐 새 원장', rows(100).map((r) => ({ ...r, id: r.id + 1000 })), /사라지는 행이 100건/],
    ['같은 번호가 다른 가게', rows(100).map((r) => ({ ...r, name: `딴집${r.id}`, address: `서울특별시 동작구 다른로 ${r.id}` })), /모두 다른 행이 100건/],
  ])('거부: %s — 미리보기는 이유를 알리고, 직접 써도 DB 가 막는다', async (_name, next, reason) => {
    await publish(rpc, rows(100), { write: true });
    const before = await table();
    expect((await publish(rpc, next, { write: true })).blocked).toMatch(reason);
    expect((await rpc('', { p_rows: next, p_apply: true })).error?.message).toMatch(reason);
    expect(await table()).toEqual(before);
  });

  it('중간에 실패하면 옛 내용이 그대로 남는다', async () => {
    await publish(rpc, rows(30), { write: true });
    const before = await table();
    // 1~29 는 정상으로 바뀌고 마지막 행만 제약을 어긴다
    const broken = rows(30).map((r) => (r.id === 30 ? { ...r, last_checked_on: null } : { ...r, name: `새 ${r.name}` }));
    const { error } = await rpc('', { p_rows: broken, p_apply: true });
    expect(error?.message).toMatch(/wk_food_places_open_checked/);
    await expect(publish(rpc, broken, { write: true })).rejects.toThrow(/Supabase 응답 오류/);
    expect(await table()).toEqual(before);
  });

  it.each(['anon', 'authenticated'])('%s 는 읽기 · 쓰기 · 함수 실행이 모두 막힌다', async (role) => {
    await publish(rpc, rows(3), { write: true });
    for (const q of ['SELECT * FROM public.wk_food_places', 'SELECT name FROM public.wk_food_places', "UPDATE public.wk_food_places SET name = 'x'", 'DELETE FROM public.wk_food_places',
      "INSERT INTO public.wk_food_places (id) VALUES (99)", "SELECT public.wk_replace_food_places('[]'::jsonb, false)"]) {
      await expect(as(role, q), q).rejects.toThrow(/permission denied/);
    }
    // 혹시 읽기 권한이 다시 생겨도 정책이 없어 한 행도 보이지 않는다
    await db.exec(`GRANT SELECT ON public.wk_food_places TO ${role}`);
    expect(await as(role, 'SELECT * FROM public.wk_food_places')).toEqual([]);
  });

  it('되돌리기는 새 표와 함수만 지우고, 다시 적용할 수 있다', async () => {
    await db.exec(await sql('rollback/018_food_places.sql'));
    expect((await db.query("SELECT to_regclass('public.wk_food_places') AS t, (SELECT count(*)::int FROM public.wk_courses) AS courses")).rows).toEqual([{ t: null, courses: 1 }]);
    expect((await db.query("SELECT 1 FROM pg_proc WHERE proname = 'wk_replace_food_places'")).rows).toEqual([]);
    await db.exec(await sql('migrations/018_food_places.sql'));
    expect(await table()).toEqual([]);
  });
});

describe('원장 읽기', () => {
  it('폐업 · 업종 미분류 행도 내보내고, 인허가일은 영업 중인 가장 이른 날이다. 마지막 점검이 멈췄으면 거부한다', async () => {
    const db = createDb();
    try {
      await applySchema(db);
      await expect(readLedger(db)).rejects.toThrow(/점검 기록이 없다/);
      await db.exec(`
        INSERT INTO source_catalog VALUES ('sbiz.store', '상가정보', '출처: 상가정보'), ('localdata.food.general', '인허가', '출처: 인허가'), ('m', '모범음식점', '출처: 모범');
        INSERT INTO place (kind, name, region_sigungu, lat, lng, status, last_checked_on) VALUES
          ('음식점', '하나', '11590', 37.5, 126.9, '영업 중', '2026-09-30'), ('카페', '둘', '11590', 37.5, 126.9, '폐업', NULL), ('음식 미분류', '셋', '11590', NULL, NULL, '미확인', NULL), ('관광지', '넷', '11590', 37.5, 126.9, '미확인', NULL);
        INSERT INTO place_source (place_id, source, source_item_id, source_as_of, source_status, source_opened_on, source_closed_on, raw) VALUES
          (1, 'sbiz.store', 'S1', '2026-09-30', NULL, NULL, NULL, '{"상권업종소분류명":"백반/한정식"}'),
          (1, 'localdata.food.general', 'L0', '2026-12-24', '폐업', '2001-01-01', '2010-01-01', '{}'),
          (1, 'localdata.food.general', 'L1', '2026-12-24', '영업', '2015-05-05', NULL, '{}'),
          (1, 'localdata.food.general', 'L2', '2026-12-24', '영업', '2026-11-01', NULL, '{}'),
          (2, 'sbiz.store', 'S2', '2026-09-30', NULL, NULL, NULL, '{}'),
          (3, 'localdata.food.general', 'L3', '2026-12-24', '영업', '2020-01-01', NULL, '{"업태구분명":"기타"}'),
          (4, 'sbiz.store', 'S4', '2026-09-30', NULL, NULL, NULL, '{}');
        UPDATE place p SET primary_source_id = (SELECT min(id) FROM place_source WHERE place_id = p.id);
        INSERT INTO place_attribute (place_id, attr, value, source, evidence, valid_from, valid_to, checked_on) VALUES
          (1, 'main_dish', '회', 'm', 'x', '2020-01-01', '2021-01-01', CURRENT_DATE), (1, 'main_dish', '국밥', 'm', 'y', '2025-11-28', NULL, CURRENT_DATE);
        INSERT INTO source_scan (source, scope, started_at, finished_at, item_count, ok) VALUES ('sbiz.store', 'r', now(), now(), 3, true);`);
      expect(await readLedger(db)).toMatchObject([
        { id: 1, spot_role: 'restaurant', category: '백반/한정식', source_name: '상가정보', source_as_of: '2026-09-30', licensed_on: '2015-05-05', attributes: { main_dish: { value: '국밥', source: '모범음식점', validFrom: '2025-11-28' } } },
        { id: 2, status: '폐업', spot_role: 'cafe', attributes: {} },
        { id: 3, spot_role: null, category: '기타', lat: null },
      ]);
      await db.exec("INSERT INTO source_scan (source, scope, started_at, ok, error) VALUES ('sbiz.store', 'r', now(), false, '목록이 비었다')");
      await expect(readLedger(db)).rejects.toThrow(/멈춘 출처.*비었다/);
    } finally {
      await db.close();
    }
  }, 60_000);
});

it('대상 프로젝트가 다르면 멈춘다', () => {
  const [ref, other] = ['a'.repeat(20), 'b'.repeat(20)];
  expect(() => assertProject(`https://${ref}.supabase.co`, ref)).not.toThrow();
  expect(() => assertProject(`https://${other}.supabase.co`, ref)).toThrow(/대상이 다르다/);
  expect(() => assertProject(`https://${ref}.supabase.co.evil.example`, ref)).toThrow(/대상이 다르다/);
  expect(() => assertProject(`http://${ref}.supabase.co`, ref)).toThrow(/대상이 다르다/);
  expect(() => assertProject(undefined, ref)).toThrow(/SUPABASE_URL/);
  expect(() => assertProject(`https://${ref}.supabase.co`, 'x')).toThrow(/ref/);
});
