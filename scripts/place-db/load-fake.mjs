// 가짜 장소 데이터를 PGlite(메모리)에 적재하고 테이블별 크기 · 핵심 조회 계획을 출력한다.
// 실행: node scripts/place-db/load-fake.mjs [장소 수=10000] [시드=1]
// 외부 호출 · 파일 쓰기 없음. NAS 의 실제 Postgres 17 에서 재려면 README 「크기 재기」.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { postgis } from '@electric-sql/pglite-postgis';
import { generateFakeData } from './fake-data.mjs';

const SCHEMA = fileURLToPath(new URL('./schema.sql', import.meta.url));

// 적재 순서 = FK 순서
const TABLES = [
  ['source_catalog', 'catalog'], ['place', 'places'], ['place_source', 'sources'], ['source_scan', 'scans'],
  ['place_text', 'texts'], ['place_image', 'images'], ['place_barrier_free', 'barrierFree'],
  ['place_attribute', 'attributes'], ['place_change', 'changes'], ['place_signal', 'signals'],
];

// 엔진이 쓰는 후보 고르기 — 뷰 place_candidate 를 지역 · 종류 · 상태로 거른다
export const PICK_QUERY = `
  SELECT id, spot_role, name, lat, lng, hours_raw, cat3, overview, image_url
  FROM place_candidate
  WHERE region_sigungu = $1 AND kind = $2 AND status = '영업 중'
    AND last_checked_on >= DATE '2027-01-01' - 30`;

// 엔진의 「근처」 — 출발점($1 위도, $2 경도)에서 $3 미터 안. ST_DWithin 이 place_geog_idx(GiST)를 탄다
export const RADIUS_QUERY = `
  SELECT id, spot_role, name, round(ST_Distance(geog, ST_MakePoint($2, $1)::geography)) AS meters
  FROM place_candidate
  WHERE ST_DWithin(geog, ST_MakePoint($2, $1)::geography, $3) AND kind = $4 AND status = '영업 중'
  ORDER BY meters`;

// PGlite + PostGIS(실험판 @electric-sql/pglite-postgis). NAS 는 postgis/postgis:17-3.7
export function createDb() {
  return new PGlite({ extensions: { postgis } });
}

// 대표 출처 기본 규칙(스키마 주석과 같다): tourapi.kor 가 있으면 그것, 없으면 last_seen_on 이 가장 최근인 출처
export const SET_PRIMARY_SOURCES = `
  UPDATE place p SET primary_source_id = s.id
  FROM (SELECT DISTINCT ON (place_id) place_id, id FROM place_source
        ORDER BY place_id, (source = 'tourapi.kor') DESC, last_seen_on DESC, id) s
  WHERE s.place_id = p.id`;

export async function applySchema(db) {
  await db.exec(await readFile(SCHEMA, 'utf8'));
}

export async function loadData(db, data, batch = 2000) {
  for (const [table, key] of TABLES) {
    const rows = data[key];
    if (!rows.length) continue;
    // 행마다 키가 다를 수 있다(예: 상대값 신호만 batch) — 모든 행의 키를 합친다
    const colList = [...new Set(rows.flatMap((row) => Object.keys(row)))];
    const cols = colList.join(', ');
    const override = colList.includes('id') ? 'OVERRIDING SYSTEM VALUE' : '';
    for (let i = 0; i < rows.length; i += batch) {
      await db.query(
        `INSERT INTO ${table} (${cols}) ${override} SELECT ${cols} FROM jsonb_populate_recordset(NULL::${table}, $1::jsonb)`,
        [JSON.stringify(rows.slice(i, i + batch))],
      );
    }
    // id 를 직접 넣었으면 identity 시퀀스를 따라 올린다 — 안 하면 다음 INSERT 가 PK 중복
    if (override) await db.query(`SELECT setval(pg_get_serial_sequence('${table}', 'id'), (SELECT max(id) FROM ${table}))`);
  }
  await db.exec(SET_PRIMARY_SOURCES);
  // UPDATE 가 남긴 죽은 행 사본을 빼고 잰다(안 하면 place 가 두 배로 잡힌다)
  await db.exec('VACUUM FULL place');
  await db.exec('ANALYZE');
}

export async function measure(db) {
  const out = [];
  for (const [table] of TABLES) {
    const { rows } = await db.query(
      `SELECT (SELECT count(*) FROM ${table})::int AS n,
              pg_total_relation_size('${table}')::bigint AS total,
              pg_relation_size('${table}')::bigint AS heap,
              pg_indexes_size('${table}')::bigint AS idx`,
    );
    const { n, total, heap, idx } = rows[0];
    out.push({ table, rows: n, total: Number(total), heap: Number(heap), indexes: Number(idx),
      toast: Number(total) - Number(heap) - Number(idx), perRow: n ? Math.round(Number(total) / n) : 0 });
  }
  return out;
}

export async function explainPick(db, region, kind = '음식점') {
  const { rows } = await db.query(`EXPLAIN ${PICK_QUERY}`, [region, kind]);
  return rows.map((r) => r['QUERY PLAN']).join('\n');
}

export async function explainRadius(db, lat, lng, meters, kind = '음식점') {
  const { rows } = await db.query(`EXPLAIN ${RADIUS_QUERY}`, [lat, lng, meters, kind]);
  return rows.map((r) => r['QUERY PLAN']).join('\n');
}

async function main() {
  const n = Number(process.argv[2] ?? 10000);
  const seed = Number(process.argv[3] ?? 1);
  const db = createDb();
  const { rows: [{ version }] } = await db.query('SELECT version()');
  console.log(version.split(' on ')[0]);

  await applySchema(db);
  console.log('스키마 적재: OK');

  const t0 = Date.now();
  const data = generateFakeData(n, seed);
  await loadData(db, data);
  console.log(`가짜 데이터 적재: 장소 ${n} · 시드 ${seed} · ${((Date.now() - t0) / 1000).toFixed(1)}초`);

  console.log('\n| 테이블 | 행 수 | 전체 | 힙 | 인덱스 | TOAST | 행당 |');
  console.log('|---|---|---|---|---|---|---|');
  const kb = (b) => `${(b / 1024).toFixed(0)} KB`;
  let sum = 0;
  for (const m of await measure(db)) {
    sum += m.total;
    console.log(`| ${m.table} | ${m.rows} | ${kb(m.total)} | ${kb(m.heap)} | ${kb(m.indexes)} | ${kb(m.toast)} | ${m.perRow} B |`);
  }
  console.log(`| 합계 | | ${kb(sum)} | | | | |`);

  const region = data.places[0].region_sigungu;
  console.log(`\n핵심 조회 계획 (지역 ${region} · 음식점 · 영업 중):\n${await explainPick(db, region)}`);
  const { rows: [{ v }] } = await db.query('SELECT postgis_lib_version() AS v');
  const { lat, lng } = data.places[0];
  const { rows: near } = await db.query(RADIUS_QUERY, [lat, lng, 20000, '음식점']);
  console.log(`\n반경 조회 (PostGIS ${v} · 장소 1 기준 20km · 음식점 · 영업 중): ${near.length}곳\n${await explainRadius(db, lat, lng, 20000)}`);
  await db.close();
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await main();
}
