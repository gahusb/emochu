// 가짜 장소 데이터를 PGlite(메모리)에 적재하고 테이블별 크기 · 핵심 조회 계획을 출력한다.
// 실행: node scripts/place-db/load-fake.mjs [장소 수=10000] [시드=1]
// 외부 호출 · 파일 쓰기 없음. NAS 의 실제 Postgres 17 에서 재려면 README 「크기 재기」.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { generateFakeData } from './fake-data.mjs';

const SCHEMA = fileURLToPath(new URL('./schema.sql', import.meta.url));

// 적재 순서 = FK 순서
const TABLES = [
  ['place', 'places'], ['place_source', 'sources'], ['place_text', 'texts'], ['place_image', 'images'],
  ['place_barrier_free', 'barrierFree'], ['place_change', 'changes'], ['place_signal', 'signals'],
];

export const PICK_QUERY = `
  SELECT id, name, lat, lng, hours_raw
  FROM place
  WHERE region_sigungu = $1 AND kind = $2 AND status = '영업 중' AND merged_into IS NULL
    AND last_checked_on >= DATE '2027-01-01' - 30`;

export async function applySchema(db) {
  await db.exec(await readFile(SCHEMA, 'utf8'));
}

export async function loadData(db, data, batch = 2000) {
  for (const [table, key] of TABLES) {
    const rows = data[key];
    if (!rows.length) continue;
    const cols = Object.keys(rows[0]).join(', ');
    const override = 'id' in rows[0] ? 'OVERRIDING SYSTEM VALUE' : '';
    for (let i = 0; i < rows.length; i += batch) {
      await db.query(
        `INSERT INTO ${table} (${cols}) ${override} SELECT ${cols} FROM jsonb_populate_recordset(NULL::${table}, $1::jsonb)`,
        [JSON.stringify(rows.slice(i, i + batch))],
      );
    }
  }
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

async function main() {
  const n = Number(process.argv[2] ?? 10000);
  const seed = Number(process.argv[3] ?? 1);
  const db = new PGlite();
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
  for (const m of await measure(db)) {
    console.log(`| ${m.table} | ${m.rows} | ${kb(m.total)} | ${kb(m.heap)} | ${kb(m.indexes)} | ${kb(m.toast)} | ${m.perRow} B |`);
  }

  const region = data.places[0].region_sigungu;
  console.log(`\n핵심 조회 계획 (지역 ${region} · 음식점 · 영업 중):\n${await explainPick(db, region)}`);
  await db.close();
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await main();
}
