// 장소 DB 접속 — 여기만 갈아 끼우면 NAS Postgres 로 옮긴다.
// 나머지 코드는 db.query(sql, params) → { rows } 와 db.close() 만 쓴다(node-postgres Client 와 같은 모양, close 만 end 로 잇는다).
import { mkdir, readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { postgis } from '@electric-sql/pglite-postgis';

const SCHEMA = new URL('./schema.sql', import.meta.url);

// PGlite + PostGIS(실험판 @electric-sql/pglite-postgis). NAS 는 postgis/postgis:17-3.7. dataDir 가 없으면 메모리
export function createDb(dataDir) {
  return new PGlite({ dataDir, extensions: { postgis } });
}

export async function applySchema(db) {
  await db.exec(await readFile(SCHEMA, 'utf8'));
}

// 이 PC 의 파일 DB 를 연다. 처음이면 스키마를 만든다
export async function openDb(dataDir) {
  await mkdir(dataDir, { recursive: true });
  const db = createDb(dataDir);
  const { rows } = await db.query("SELECT to_regclass('public.place') IS NOT NULL AS ready");
  if (!rows[0].ready) await applySchema(db);
  return db;
}
