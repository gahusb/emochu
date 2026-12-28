// 장소 DB 원장 → 서비스가 읽는 표 wk_food_places(supabase/migrations/018_food_places.sql).
// 기본은 미리보기다. 실행 순서 = docs/runbooks/food-places-publish.md
//   원장만 세기:      node scripts/place-db/export-service.mjs
//   서비스와 비교:    node scripts/place-db/export-service.mjs --project <ref>
//   올리기:           node scripts/place-db/export-service.mjs --project <ref> --write
// 비교 · 올리기는 실행하는 사람이 환경변수 NEXT_PUBLIC_SUPABASE_URL · SUPABASE_SERVICE_ROLE_KEY 를 넣는다. .env 파일은 읽지 않는다.
import { parseArgs } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import { openDb } from './db.mjs';

// 인허가일 — 영업 중인 인허가 가운데 가장 이른 날. 오래된 가게가 업종 신고를 하나 더 한 것을 「새로 생김」으로 읽지 않으려고 이른 쪽을 쓴다
const EXPORT_QUERY = `
  SELECT p.id::int AS id, p.name, p.address, p.lat, p.lng, p.region_sigungu, p.kind,
         CASE p.kind WHEN '음식점' THEN 'restaurant' WHEN '카페' THEN 'cafe' END AS spot_role,
         p.status, p.last_checked_on::text,
         COALESCE(s.raw->>'상권업종소분류명', s.raw->>'업태구분명') AS category,
         c.display_name AS source_name, c.attribution AS source_attribution, s.source_as_of::text,
         (SELECT min(t.source_item_id) FROM place_source t WHERE t.place_id = p.id AND t.source = 'tourapi.kor') AS tour_content_id,
         (SELECT COALESCE(min(l.source_opened_on) FILTER (WHERE l.source_closed_on IS NULL), max(l.source_opened_on))::text FROM place_source l WHERE l.place_id = p.id) AS licensed_on,
         COALESCE((SELECT jsonb_object_agg(a.attr, jsonb_strip_nulls(jsonb_build_object('value', a.value, 'source', ac.display_name, 'validFrom', a.valid_from, 'validTo', a.valid_to)))
                   FROM (SELECT DISTINCT ON (attr) * FROM place_attribute WHERE place_id = p.id AND (valid_to IS NULL OR valid_to >= CURRENT_DATE)
                         ORDER BY attr, valid_from DESC NULLS LAST, id DESC) a JOIN source_catalog ac ON ac.source = a.source), '{}'::jsonb) AS attributes
  FROM place p JOIN place_source s ON s.id = p.primary_source_id JOIN source_catalog c ON c.source = s.source
  WHERE p.merged_into IS NULL AND p.kind IN ('음식점', '카페', '음식 미분류')
  ORDER BY p.id`;

/** 원장에서 올릴 행을 만든다. 마지막 점검이 멈춘 출처가 있으면 던진다. */
export async function readLedger(db) {
  const { rows: scans } = await db.query('SELECT DISTINCT ON (source, scope) source, scope, ok, error FROM source_scan ORDER BY source, scope, id DESC');
  if (!scans.length) throw new Error('원장에 점검 기록이 없다 — load-food.mjs 를 먼저 돌린다');
  const stopped = scans.filter((s) => !s.ok);
  if (stopped.length) throw new Error(`마지막 점검이 멈춘 출처가 있어 내보내지 않는다 — ${stopped.map((s) => `${s.source}: ${s.error}`).join(' / ')}`);
  return (await db.query(EXPORT_QUERY)).rows;
}

/** 대상 주소가 넘겨받은 프로젝트의 것인지 본다. 이 PC 의 .env.local 이 옛 프로젝트를 가리킨 적이 있다. */
export function assertProject(url, ref) {
  if (!/^[a-z0-9]{20}$/.test(ref ?? '')) throw new Error('--project 에 Supabase 프로젝트 ref(소문자 · 숫자 20자)를 넣는다');
  let actual;
  try { actual = new URL(url); } catch { throw new Error('NEXT_PUBLIC_SUPABASE_URL 이 없거나 주소가 아니다'); }
  if (actual.protocol !== 'https:' || actual.hostname !== `${ref}.supabase.co`) throw new Error(`대상이 다르다 — --project 는 ${ref}, 환경변수의 주소는 ${actual.hostname}. 아무것도 하지 않았다`);
}

/** rpc = (함수 이름, 인자) → { data, error }. supabase-js 의 client.rpc 와 같은 모양 */
export async function publish(rpc, rows, { write = false } = {}) {
  const call = async (apply) => {
    const { data, error } = await rpc('wk_replace_food_places', { p_rows: rows, p_apply: apply });
    if (error) throw new Error(`Supabase 응답 오류: ${error.message}`);
    return data;
  };
  const preview = await call(false);
  if (!write || preview.blocked) return preview;
  const result = await call(true);
  // 올린 뒤 같은 목록으로 다시 세어 0 이어야 끝난 것이다
  const after = await call(false);
  if (after.before !== rows.length || after.added + after.removed + after.changed > 0) throw new Error(`올린 뒤 대조가 맞지 않는다 — 표 ${after.before}행 · 올린 목록 ${rows.length}행`);
  return result;
}

const count = (rows, key) => Object.entries(rows.reduce((o, r) => ({ ...o, [key(r)]: (o[key(r)] ?? 0) + 1 }), {})).map(([k, n]) => `${k} ${n}`).join(' · ');

// 바뀐 칸만 「전 → 후」로
function describe({ id, name, before, after }) {
  if (!before) return `+ ${id} ${name} (${after.status})`;
  if (!after) return `- ${id} ${name} (${before.status})`;
  const show = (v) => (v === null || v === undefined ? '없음' : typeof v === 'object' ? JSON.stringify(v) : v);
  return `~ ${id} ${name}: ${Object.keys(after).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k])).map((k) => `${k} ${show(before[k])} → ${show(after[k])}`).join(', ')}`;
}

async function main() {
  const { values } = parseArgs({ options: { project: { type: 'string' }, write: { type: 'boolean', default: false }, ledger: { type: 'string', default: '.place-db/main' } } });
  if (values.write && !values.project) throw new Error('--write 에는 --project <ref> 가 있어야 한다');
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (values.project) {
    assertProject(url, values.project);
    if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY 가 없다');
  }
  const db = await openDb(values.ledger);
  let rows;
  try { rows = await readLedger(db); } finally { await db.close(); }
  console.log(`원장 ${values.ledger}: ${rows.length}행 · ${(Buffer.byteLength(JSON.stringify(rows)) / 1024 / 1024).toFixed(2)}MB`);
  console.log(`  상태: ${count(rows, (r) => r.status)}`);
  console.log(`  역할: ${count(rows, (r) => r.spot_role ?? '추천 안 함')}`);
  console.log(`  좌표 없음 ${rows.filter((r) => r.lat === null).length} · 주된음식 ${rows.filter((r) => r.attributes.main_dish).length} · 공사 번호 ${rows.filter((r) => r.tour_content_id).length}`);
  console.log(`  자료 기준일: ${count(rows, (r) => `${r.source_name} ${r.source_as_of}`)}`);
  if (!values.project) {
    console.log('미리보기(원장만) — 서비스 표와 비교하려면 --project <ref> 를 넣는다. 아무것도 쓰지 않았다.');
    return;
  }
  const client = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  const r = await publish((fn, args) => client.rpc(fn, args), rows, { write: values.write });
  console.log(`서비스 표(${values.project}): ${r.before}행 → ${r.after}행 · 새로 ${r.added} · 빠짐 ${r.removed} · 바뀜 ${r.changed}`);
  if (Object.keys(r.statusChanges).length) console.log(`  상태 바뀜: ${Object.entries(r.statusChanges).map(([k, n]) => `${k} ${n}`).join(' · ')}`);
  for (const s of r.samples) console.log(`  ${describe(s)}`);
  if (r.added + r.removed + r.changed > r.samples.length) console.log('  … 앞의 20건만 보였다');
  if (r.blocked) throw new Error(`올리지 않았다 — ${r.blocked}`);
  console.log(r.applied ? '올렸다. 다시 세어 원장과 같은 것을 확인했다.' : '미리보기 — 아무것도 쓰지 않았다. 올리려면 --write 를 붙인다.');
}

if (process.argv[1]?.endsWith('export-service.mjs')) await main().catch((e) => { console.error(e.message); process.exitCode = 1; });
