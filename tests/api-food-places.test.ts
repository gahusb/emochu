import { beforeEach, describe, expect, it, vi } from 'vitest';

// 표 읽기부터 라우트까지 이어서 본다. 고른 칸만 돌려주므로 SELECT 에서 빠진 칸은 시험에서도 빈다.
const db = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], error: null as null | { message: string } }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: () => ({ select: (columns: string) => ({ order: () => ({ range: (from: number, to: number) => ({
  abortSignal: async () => ({ error: db.error, count: db.rows.length, data: db.error ? null
    : db.rows.slice(from, to + 1).map(r => Object.fromEntries(columns.split(', ').map(c => [c, r[c]]))) }),
}) }) }) }) }) }));

const SHOP = {
  id: 1, name: '가게', address: '서울특별시 동작구 상도로 1', lat: 37.5116270367836, lng: 126.9412345678901, spot_role: 'restaurant', status: '영업 중', last_checked_on: '2026-12-24',
  category: '백반/한정식', source_name: '상가정보', source_attribution: '출처: 상가정보', source_as_of: '2026-09-30', tour_content_id: null, licensed_on: '2020-01-01', attributes: {},
};
async function get(...rows: Record<string, unknown>[]) {
  vi.resetModules(); // 읽은 표를 기억하는 시간(10분)을 건너뛴다
  db.rows = rows.map((over, i) => ({ ...SHOP, id: i + 1, ...over }));
  const res = await (await import('@/app/api/food-places/route')).GET();
  return { status: res.status, cache: res.headers.get('cache-control'), body: await res.json() };
}
beforeEach(() => {
  db.error = null;
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-28T16:00:00Z') }); // 한국은 12월 29일 01시
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('GET /api/food-places', () => {
  it('정해 둔 형식으로 준다', async () => {
    const { status, cache, body } = await get({});
    expect(status).toBe(200);
    expect(cache).toBe('public, s-maxage=60, stale-while-revalidate=60');
    expect(body).toEqual({
      places: [{ id: 1, name: '가게', address: '서울특별시 동작구 상도로 1', lat: 37.511627, lng: 126.941235, role: 'restaurant', category: '백반/한정식', group: '한식',
        status: '영업 중', lastCheckedOn: '2026-12-24', sourceName: '상가정보', sourceDate: '2026-09-30', pick: false }],
      sources: [{ name: '상가정보', attribution: '출처: 상가정보', asOf: '2026-09-30' }],
    });
  });

  it('폐업 · 휴업 · 후보 · 역할 없는 곳 · 좌표 없는 곳은 빠지고, 미확인과 치킨 · 피자는 남는다', async () => {
    const { body } = await get({ status: '폐업' }, { status: '휴업' }, { status: '후보' }, { spot_role: null }, { lat: null, lng: null },
      { status: '미확인', last_checked_on: null }, { category: '치킨' }, { category: '피자' });
    expect(body.places.map((p: { id: number }) => p.id)).toEqual([6, 7, 8]);
  });

  it('고른 표시는 한국 날짜로 유효할 때만 켜진다', async () => {
    const pick = (over: object, value = '고름') => ({ attributes: { emochu_pick: { value, ...over } } });
    const { body } = await get(pick({}), pick({ validFrom: '2026-12-29' }), pick({ validTo: '2026-12-29' }), pick({ validTo: '2026-12-28' }), pick({ validFrom: '2026-12-30' }), pick({}, '뺌'));
    expect(body.places.map((p: { pick: boolean }) => p.pick)).toEqual([true, true, true, false, false, false]);
  });

  it('업종을 묶는다. 카페는 업종 이름과 상관없이 카페·디저트, 모르는 이름은 기타', async () => {
    const names = ['횟집', '한식', '마라탕/훠궈', '일식', '경양식', '베트남식 전문', '분식', '통닭(치킨)', '패스트푸드', '뷔페', '처음 보는 업종', null];
    const { body } = await get(...names.map(category => ({ category })), { spot_role: 'cafe', category: '기타 휴게음식점' });
    expect(body.places.map((p: { group: string }) => p.group)).toEqual(['한식', '한식', '중식', '일식', '양식', '아시아', '분식·간편식', '치킨·피자·버거', '치킨·피자·버거', '기타', '기타', '기타', '카페·디저트']);
  });

  it('출처는 겹치지 않고, 화면에 안 나온 가게의 출처는 뺀다. 기준일은 가장 최근 것', async () => {
    const license = { source_name: '인허가', source_attribution: '출처: 인허가', source_as_of: '2026-12-24' };
    const { body } = await get({ source_as_of: '2026-06-30' }, {}, license, { status: '폐업', source_name: '폐업만 있는 출처' });
    expect(body.sources).toEqual([{ name: '상가정보', attribution: '출처: 상가정보', asOf: '2026-09-30' }, { name: '인허가', attribution: '출처: 인허가', asOf: '2026-12-24' }]);
  });

  it.each([
    ['비었을 때', [], null], ['낼 가게가 하나도 없을 때', [{ status: '폐업' }], null], ['못 읽을 때', [{}], { message: 'relation does not exist' }],
  ])('표가 %s 503 이고 저장하지 않는다', async (_name, rows, error) => {
    db.error = error;
    const { status, cache, body } = await get(...rows);
    expect(status).toBe(503);
    expect(cache).toBe('no-store');
    expect(body).toEqual({ places: [], sources: [], error: expect.any(String) });
  });
});
