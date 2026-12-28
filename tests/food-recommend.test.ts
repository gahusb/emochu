import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ rows: [] as unknown[], cap: 1000, error: null as null | { message: string }, calls: 0 }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: () => ({ select: () => ({ order: () => ({ range: (from: number, to: number) => ({
  // 서버 상한(cap)보다 많이 달라고 해도 오류 없이 cap 만큼만 준다 — Supabase 와 같은 동작
  abortSignal: async () => { db.calls++; return { data: db.error ? null : db.rows.slice(from, Math.min(to + 1, from + db.cap)), error: db.error, count: db.rows.length }; },
}) }) }) }) }) }));
const tour = vi.hoisted(() => ({ list: vi.fn(), intro: vi.fn() }));
vi.mock('@/lib/tour-api', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/tour-api')>(), locationBasedList: tour.list, detailIntro: tour.intro,
}));

import { alternativeFoods, matchTourFoods, mayUseFoodPlaces, refreshDistanceReasons, selectWithFoodPlaces, toDbPlace, type SelectInput } from '@/lib/food-recommend';
import type { FoodPlace } from '@/lib/food-places';
import { finalizeCourse } from '@/lib/course-quality';
import { applyReplacement, findAlternatives, recalcRoute, stopIds } from '@/lib/course-edit';
import { buildUserMessage, enrichWithFacilities, generateFallbackCourse, scoreAndRankCandidates, type CourseGenerationInput, type ScoredSpot } from '@/lib/weekend-ai';
import { getRole } from '@/lib/course-role';
import type { CourseStop, WeekendWeather } from '@/lib/weekend-types';

const NOW = new Date('2026-12-28T03:00:00Z');           // 방문일은 2027-01-02(토)
const HERE = { lat: 37.5, lng: 126.95 };
const KM = 1 / 111.195;                                  // 위도 1km
const weather = { saturday: { pop: 0, summary: '맑음' }, sunday: { pop: 0, summary: '맑음' }, recommendation: '', unavailable: true } as unknown as WeekendWeather;
let serial = 1;
const place = (km: number, over: Partial<FoodPlace> = {}): FoodPlace => ({
  id: serial++, name: `가게${serial}`, address: '서울특별시 동작구 상도로 1', lat: HERE.lat + km * KM, lng: HERE.lng, spot_role: 'restaurant', status: '영업 중',
  last_checked_on: '2026-09-30', category: '백반/한정식', source_name: '소상공인시장진흥공단 상가(상권)정보', source_as_of: '2026-09-30',
  tour_content_id: null, licensed_on: null, attributes: {}, ...over,
});
const spot = (id: string, type: number, km: number, over: Partial<ScoredSpot> = {}): ScoredSpot => ({
  contentId: id, contentTypeId: type, title: `공사${id}`, addr1: '서울특별시 용산구 이촌로 1', cat1: 'A02', cat2: '', cat3: '',
  latitude: HERE.lat + km * KM, longitude: HERE.lng, distanceKm: Math.abs(km), score: 0, ...over,
});
const sights = [spot('s1', 12, 0.2), spot('s2', 12, 1), spot('s3', 12, -1), spot('c1', 14, 0.5), spot('s4', 12, 1.5), spot('s5', 12, -1.5)];
const select = (candidates: ScoredSpot[], places: FoodPlace[], over: Partial<SelectInput> = {}) => {
  // 실제 동작구처럼 출발지 300m 안에 가게가 하나는 있게 한다(폐업이라 고르기에는 끼지 않는다)
  const base = { candidates, places: [...places, { ...place(0), id: 9999, status: '폐업' as const }], departure: HERE, preferences: ['food' as const], companion: 'solo' as const, duration: 'half_day' as const, weather, ...over };
  const ranked = over.ranked ?? scoreAndRankCandidates(candidates, base.preferences, base.companion, base.duration, weather, base.feeling, base.visitDay);
  return selectWithFoodPlaces({ ...base, ranked }, NOW);
};
const foods = (list: ScoredSpot[]) => list.filter(s => s.contentTypeId === 39).map(s => s.contentId);
beforeEach(() => { serial = 1; });

describe('표 읽기', () => {
  beforeEach(() => { vi.resetModules(); Object.assign(db, { rows: [], cap: 1000, error: null, calls: 0 }); vi.spyOn(console, 'warn').mockReset().mockImplementation(() => {}); });
  const load = async () => (await import('@/lib/food-places')).loadFoodPlaces;

  it.each([1000, 500])('한 번에 %i행만 주는 서버에서도 4,291행을 폐업까지 다 읽고, 두 번째는 다시 읽지 않는다', async cap => {
    db.cap = cap;
    db.rows = Array.from({ length: 4291 }, (_, i) => ({ id: i + 1, status: i % 33 === 0 ? '폐업' : '영업 중' }));
    const loadFoodPlaces = await load();
    const rows = (await loadFoodPlaces())!;
    expect(new Set(rows.map(r => r.id)).size).toBe(4291);
    expect(rows.filter(r => r.status === '폐업')).toHaveLength(131);
    const calls = db.calls;
    await loadFoodPlaces();
    expect(db.calls).toBe(calls);
  });
  it('일부만 읽히면 쓰지 않는다', async () => {
    db.rows = Array.from({ length: 2500 }, (_, i) => ({ id: i + 1 }));
    const slice = db.rows.slice.bind(db.rows);
    db.rows.slice = (from = 0, to?: number) => slice(from, from === 2000 ? 2100 : to);
    expect(await (await load())()).toBeNull();
  });
  it('표가 없거나 비면 null 이고 로그를 남긴다. 실패는 기억하지 않아 다음 요청이 다시 읽는다', async () => {
    const loadFoodPlaces = await load();
    db.error = { message: 'relation "wk_food_places" does not exist' };
    expect(await loadFoodPlaces()).toBeNull();
    db.error = null;
    expect(await loadFoodPlaces()).toBeNull();
    expect(console.warn).toHaveBeenCalledTimes(2);
    db.rows = [{ id: 1 }];
    expect(await loadFoodPlaces()).toHaveLength(1);
  });
});

describe('동작구와 관계없는 코스', () => {
  it('출발지와 후보가 모두 다른 지역이면 표를 읽지 않는다', () => {
    expect(mayUseFoodPlaces({ lat: 37.7519, lng: 128.8761 }, [spot('a', 39, 0, { addr1: '강원특별자치도 강릉시' })])).toBe(false);
    expect(mayUseFoodPlaces(HERE, [])).toBe(true);
    expect(mayUseFoodPlaces({ lat: 37.57, lng: 126.98 }, [spot('a', 39, 0, { addr1: '서울특별시 동작구 노량진로 1' })])).toBe(true);
  });
  it('지금 방식으로 고른 목록에 동작구가 없으면 그 목록을 그대로 돌려준다', () => {
    const far = { lat: 37.57, lng: 126.98 };
    const candidates = [...sights, spot('f1', 39, 7), spot('f2', 39, 7.2), spot('f3', 39, 7.1, { addr1: '서울특별시 동작구 노량진로 1' })];
    const ranked = [sights[0], candidates[6]];
    const out = select(candidates, [place(0)], { departure: far, ranked });
    expect(out.candidates).toBe(ranked);
    // 보완용 목록에서만, DB 로 확인되지 않은 동작구 식당을 뺀다
    expect(foods(out.repairCandidates)).toEqual(['f1', 'f2']);
  });
});

describe('거르기', () => {
  it('폐업 · 휴업 · 후보 · 업종 모름 · 좌표 없음 · 3km 밖은 쓰지 않는다', () => {
    const ok = place(0.3);
    const bad = [place(0.1, { status: '폐업' }), place(0.1, { status: '휴업' }), place(0.1, { status: '후보' }), place(0.1, { spot_role: null }), place(0.1, { lat: null, lng: null }), place(4.7)];
    const out = select(sights, [...bad, ok]);
    expect(foods([...out.candidates, ...out.repairCandidates])).toEqual([`db:${ok.id}`, `db:${ok.id}`]);
  });
  it('미확인은 영업 중이 하나도 없을 때만 쓴다', () => {
    const unsure = place(0.1, { status: '미확인', last_checked_on: null }), open = place(2.5);
    expect(foods(select(sights, [unsure, open]).repairCandidates)).toEqual([`db:${open.id}`]);
    expect(foods(select(sights, [unsure]).candidates)).toEqual([`db:${unsure.id}`]);
  });
  it('DB 가 폐업이면 같은 가게인 공사 후보도 뺀다. 같은 자리에 다시 낸 가게가 있으면 그쪽을 본다', () => {
    const f = spot('t1', 39, 0.1, { title: '상도 식당(본점)', addr1: '서울특별시 동작구 상도로 1' });
    const closed = place(0.12, { name: '상도식당', status: '폐업' });
    expect(matchTourFoods([f], [closed]).closed).toHaveLength(1);
    expect(matchTourFoods([f], [closed, place(0.12, { name: '상도식당' })]).usable[0].db?.status).toBe('영업 중');
    expect(matchTourFoods([f], [place(0.3, { name: '상도식당' })]).onlyTour).toHaveLength(1);        // 200m 떨어지면 다른 가게
    expect(matchTourFoods([f], [place(2, { tour_content_id: 't1' })]).usable[0].db).toBeTruthy();     // 공사 번호가 있으면 그것이 먼저
  });
  it('동작구인데 공사에만 있는 곳은 DB 후보가 없는 역할에서만 쓰고, 동작구 밖 공사 후보는 함께 비교한다', () => {
    const inside = spot('in', 39, 0.1, { addr1: '서울특별시 동작구 상도로 9' }), outside = spot('out', 39, 0.1);
    const cafe = spot('cafe', 39, 0.1, { cat3: 'A05020900', addr1: '서울특별시 동작구 상도로 9' });
    const shop = place(0.3);
    const ids = foods(select([...sights, inside, outside, cafe], [shop]).repairCandidates);
    expect(ids).toEqual(expect.arrayContaining(['out', 'cafe', `db:${shop.id}`]));
    expect(ids).not.toContain('in');
  });
  it('쉬는 날이거나 식사 시간에 닫으면 뺀다. 모르면 남긴다', () => {
    const list = [spot('sat', 39, 0.1, { closedWeekdays: [6] }), spot('night', 39, 0.1, { usetime: '18:00~23:00' }), spot('ok', 39, 0.1, { usetime: '11:00~21:00' }), spot('unknown', 39, 0.1)];
    expect(foods(select([...sights, ...list], [place(0.4)]).repairCandidates).sort()).toEqual(['db:1', 'ok', 'unknown']);
  });
  it('3km 안에 아무 곳도 없으면 그 역할은 지금 방식의 공사 후보를 쓴다', () => {
    const far = spot('far', 39, 8);
    expect(foods(select([...sights, far], [place(0.1, { spot_role: null })]).candidates)).toContain('far');
  });
});

describe('점수와 뽑기', () => {
  const order = (places: FoodPlace[], over: Partial<SelectInput> = {}) => foods(select([sights[0]], places, over).repairCandidates);
  it('가까운 곳이 먼저다. 이름에 「맛집」이 있어도 앞서지 않는다', () => {
    const near = place(0.8), named = place(1.2, { name: '맛집카페거리' });
    expect(order([named, near], { feeling: 'foodie', companion: 'friends' })).toEqual([`db:${near.id}`, `db:${named.id}`]);
  });
  it('인허가 6개월 안이면 +8, 여러 지정이 겹쳐도 12까지다', () => {
    const plain = place(1.2), fresh = place(1.5, { licensed_on: '2026-09-10' });   // 0.3km = 4.8점
    expect(order([plain, fresh])[0]).toBe(`db:${fresh.id}`);
    const all = place(2.1, { licensed_on: '2026-09-10', attributes: { good_price: { value: 'true' }, food_safety_grade: { value: 'true' } } }); // 0.9km = 14.4점
    expect(order([plain, all])[0]).toBe(`db:${plain.id}`);
    expect(order([plain, place(1.5, { licensed_on: '2026-06-01' })])[0]).toBe(`db:${plain.id}`);
    expect(order([plain, place(1.5, { attributes: { good_price: { value: 'true', validTo: '2026-12-31' } } })])[0]).toBe(`db:${plain.id}`);
  });
  it('동점이면 확인일이 최근인 곳, 그다음 번호가 작은 곳이다', () => {
    const a = place(0.1), b = place(0.2), c = place(0.3, { last_checked_on: '2026-12-01' });
    expect(order([b, c, a])).toEqual([c, a, b].map(p => `db:${p.id}`));
  });
  it('음식점을 여러 곳 보낼 때 기준점과 업종이 겹치지 않는 곳을 먼저 고르고, 자기 슬롯을 넘지 않는다', () => {
    const places = [place(0.2), place(0.21), place(0.22, { category: '중국집' }), place(1.4), ...Array.from({ length: 30 }, () => place(0.25)), ...Array.from({ length: 5 }, () => place(0.2, { spot_role: 'cafe', category: '카페' }))];
    const out = select(sights, places, { duration: 'full_day' });
    const picked = out.candidates.filter(s => s.contentTypeId === 39);
    expect(picked.filter(s => s.role === 'restaurant')).toHaveLength(3);
    expect(picked.filter(s => s.role === 'cafe')).toHaveLength(2);
    expect(picked.map(s => s.db!.id)).toEqual(expect.arrayContaining([3, 4]));     // 중국집, 그리고 1.4km 쪽
    expect(foods(out.repairCandidates).length).toBe(25);                          // 음식점 20 + 카페 5
    expect(out.candidates.filter(s => s.contentTypeId !== 39)).toHaveLength(5);
  });
});

describe('추천 이유', () => {
  const from = { name: '보라매공원', ...HERE };
  const reasons = (over: Partial<FoodPlace>, extra: Partial<ScoredSpot> = {}, companion: 'solo' | 'family' = 'solo') =>
    toDbPlace({ ...spot('db:1', 39, 0.4, extra), db: place(0.4, over) }, from, { companion, dates: ['2027-01-02'] }).reasons;
  it('위에서부터 최대 2개이고 근거가 없으면 거리와 업종만 말한다', () => {
    expect(reasons({})).toEqual(['보라매공원에서 직선으로 약 400m 거리예요.', '상가정보에 백반/한정식으로 등록된 곳이에요.']);
    expect(reasons({ attributes: { main_dish: { value: '삼겹살 외' } }, licensed_on: '2026-09-10' })).toEqual(['대표 메뉴에 삼겹살이 있어요.', '2026년 9월에 인허가를 받은 곳이에요.']);
    expect(reasons({ attributes: { main_dish: { value: '칼국수' }, good_price: { value: 'true' } } }, { facilities: { kidsFacility: true } }, 'family')).toEqual(['키즈시설이 있다고 안내된 곳이에요.', '대표 메뉴에 칼국수가 있어요.']);
  });
  it('깨진 메뉴와 「기타」 업종은 쓰지 않고, 인허가에서 온 업종을 상가정보라고 하지 않는다', () => {
    expect(reasons({ attributes: { main_dish: { value: '순대국?소머리국밥' } }, category: '기타 휴게음식점' })).toEqual(['보라매공원에서 직선으로 약 400m 거리예요.']);
    expect(reasons({ category: '분식', source_name: '서울 동작구 일반음식점 인허가' })[1]).toBe('인허가 정보에 분식으로 등록된 곳이에요.');
    expect(reasons({ category: '카페' })[1]).toBe('상가정보에 카페로 등록된 곳이에요.');
  });
  it('업종은 이유와 별개로 항상 싣고, 모르면 비운다', () => {
    const category = (over: Partial<FoodPlace>) => toDbPlace({ ...spot('db:1', 39, 0.4), db: place(0.4, over) }, from, { dates: ['2027-01-02'] }).category;
    expect(category({ attributes: { main_dish: { value: '삼겹살' } }, licensed_on: '2026-09-10' })).toBe('백반/한정식');
    expect(category({ category: '기타 휴게음식점' })).toBeUndefined();
    expect(category({ category: null })).toBeUndefined();
  });
  it('순서가 바뀌면 거리 문장을 새 앞 장소로 고친다', () => {
    const stop = (id: string, km: number, dbPlace?: CourseStop['dbPlace']): CourseStop => ({ order: 1, contentId: id, title: id, timeStart: '10:00', durationMin: 60, description: '옛 설명', tip: '', latitude: HERE.lat + km * KM, longitude: HERE.lng, isFestival: false, dbPlace });
    const value = { id: 1, sourceName: 's', sourceDate: '2026-09-30', reasons: ['옛 곳에서 직선으로 약 1.2km 거리예요.', '상가정보에 카페로 등록된 곳이에요.'] };
    const { stops } = recalcRoute([stop('공원', 0), stop('db:1', 0.5, value)], HERE);
    expect(stops[1].dbPlace!.reasons[0]).toBe('공원에서 직선으로 약 500m 거리예요.');
    expect(stops[1].description).toContain('공원에서');
    expect(refreshDistanceReasons([stop('db:1', 0.5, value)], HERE)[0].dbPlace!.reasons[0]).toBe('출발지에서 직선으로 약 500m 거리예요.');
    expect(refreshDistanceReasons([stop('db:1', 0.5, value)])[0].dbPlace!.reasons).toHaveLength(1);
  });
});

describe('코스에 붙는 값', () => {
  const build = (duration: 'half_day' | 'full_day' = 'full_day') => {
    const matched = spot('t1', 39, 0.1, { title: '상도식당', addr1: '서울특별시 동작구 상도로 1', firstImage: 'https://example.com/a.jpg', usetime: '11:00~21:00', overview: '공사 소개' });
    const places = [place(0.1, { name: '상도식당' }), ...[0.4, 0.9, 1.3].map(km => place(km)), place(0.6, { name: '스타벅스', spot_role: 'cafe', category: '카페' }), place(1.1, { name: '빽다방', spot_role: 'cafe', category: '카페' })];
    const { candidates, repairCandidates } = select([...sights, matched], places, { duration });
    return { departure: { name: '현재 위치', ...HERE }, duration, companion: 'solo', preferences: ['food'], candidates, repairCandidates, festivals: [], stays: [], weather } as CourseGenerationInput;
  };
  it('DB 에만 있는 가게는 출처가 placedb 이고 문장은 틀뿐이다. 공사에도 있으면 공사 번호와 사진을 쓴다', () => {
    const input = build();
    const raw = generateFallbackCourse(input.candidates, input.duration, input.departure);
    raw.stops.forEach(s => Object.assign(s, { description: '현지인이 줄 서는 맛집', hook: '숨은 맛집', whyNow: '인기', tip: '유명', dbPlace: { id: 999 } }));
    const course = finalizeCourse(raw, input, NOW);
    const meals = course.stops.filter(s => s.contentTypeId === '39');
    expect(meals.length).toBeGreaterThanOrEqual(3);
    for (const s of meals) {
      expect(s.dbPlace).toMatchObject({ sourceDate: '2026-09-30', lastCheckedOn: '2026-09-30', area: '동작구' });
      expect(s.dbPlace!.reasons.length).toBeGreaterThan(0);
      if (s.contentId === 't1') expect(s).toMatchObject({ source: 'tourapi', imageUrl: 'https://example.com/a.jpg' });
      else {
        expect(s).toMatchObject({ source: 'placedb', hoursStatus: 'unknown', tip: '', description: s.dbPlace!.reasons.join(' ') });
        expect(s.hook ?? s.whyNow).toBeUndefined();
        expect(JSON.stringify(s)).not.toMatch(/맛있|맛집|인기|유명|현지인|숨은|핫플|줄 서는|검증된/);
      }
    }
    expect(meals.some(s => s.contentId === 't1')).toBe(true);
    expect(meals.filter(s => getRole(s) === 'cafe')).toHaveLength(1);
    for (const s of course.stops.filter(x => x.contentTypeId !== '39')) expect(s.dbPlace).toBeUndefined();
  });
  it('빠진 식사를 DB 가게로 채우면 관광정보라고 말하지 않는다', () => {
    const input = build();
    const only = { ...input, candidates: input.candidates.filter(s => s.contentTypeId !== 39), repairCandidates: input.repairCandidates!.filter(s => s.contentId !== 't1') };
    const raw = generateFallbackCourse(only.candidates.slice(0, 3), 'full_day', input.departure);
    const course = finalizeCourse(raw, only, NOW);
    expect(course.verification!.warnings.join()).toContain('상가·인허가 정보의 음식점으로 보완');
    expect(course.verification!.warnings.join()).not.toContain('관광정보의 음식점');
  });
  it('AI 에는 업종과 운영시간 미확인을 알리고, 공사 상세는 부르지 않는다', async () => {
    const message = buildUserMessage(build());
    expect(message).toMatch(/\[db:\d+\].*업종: .*운영시간 미확인/);
    expect(message).toContain('지어내지 마세요');
    tour.intro.mockResolvedValue({});
    await enrichWithFacilities([spot('db:1', 39, 0), spot('t9', 39, 0)]);
    expect(tour.intro.mock.calls.map(c => c[0].contentId)).toEqual(['t9']);
  });
  it('장소 DB 가 정한 카페는 이름에 「카페」가 없어도 카페이고, 기존 가게의 판정은 그대로다', () => {
    const base = { contentTypeId: '39', isFestival: false, title: '스타벅스', description: '' };
    expect(getRole({ ...base, role: 'cafe' })).toBe('food');
    expect(getRole({ ...base, role: 'cafe', dbPlace: { id: 1, sourceName: '', sourceDate: '', reasons: [] } })).toBe('cafe');
  });
});

describe('장소 바꾸기', () => {
  const target = { order: 1, contentId: 'db:1', title: '지금 식당', timeStart: '12:00', durationMin: 60, description: '', tip: '', latitude: HERE.lat, longitude: HERE.lng, isFestival: false, role: 'restaurant',
    dbPlace: { id: 1, sourceName: '', sourceDate: '', reasons: [] } } as CourseStop;
  const item = (id: string, title: string, km: number, addr1: string) => ({ contentid: id, contenttypeid: '39', title, addr1, cat1: 'A05', cat2: 'A0502', cat3: 'A05020100', mapx: String(HERE.lng), mapy: String(HERE.lat + km * KM), firstimage: '' });
  beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}); tour.intro.mockReset(); });

  it('같은 거르기를 쓰고, 지금 가게를 다른 번호로 다시 내놓지 않는다', async () => {
    const places = [place(0, { name: '지금식당' }), place(0.2, { name: '문닫은집', status: '폐업' }), place(0.3), place(0.4, { spot_role: 'cafe' })];
    Object.assign(db, { rows: places, cap: 1000, error: null });
    tour.list.mockResolvedValue([item('t1', '지금 식당', 0, '서울특별시 동작구'), item('t2', '문닫은집', 0.2, '서울특별시 동작구'), item('t3', '용산집', 1, '서울특별시 용산구')]);
    const out = await findAlternatives(target, stopIds([target]), { companion: 'solo', visitDates: ['2027-01-02'] });
    expect(out.map(a => a.contentId)).toEqual(['db:3', 't3']);
    expect(out[0].dbPlace!.reasons[0]).toBe('지금 식당에서 직선으로 약 300m 거리예요.');
    const next = await applyReplacement(target, out[0]);
    expect(next).toMatchObject({ source: 'placedb', contentId: 'db:3', dbPlace: { id: 3 } });
    expect(tour.intro).not.toHaveBeenCalled();
    expect(await applyReplacement(target, out[1])).toMatchObject({ source: 'tourapi', dbPlace: undefined });
  });
  it('동작구 밖의 자리는 지금처럼 가까운 순서다', () => {
    expect(alternativeFoods([], 'restaurant', { lat: 37.57, lng: 126.98 }, [place(0)], new Set(), { duration: 'full_day', dates: ['2027-01-02'] })).toBeNull();
  });
});
