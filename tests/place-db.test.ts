import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { generateFakeData, RATIOS } from '../scripts/place-db/fake-data.mjs';
import { applySchema, loadData, explainPick, PICK_QUERY } from '../scripts/place-db/load-fake.mjs';

describe('place-db 가짜 데이터 생성기', () => {
  it('시드가 같으면 같은 데이터를 만든다', () => {
    expect(generateFakeData(50, 7)).toEqual(generateFakeData(50, 7));
  });

  it('변화 기록 · 인기 신호가 규모추정 가정 비율을 따른다', () => {
    const n = 2000;
    const d = generateFakeData(n, 3);
    expect(d.places).toHaveLength(n);
    expect(d.changes.length / n).toBeCloseTo(1 + RATIOS.changeStatusPerPlace, 1);
    const signalPerPlace = RATIOS.signalPlaceShare * RATIOS.signalWeeks * RATIOS.signalKinds;
    expect(d.signals.length / n / signalPerPlace).toBeGreaterThan(0.85);
    expect(d.signals.length / n / signalPerPlace).toBeLessThan(1.15);
    for (const p of d.places) {
      expect(p.lat).toBeGreaterThan(33);
      expect(p.lat).toBeLessThan(38.6);
    }
  });
});

describe('place-db 스키마 (PGlite)', () => {
  let db: PGlite;
  const data = generateFakeData(300, 11);

  beforeAll(async () => {
    db = new PGlite();
    await applySchema(db);
    await loadData(db, data);
  }, 30_000);
  afterAll(() => db.close());

  it('가짜 데이터가 제약을 통과해 전부 들어간다', async () => {
    const { rows } = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM place_signal');
    expect(rows[0].n).toBe(data.signals.length);
  });

  it('변화 기록은 고치거나 지울 수 없다', async () => {
    await expect(db.query("UPDATE place_change SET evidence = 'x'")).rejects.toThrow(/추가만/);
    await expect(db.query('DELETE FROM place_change')).rejects.toThrow(/추가만/);
  });

  it('PRD 밖의 상태 값은 들어가지 않는다', async () => {
    await expect(db.query("UPDATE place SET status = '영업중' WHERE id = 1")).rejects.toThrow();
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
});
