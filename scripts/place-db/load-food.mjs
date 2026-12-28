// 동작구 음식점 · 카페를 장소 DB 에 맞춘다(첫 적재 · 재점검 같은 명령).
// 실행: node scripts/place-db/load-food.mjs <상가 서울 CSV> <상가 기준일 YYYY-MM-DD> <인허가 폴더> [DB 폴더=.place-db/data] [--sample]
// 인허가 폴더 = license_general · rest · bakery(적재) · instant(대조만) · model(모범음식점) .csv. 받는 법 = README 「동작구 실데이터」
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { openDb } from './db.mjs';
import { INSTANT, LICENSES, MODEL, readFeed, SBIZ } from './food-sources.mjs';
import { attachMainDish, syncRegion } from './sync.mjs';

const DONGJAK = { sido: '11', region: '11590' };

function readLines(path, encoding) {
  const text = Readable.toWeb(createReadStream(path)).pipeThrough(new TextDecoderStream(encoding));
  return createInterface({ input: Readable.fromWeb(text), crlfDelay: Infinity });
}

// 표본 — 판정 경우를 돌아가며 한 곳씩, 덜 뽑힌 동 · 업종부터. 순서는 ID 해시라 다시 돌려도 같다
export function pickSample(rows, n) {
  const hash = (r) => createHash('md5').update(r.item_id).digest('hex');
  const pool = rows.map((r) => ({ ...r, hash: hash(r) })).sort((a, b) => (a.hash < b.hash ? -1 : 1));
  const cases = [...new Set(pool.map((r) => r.case))].sort();
  const used = {};
  const score = (r) => (used[`동 ${r.dong}`] ?? 0) * 10 + (used[`업종 ${r.category}`] ?? 0);
  const picked = [];
  for (let i = 0; picked.length < Math.min(n, rows.length); i += 1) {
    const rest = pool.filter((r) => r.case === cases[i % cases.length] && !picked.includes(r));
    if (!rest.length) continue;
    const best = rest.reduce((a, b) => (score(b) < score(a) ? b : a));
    for (const k of [`동 ${best.dong}`, `업종 ${best.category}`]) used[k] = (used[k] ?? 0) + 1;
    picked.push(best);
  }
  return picked;
}

// 표본에 쓸 줄 — 판정 경우를 DB 에 남은 값으로 다시 가른다
const SAMPLE_QUERY = `
  WITH src AS (
    SELECT place_id, bool_or(source = 'sbiz.store') AS shop,
           bool_or(source LIKE 'localdata.%' AND source_status LIKE '영업%') AS open, bool_or(source_status = '폐업') AS closed,
           string_agg(source_item_id, ' · ' ORDER BY source DESC) AS ids,
           string_agg(source_as_of::text, ' · ' ORDER BY source DESC) AS as_of,
           max(source_opened_on)::text AS opened, max(source_closed_on)::text AS closed_on
    FROM place_source GROUP BY place_id)
  SELECT p.name, p.address, p.kind, p.status, p.last_checked_on::text AS checked, src.ids, src.as_of, src.opened, src.closed_on, s.source_item_id AS item_id,
         COALESCE(s.raw->>'행정동명', substring(p.address FROM '[(, ]((?:노량진|상도1?|본|흑석|동작|사당|신대방|대방)동)(?:[), ]|$)'), '?') AS dong,
         COALESCE(s.raw->>'상권업종소분류명', s.raw->>'업태구분명', '?') AS category,
         CASE WHEN src.open AND src.shop THEN '1 인허가 영업 + 상가' WHEN src.open AND p.status = '영업 중' THEN '2 상가 자료 뒤 인허가'
              WHEN src.open THEN '3 인허가만' WHEN src.closed AND p.status = '폐업' THEN '5 인허가 폐업(이름 같음)'
              WHEN src.closed THEN '5 인허가 폐업(이름 일부 · 예외)' ELSE '4 상가만' END AS "case"
  FROM place p JOIN src ON src.place_id = p.id JOIN place_source s ON s.id = p.primary_source_id`;

async function main() {
  const [csv, shopAsOf, licenseDir, dir = '.place-db/data'] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  if (!licenseDir || !/^\d{4}-\d{2}-\d{2}$/.test(shopAsOf)) {
    throw new Error('사용법: node scripts/place-db/load-food.mjs <상가 서울 CSV> <상가 기준일 YYYY-MM-DD> <인허가 폴더> [DB 폴더] [--sample]');
  }
  const t0 = Date.now();
  const readLicense = (name, spec) => readFeed(spec, readLines(join(licenseDir, `license_${name}.csv`), spec.encoding), DONGJAK.region);
  const [shop, instant, model, ...licenses] = await Promise.all([
    readFeed(SBIZ, readLines(csv, SBIZ.encoding), DONGJAK.region),
    readLicense('instant', INSTANT), readLicense('model', MODEL),
    ...Object.entries(LICENSES).map(([name, spec]) => readLicense(name, spec)),
  ]);
  shop.asOf = shopAsOf;
  // 인허가의 기준일 = 세 파일에서 원본이 마지막으로 바뀐 날. 페이지의 갱신일보다 며칠 이르다(3일 전 자료를 준다)
  const licenseAsOf = licenses.map((f) => f.lastModified).sort().at(-1);
  for (const f of licenses) f.asOf = licenseAsOf;

  const db = await openDb(dir);
  try {
    const { report, ...result } = await syncRegion(db, { ...DONGJAK, feeds: [shop, ...licenses], instant, model });
    for (const [source, r] of Object.entries(report)) {
      const out = Object.values(r.제외).reduce((a, b) => a + b, 0);
      console.log(`${source} (${r.asOf}) 원본 ${r.원본} = 적재 ${r.적재} + 제외 ${out} → ${r.원본 === r.적재 + out ? '일치' : '🔴 불일치'} · 새 ID ${r.새ID} · 사라진 ID ${r.사라진ID}`);
      console.log(`  제외: ${Object.entries(r.제외).map(([k, n]) => `${k} ${n}`).join(' / ')}`);
    }
    console.log(result);
    if (!result.stopped) console.log('모범음식점', JSON.stringify(await attachMainDish(db, model)));
    const { rows: [n] } = await db.query(
      `SELECT (SELECT count(*) FROM place)::int AS "장소", (SELECT count(*) FROM place WHERE lat IS NULL)::int AS "좌표없음", (SELECT count(*) FROM place_source)::int AS "출처행",
              (SELECT count(*) FROM place_change)::int AS "변화기록", (SELECT count(*) FROM source_scan)::int AS "훑은기록", pg_database_size(current_database())::int / 1024 / 1024 AS "DB_MB"`);
    const { rows: blind } = await db.query('SELECT status, count(*)::int AS n FROM place WHERE lat IS NULL GROUP BY 1 ORDER BY 1');
    console.log('좌표 없음:', blind.map((r) => `${r.status} ${r.n}`).join(' / '));
    const { rows: by } = await db.query('SELECT kind, status, count(*)::int AS n FROM place GROUP BY 1, 2 ORDER BY 1, 2');
    console.log(n, by.map((r) => `${r.kind}·${r.status} ${r.n}`).join(' / '));
    if (process.argv.includes('--sample')) {
      const { rows } = await db.query(SAMPLE_QUERY);
      console.log('\n| # | 경우 | 우리 판정 | 이름 | 동 | 주소 | 업종 | 출처 ID | 기준일 | 확인일 | 인허가일 · 폐업일 | 실제와 맞나 |\n|---|---|---|---|---|---|---|---|---|---|---|---|');
      pickSample(rows, 20).forEach((r, i) => console.log(`| ${i + 1} | ${r.case} | ${r.status} | ${r.name} | ${r.dong} | ${r.address} | ${r.category} | ${r.ids} | ${r.as_of} | ${r.checked ?? '—'} | ${r.opened ?? '—'}${r.closed_on ? ` · ${r.closed_on}` : ''} | |`));
    }
    if (result.stopped) process.exitCode = 2;
  } finally {
    await db.close();
  }
  console.log(`${((Date.now() - t0) / 1000).toFixed(1)}초`);
}

if (process.argv[1]?.endsWith('load-food.mjs')) await main();
