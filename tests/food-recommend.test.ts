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

import { alternativeFoods, matchTourFoods, mayUseFoodPlaces, PICK_RATIO, refreshDistanceReasons, reseatFoods, selectWithFoodPlaces, toDbPlace, type SelectInput, type Trip } from '@/lib/food-recommend';
import type { FoodPlace } from '@/lib/food-places';
import { finalizeCourse } from '@/lib/course-quality';
import { applyReplacement, findAlternatives, recalcRoute, stopIds } from '@/lib/course-edit';
import { buildUserMessage, enrichWithFacilities, generateFallbackCourse, scoreAndRankCandidates, type CourseGenerationInput, type ScoredSpot } from '@/lib/weekend-ai';
import { getRole } from '@/lib/course-role';
import type { CourseData, CourseStop, Feeling, Preference, WeekendWeather } from '@/lib/weekend-types';

const NOW = new Date('2026-12-28T03:00:00Z');           // 방문일은 2027-01-02(토)
const HERE = { lat: 37.5, lng: 126.95 };
const KM = 1 / 111.195;                                  // 위도 1km
const weather = { saturday: { pop: 0, summary: '맑음' }, sunday: { pop: 0, summary: '맑음' }, recommendation: '', unavailable: true } as unknown as WeekendWeather;
let serial = 1;
const place = (km: number, over: Partial<FoodPlace> = {}): FoodPlace => ({
  id: serial++, name: `가게${serial}`, address: '서울특별시 동작구 상도로 1', lat: HERE.lat + km * KM, lng: HERE.lng, spot_role: 'restaurant', status: '영업 중',
  last_checked_on: '2026-09-30', category: '백반/한정식', source_name: '소상공인시장진흥공단 상가(상권)정보', source_attribution: '출처: 소상공인시장진흥공단', source_as_of: '2026-09-30',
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
// 조건만 다른 씨앗 192개. 가게와 거리는 그대로다
const FEELINGS: (Feeling | undefined)[] = [undefined, 'tired', 'romantic', 'healing', 'foodie', 'excited'];
const PREFS: Preference[] = ['nature', 'food', 'culture', 'cafe', 'photo'];
const SEEDS = FEELINGS.flatMap(feeling => Array.from({ length: 32 }, (_, bits) => ({ feeling, preferences: PREFS.filter((_p, k) => bits & (1 << k)) })));
const PICK = { emochu_pick: { value: '고름', validFrom: '2026-12-28' } };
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
    const near = place(0.8), named = place(1.6, { name: '맛집카페거리' });
    expect(order([named, near], { feeling: 'foodie', companion: 'friends' })).toEqual([`db:${near.id}`, `db:${named.id}`]);
  });
  const firsts = (places: FoodPlace[]) => SEEDS.map(seed => order(places, seed)[0]);
  it('인허가일과 지정은 점수를 바꾸지 않는다. 지정은 뽑힐 몫만 두 배로 키우고, 인허가일은 몫도 그대로다', () => {
    const plain = place(1.15), known = place(1.7, { licensed_on: '2026-09-10', attributes: { good_price: { value: 'true' }, food_safety_grade: { value: 'true' } } });
    expect(firsts([plain, known]).every(id => id === `db:${plain.id}`)).toBe(true);                      // 가까운 구간 밖이면 지정이 있어도 뒤다
    const wins = (over: Partial<FoodPlace>) => { serial = 1; const a = place(0.1), b = place(0.2, over); return firsts([a, b]).filter(id => id === `db:${b.id}`).length / SEEDS.length; };
    expect(wins({ attributes: { good_price: { value: 'true' } } })).toBeGreaterThan(0.58);                // 기대값 2/3
    expect(wins({ attributes: { good_price: { value: 'true' } } })).toBeLessThan(0.75);
    expect(wins({ licensed_on: '2026-09-10' })).toBe(wins({}));
    expect(wins({ attributes: { good_price: { value: 'true', validTo: '2026-12-31' } } })).toBe(wins({})); // 끝난 지정
  });
  it('가까운 가게끼리는 추첨이다. 조건이 같으면 순서가 언제나 같고, 방문일이나 코스 종류가 바뀌면 달라진다', () => {
    const places = Array.from({ length: 12 }, (_, i) => place(0.02 * i));
    expect(order(places)).toEqual(order([...places].reverse()));
    expect(order(places, { visitDay: 'sun' })).not.toEqual(order(places));
    expect(order(places, { variant: 'b' })).not.toEqual(order(places));
    expect(order(places, { preferences: ['food', 'cafe'] })).toEqual(order(places, { preferences: ['cafe', 'food'] }));
    expect(new Set(firsts(places)).size).toBe(12);
  });
  it('음식점을 여러 곳 보낼 때 기준점과 업종이 겹치지 않는 곳을 먼저 고르고, 자기 슬롯을 넘지 않는다', () => {
    const places = [place(0.2), place(0.21), place(0.22, { category: '중국집' }), place(1.4), ...Array.from({ length: 30 }, () => place(0.25)), ...Array.from({ length: 5 }, () => place(0.2, { spot_role: 'cafe', category: '카페' }))];
    const out = select(sights, places, { duration: 'full_day' });
    const picked = out.candidates.filter(s => s.contentTypeId === 39);
    expect(picked.filter(s => s.role === 'restaurant')).toHaveLength(3);
    expect(picked.filter(s => s.role === 'cafe')).toHaveLength(2);
    expect(picked.map(s => s.db!.id)).toEqual(expect.arrayContaining([3, 4]));     // 중국집, 그리고 1.4km 쪽
    expect(out.foodPool).toHaveLength(39);                                        // 거르기를 통과한 DB 가게 전체
    expect(foods(out.repairCandidates).length).toBe(25);                          // 음식점 20 + 카페 5
    expect(out.candidates.filter(s => s.contentTypeId !== 39)).toHaveLength(5);
  });
});

describe('추천 이유', () => {
  const reasons = (over: Partial<FoodPlace>, extra: Partial<ScoredSpot> = {}, companion: 'solo' | 'family' = 'solo') =>
    toDbPlace({ ...spot('db:1', 39, 0.4, extra), db: place(0.4, over) }, { companion, dates: ['2027-01-02'] }).reasons;
  it('위에서부터 최대 2개이고 거리는 말하지 않는다', () => {
    expect(reasons({})).toEqual(['상가정보에 백반/한정식으로 등록된 곳이에요.']);
    expect(reasons({ attributes: { ...PICK, main_dish: { value: '칼국수' } }, licensed_on: '2026-09-10' })).toEqual(['이모추가 직접 고른 곳이에요.', '대표 메뉴에 칼국수가 있어요.']);
    expect(reasons({ attributes: { emochu_pick: { value: '모름' } } })).toHaveLength(1);
    expect(reasons({ attributes: { main_dish: { value: '삼겹살 외' } }, licensed_on: '2026-09-10' })).toEqual(['대표 메뉴에 삼겹살이 있어요.', '2026년 9월에 인허가를 받은 곳이에요.']);
    expect(reasons({ attributes: { main_dish: { value: '칼국수' }, good_price: { value: 'true' } } }, { facilities: { kidsFacility: true } }, 'family')).toEqual(['키즈시설이 있다고 안내된 곳이에요.', '대표 메뉴에 칼국수가 있어요.']);
  });
  it('깨진 메뉴는 쓰지 않고 「기타」는 음식 종류가 있을 때만 떼고 쓴다. 이유가 비는 가게는 없고, 인허가에서 온 업종을 상가정보라고 하지 않는다', () => {
    expect(reasons({ attributes: { main_dish: { value: '순대국?소머리국밥' } }, category: '기타 휴게음식점' })).toEqual(['상가정보에 있는 음식점이에요.']);
    expect(reasons({ category: null, source_name: '서울 동작구 휴게음식점 인허가' }, { role: 'cafe' })).toEqual(['인허가 정보에 있는 카페예요.']);
    expect(reasons({ category: '기타 한식 음식점' })).toEqual(['상가정보에 한식 음식점으로 등록된 곳이에요.']);
    expect(reasons({ category: '분식', source_name: '서울 동작구 일반음식점 인허가' })[0]).toBe('인허가 정보에 분식으로 등록된 곳이에요.');
    expect(reasons({ category: '카페' })[0]).toBe('상가정보에 카페로 등록된 곳이에요.');
  });
  it('거리 문장은 첫 자리이고 출발지에서 1km 안이고 이유가 하나일 때만 있다. 순서가 바뀌면 다시 정한다', () => {
    const stop = (id: string, km: number, dbPlace?: CourseStop['dbPlace']): CourseStop => ({ order: 1, contentId: id, title: id, timeStart: '10:00', durationMin: 60, description: '옛 설명', tip: '', latitude: HERE.lat + km * KM, longitude: HERE.lng, isFestival: false, dbPlace });
    const value = { id: 1, sourceName: 's', sourceDate: '2026-09-30', reasons: ['옛 곳에서 직선으로 약 1.2km 거리예요.', '상가정보에 카페로 등록된 곳이에요.'] };
    const category = '상가정보에 카페로 등록된 곳이에요.';
    const reasonsAt = (list: CourseStop[], from?: typeof HERE) => recalcRoute(list, from).stops.find(s => s.dbPlace)!;
    expect(reasonsAt([stop('공원', 0), stop('db:1', 0.5, value)], HERE)).toMatchObject({ dbPlace: { reasons: [category] }, description: category });
    expect(reasonsAt([stop('db:1', 0.5, value), stop('공원', 0)], HERE).dbPlace!.reasons).toEqual([category, '출발지에서 직선으로 약 500m 거리예요.']);
    expect(reasonsAt([stop('db:1', 1.2, value)], HERE).dbPlace!.reasons).toEqual([category]);
    expect(refreshDistanceReasons([stop('db:1', 0.5, value)])[0].dbPlace!.reasons).toEqual([category]);
    expect(reasonsAt([stop('db:1', 0.5, { ...value, reasons: ['대표 메뉴에 국수가 있어요.', category] })], HERE).dbPlace!.reasons).toHaveLength(2);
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

describe('자리 다시 고르기', () => {
  const trip: Trip = { companion: 'solo', duration: 'full_day', dates: ['2027-01-02'], preferences: ['food'], variant: 'a' };
  const pool = (places: FoodPlace[]) => select(sights, places, { duration: 'full_day' }).foodPool;
  const stop = (s: ScoredSpot, timeStart: string, over: Partial<CourseStop> = {}): CourseStop => ({ order: 0, day: 1, contentId: s.contentId, title: s.title, timeStart, durationMin: 60, description: 'AI 가 쓴 글', tip: '',
    latitude: s.latitude, longitude: s.longitude, isFestival: false, role: s.role ?? 'attraction', source: s.db ? 'placedb' : 'tourapi', ...over });
  const at = (foodPool: ScoredSpot[], id: number) => foodPool.find(s => s.db!.id === id)!;
  // s5(-1.5km) → 식당 → s1(0.2km). 식당은 s4(1.5km) 옆이라 앞 장소에서 3km 떨어져 있다
  const build = (places: FoodPlace[], seated: number, title = '토요일 산책') => {
    const { candidates, repairCandidates, foodPool } = select(sights, places, { duration: 'full_day' });
    const course: CourseData = { title, summary: '느긋하게 걷는 하루', storyArc: '아침부터 저녁까지', tip: '물을 챙기세요', totalDistanceKm: 0, generationMode: 'ai',
      stops: [stop(sights[5], '10:00'), stop(at(foodPool, seated), '12:00'), stop(sights[0], '14:00', { description: '강변 전망' }), stop(at(foodPool, 90), '15:10'), stop(sights[1], '16:20', { durationMin: 30 })] };
    const input = { departure: { name: '현재 위치', ...HERE }, duration: 'full_day', companion: 'solo', preferences: ['food'], candidates: [...candidates, at(foodPool, seated), at(foodPool, 90)], repairCandidates, foodPool, variant: 'a', festivals: [], stays: [], weather } as CourseGenerationInput;
    return { course, input };
  };
  const cafe = () => place(0.25, { id: 90, name: '물가찻집', spot_role: 'cafe', category: '카페' });
  const far = (name = '먼집식당') => place(1.5, { id: 50, name });

  it('앞 장소에서 먼 DB 가게가 가까운 곳으로 바뀐다. 두 번 만들어도 같은 가게다. 공사 식당은 그대로다', () => {
    const places = [far(), cafe(), ...Array.from({ length: 12 }, (_, i) => place(-1.4 + i * 0.01, { id: 10 + i })), place(1.45, { id: 60 }), place(0.3, { id: 61, category: '분식' })];
    const run = () => { const { course, input } = build(places, 50); return finalizeCourse(course, input, NOW); };
    const out = run();
    const seat = out.stops[1];
    expect(seat.dbPlace!.id).toBeGreaterThanOrEqual(10);
    expect(seat.dbPlace!.id).toBeLessThan(22);
    expect(seat).toMatchObject({ timeStart: '12:00', source: 'placedb', role: 'restaurant', description: seat.dbPlace!.reasons.join(' ') });
    expect(out.stops[3].contentId).toBe('db:90');                                   // 가까운 카페는 그대로
    expect(run().stops.map(s => s.contentId)).toEqual(out.stops.map(s => s.contentId));
    const foodPool = pool(places), tour = stop({ ...at(foodPool, 50), contentId: 't50' }, '12:00');
    expect(reseatFoods([stop(sights[5], '10:00'), tour], foodPool, HERE, trip, '')).toEqual([]);
  });
  it('1km 안에 한 곳도 없으면 가장 가까운 곳에서 300m 안을 쓴다', () => {
    const { course, input } = build([far(), cafe(), place(-0.3, { id: 10 }), place(0.1, { id: 11 })], 50);
    expect(finalizeCourse(course, input, NOW).stops[1].contentId).toBe('db:10');     // 앞 장소에서 1.2km. 1.6km 인 11번은 구간 밖
  });
  it('가게만 바뀌면 AI 가 쓴 요약과 다른 장소의 글이 남는다', () => {
    const { course, input } = build([far(), cafe(), place(-1.4, { id: 10 }), place(0.3, { id: 61 })], 50);
    // 하루 코스라 저녁을 보완하면 요약이 바뀐다. 여기서는 저녁까지 채워 둔 코스로 본다
    course.stops.push(stop(at(input.foodPool!, 61), '17:00'));
    input.candidates.push(at(input.foodPool!, 61));
    const out = finalizeCourse(course, input, NOW);
    expect(out.stops[1].contentId).toBe('db:10');
    expect(out).toMatchObject({ summary: '느긋하게 걷는 하루', storyArc: '아침부터 저녁까지', tip: '물을 챙기세요' });
    expect(out.stops[2].description).toBe('강변 전망');
  });
  it('사라진 가게의 이름이 든 글만 지우고, 제목에 이름이 있는 가게는 바꾸지 않는다', () => {
    const places = [far(), cafe(), place(-1.4, { id: 10 }), place(0.3, { id: 61 })];
    const named = build(places, 50);
    named.course.stops.push(stop(at(named.input.foodPool!, 61), '17:00'));
    named.input.candidates.push(at(named.input.foodPool!, 61));
    Object.assign(named.course, { summary: '먼집식당에서 점심을 먹는 하루' });
    named.course.stops[2].description = '먼집식당에서 걸어와요';
    const out = finalizeCourse(named.course, named.input, NOW);
    expect(out.summary).not.toContain('먼집식당');
    expect(out).toMatchObject({ storyArc: '아침부터 저녁까지', tip: '물을 챙기세요' });
    expect(out.stops[2].description).toBe('');
    const titled = build(places, 50, '먼집식당에서 시작하는 토요일');
    expect(finalizeCourse(titled.course, titled.input, NOW).stops[1].contentId).toBe('db:50');
  });
  it.each(['만나', '만 나'])('두 글자 이하 이름(%s)은 글에서 찾지 않는다. 제목에 같은 글자가 있어도 바꾸고 글도 지우지 않는다', (name) => {
    const { course, input } = build([far(name), cafe(), place(-1.4, { id: 10 }), place(0.3, { id: 61 })], 50, `강변에서 ${name}는 토요일`);
    course.stops.push(stop(at(input.foodPool!, 61), '17:00'));
    input.candidates.push(at(input.foodPool!, 61));
    course.summary = `강변에서 ${name}는 하루`;
    course.stops[2].description = `노을과 ${name}요`;
    const out = finalizeCourse(course, input, NOW);
    expect(out.stops[1].contentId).toBe('db:10');
    expect(out.summary).toBe(`강변에서 ${name}는 하루`);
    expect(out.stops[2].description).toBe(`노을과 ${name}요`);
  });
  it('보완해 넣은 식사의 가게가 바뀌어도 보완 안내와 기록이 남는다', () => {
    const { course, input } = build([far(), cafe(), ...Array.from({ length: 12 }, (_, i) => place(-1.4 + i * 0.01, { id: 10 + i }))], 50);
    course.stops.splice(1, 1);                                                       // 점심이 빠진 코스
    input.repairCandidates = [...sights, at(input.foodPool!, 50)];                    // 보완은 먼 가게로만 할 수 있다
    input.candidates = input.candidates.filter(s => s.contentTypeId !== 39 || s.contentId === 'db:90');
    const out = finalizeCourse(course, input, NOW);
    const added = out.verification!.adjustments!.find(a => a.kind === 'meal_added')!;
    expect(added.contentId).not.toBe('db:50');
    expect(out.stops.some(s => s.contentId === added.contentId)).toBe(true);
    expect(out.verification!.warnings.join()).toContain('상가·인허가 정보의 음식점으로 보완');
  });
});

describe('업종 — 치킨은 저녁만, 피자는 뺀다', () => {
  const chicken = (km: number, over: Partial<FoodPlace> = {}) => place(km, { category: '치킨', ...over }), pizza = (km: number, over: Partial<FoodPlace> = {}) => place(km, { category: '피자', ...over });
  it('AI 후보와 보완용 목록에는 둘 다 없다. 자리 다시 고르기용 목록에는 치킨만 있다', () => {
    const list = [chicken(0.01), chicken(0.02, { category: '통닭(치킨)' }), pizza(0.03), place(0.5, { name: '피자치킨나라' })];
    const out = select(sights, list, { duration: 'full_day' });
    expect(new Set(foods([...out.candidates, ...out.repairCandidates]))).toEqual(new Set(['db:4']));      // 상호의 글자로는 거르지 않는다
    expect(foods(out.foodPool).sort()).toEqual(['db:1', 'db:2', 'db:4']);
  });
  it('공사 번호로 들어와도 묶인 DB 업종을 본다. 쓸 곳이 없어 공사 후보로 돌아갈 때도 같다', () => {
    const tour = spot('t1', 39, 0.1, { title: '상도피자', addr1: '서울특별시 동작구 상도로 1' });
    const out = select([...sights, tour], [pizza(0.1, { name: '상도피자' })]);
    expect(foods([...out.candidates, ...out.repairCandidates, ...out.foodPool])).toEqual([]);
  });
  it('목록에 있는 치킨집 · 피자집은 점심에도 후보다', () => {
    const list = [chicken(0.1, { attributes: PICK }), place(0.2)];
    const on = SEEDS.filter(seed => foods(select(sights, list, seed).candidates).includes('db:1'));
    expect(on.length).toBeGreaterThan(0);
    serial = 1;
    expect(foods(select(sights, [pizza(0.1, { attributes: PICK })]).candidates)).toEqual(['db:1']);
  });
  it.each([['16:59', 'db:2'], ['17:00', 'db:1']])('%s 자리를 다시 고르면 %s', (timeStart, expected) => {
    // 앞 장소 바로 옆은 치킨집뿐이고, 밥집은 구간 밖(가장 가까운 가게 + 300m 너머)이다
    const list = [chicken(-0.4), place(0.1), place(1.5), pizza(-0.5)];
    const { foodPool } = select(sights, list, { duration: 'full_day' });
    const here = foodPool.find(s => s.contentId === 'db:3')!;
    const base = { day: 1, durationMin: 60, description: '', tip: '', isFestival: false };
    const stops = [{ ...base, order: 1, contentId: 's5', title: '공원', timeStart: '14:00', latitude: sights[5].latitude, longitude: sights[5].longitude, role: 'attraction' },
      { ...base, order: 2, contentId: here.contentId, title: here.title, timeStart, latitude: here.latitude, longitude: here.longitude, role: 'restaurant' }] as CourseStop[];
    reseatFoods(stops, foodPool, HERE, { companion: 'solo', duration: 'full_day', dates: ['2027-01-02'] }, '');
    expect(stops[1].contentId).toBe(expected);
  });
  it('가게가 몰린 기준점과 드문 기준점이 함께 있어도, 드문 쪽 둘레의 10곳이 같은 점수를 받는다', () => {
    const dense = Array.from({ length: 30 }, (_, i) => place(0.005 * i)), sparse = Array.from({ length: 10 }, (_, i) => place(-2.4 - 0.09 * i));
    const lone = spot('lone', 12, -2.4);
    const { foodPool } = select([lone], [...dense, ...sparse]);
    const scores = foodPool.filter(s => s.latitude < HERE.lat - KM).map(s => s.score);
    expect(scores).toEqual(Array(10).fill(40));
  });
});

describe('직접 고른 목록 (가짜 값)', () => {
  const places = () => [...Array.from({ length: 30 }, (_, i) => place(0.01 * i)), ...Array.from({ length: 4 }, (_, i) => place(0.05 * i, { attributes: PICK })), ...Array.from({ length: 6 }, (_, i) => place(0.05 * i, { spot_role: 'cafe', category: '카페', ...(i < 2 ? { attributes: PICK } : {}) }))];
  const picks = (list: { db?: FoodPlace }[]) => new Set(list.flatMap(s => s.db?.attributes.emochu_pick ? [s.db.id] : [])).size;
  const course = (list: FoodPlace[], over: Partial<SelectInput>) => {
    const picked = select(sights, list, { duration: 'full_day', ...over });
    const input = { departure: { name: '현재 위치', ...HERE }, duration: 'full_day', companion: 'solo', preferences: ['food'], ...over, ...picked, festivals: [], stays: [], weather } as unknown as CourseGenerationInput;
    const out = finalizeCourse(generateFallbackCourse(picked.candidates, 'full_day', HERE), input, NOW);
    return { picked, count: out.stops.filter(s => s.dbPlace?.reasons.includes('이모추가 직접 고른 곳이에요.')).length };
  };
  it('어떤 조건에서도 코스와 후보에 최대 1곳이고, 켜진 절반에서만 앞세운다', () => {
    const list = places(), runs = SEEDS.map(seed => course(list, seed));
    expect(Math.max(...runs.map(r => r.count))).toBe(1);
    expect(Math.max(...runs.map(r => picks([...r.picked.candidates, ...r.picked.repairCandidates])))).toBe(1);
    // 가게 하나만 목록이고 나머지가 100곳이면 추첨으로는 거의 안 뽑힌다. 그래서 들어간 비율이 곧 켜진 비율이다
    const one = [...Array.from({ length: 100 }, (_, i) => place(0.002 * i)), place(0.1, { attributes: PICK })];
    const on = SEEDS.filter(seed => picks(select(sights, one, seed).candidates) === 1).length / SEEDS.length;
    expect(PICK_RATIO).toBe(0.5);
    expect(on).toBeGreaterThan(0.38);
    expect(on).toBeLessThan(0.62);
  });
  it('1km 밖이면 앞세우지 않고, 기간이 끝났으면 목록으로 치지 않는다', () => {
    const rest = Array.from({ length: 100 }, (_, i) => place(0.002 * i));
    const hits = (p: FoodPlace) => SEEDS.filter(seed => foods(select([sights[0]], [...rest, p], seed).candidates).includes(`db:${p.id}`)).length;
    expect(hits(place(2.9, { attributes: PICK }))).toBe(0);
    expect(hits(place(0.1, { attributes: { emochu_pick: { value: '고름', validTo: '2026-12-31' } } }))).toBeLessThan(SEEDS.length * 0.1);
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
    expect(out[0].dbPlace!.reasons.join()).not.toContain('직선으로');
    expect(out[0].detourKm).toBe(0.3);
    const next = await applyReplacement(target, out[0]);
    expect(next).toMatchObject({ source: 'placedb', contentId: 'db:3', dbPlace: { id: 3 } });
    expect(tour.intro).not.toHaveBeenCalled();
    expect(await applyReplacement(target, out[1])).toMatchObject({ source: 'tourapi', dbPlace: undefined });
  });
  it('1km 안의 직접 고른 가게 한 곳이 맨 앞이고 나머지는 가까운 순이다', () => {
    const places = [place(0.5), place(0.1), place(0.8, { attributes: PICK }), place(0.9, { attributes: PICK }), place(0.3)];
    const ids = (list: FoodPlace[]) => alternativeFoods([], 'restaurant', HERE, list, new Set(), { duration: 'full_day', dates: ['2027-01-02'] }, false)!.map(s => s.db!.id);
    expect(ids(places)).toEqual([3, 2, 5, 1, 4]);
    expect(ids([place(0.25), place(1.1, { attributes: PICK }), place(0.5)])).toEqual([6, 8, 7]);       // 1km 밖이면 앞세우지 않는다
  });
  it('치킨집은 저녁 자리에서만 보이고 피자집은 보이지 않는다. 공사 목록으로 돌아갈 때도 같다', async () => {
    const shops = [place(0.1, { name: '닭집', category: '치킨' }), place(0.2, { name: '피자집', category: '피자' }), place(0.3)];
    Object.assign(db, { rows: shops, cap: 1000, error: null });
    vi.resetModules();
    const { findAlternatives: find } = await import('@/lib/course-edit');
    const here = { ...target, contentId: 'x', dbPlace: undefined };
    const names = async (timeStart: string) => (await find({ ...here, timeStart }, ['x'], { companion: 'solo', visitDates: ['2027-01-02'] })).map(a => a.contentId);
    tour.list.mockResolvedValue([]);
    expect(await names('16:59')).toEqual(['db:3']);
    expect(await names('17:00')).toEqual(['db:1', 'db:3']);
    // 자리가 300m 밖이면 공사 목록을 쓴다. 묶인 업종은 거기서도 본다
    tour.list.mockResolvedValue([item('t1', '닭집', 0.1, '서울특별시 동작구'), item('t2', '피자집', 0.2, '서울특별시 동작구'), item('t3', '용산집', 1, '서울특별시 용산구')]);
    const far = async (timeStart: string) => (await find({ ...here, timeStart, latitude: HERE.lat + 1.2 * KM }, ['x'], { visitDates: ['2027-01-02'] })).map(a => a.contentId);
    expect(await far('12:00')).toEqual(['t3']);
    expect(await far('18:00')).toEqual(['t3', 't1']);
  });
  it('동작구 밖의 자리는 지금처럼 가까운 순서다', () => {
    expect(alternativeFoods([], 'restaurant', { lat: 37.57, lng: 126.98 }, [place(0)], new Set(), { duration: 'full_day', dates: ['2027-01-02'] }, false)).toBeNull();
  });
});
