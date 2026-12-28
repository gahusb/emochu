import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { FoodPlace } from '@/lib/food-places';

// 외부 연결 없이 라우트 전체를 지나간다. 공사 후보는 요청 좌표 둘레에 만들어 준다.
const mocks = vi.hoisted(() => ({ foods: vi.fn(), inputs: [] as unknown[], barrierFree: vi.fn(), detail: vi.fn(), area: '' }));
vi.mock('@/lib/food-places', () => ({ loadFoodPlaces: mocks.foods }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: () => ({ insert: () => ({ select: () => ({ single: async () => ({ data: { id: 'saved' }, error: null }) }) }) }) }) }));
vi.mock('@/lib/auth', () => ({ getCurrentUserId: async () => null }));
vi.mock('@/lib/course-lifecycle', () => ({ COURSE_TTL_DAYS: 30, sweepExpiredCourses: vi.fn() }));
vi.mock('@/lib/course-community', () => ({ fetchSuggestionsForLimitError: async () => [] }));
vi.mock('@/lib/usage-limit', () => ({ checkAndBumpUsage: async () => ({ allowed: true }), clientKeyFrom: () => 't', secondsUntilKstMidnight: () => 1, PER_CLIENT_DAILY: 5, GLOBAL_DAILY: 100 }));
vi.mock('@/lib/barrier-free-api', () => ({ fetchBarrierFree: mocks.barrierFree }));
vi.mock('@/lib/weather-api', () => ({ getWeekendForecast: async () => ({ saturday: { pop: 0, summary: '' }, sunday: { pop: 0, summary: '' }, recommendation: '', unavailable: true }) }));
vi.mock('@/lib/tour-api', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/tour-api')>(),
  locationBasedList: async ({ contentTypeId, mapX, mapY }: { contentTypeId: number; mapX: number; mapY: number }) => Array.from({ length: 8 }, (_, i) => ({
    contentid: `${contentTypeId}-${i}`, contenttypeid: String(contentTypeId), title: `원본${contentTypeId}-${i}`, addr1: mocks.area,
    mapy: String(mapY + (i % 3 - 1) * 0.004 * (i + 1)), mapx: String(mapX + (i % 2 ? 0.003 : -0.003) * i), cat1: contentTypeId === 39 ? 'A05' : 'A02', cat2: '', cat3: contentTypeId === 39 && i % 2 ? 'A05020900' : '', firstimage: '',
  })),
  searchFestival: async () => [], detailIntro: async () => ({}), detailCommon: mocks.detail, detailImage: mocks.detail,
}));
vi.mock('@/lib/weekend-ai', async importOriginal => {
  const real = await importOriginal<typeof import('@/lib/weekend-ai')>();
  return { ...real, generateCourse: async (input: import('@/lib/weekend-ai').CourseGenerationInput) => {
    mocks.inputs.push({ prompt: real.buildUserMessage(input), candidates: input.candidates, repairCandidates: input.repairCandidates, foodPool: input.foodPool, variant: input.variant });
    return { ...real.generateFallbackCourse(input.candidates, input.duration, input.departure, input.stays), generationMode: 'ai' };
  } };
});
import { POST } from '@/app/api/course/route';
import { GET as getSpot } from '@/app/api/spot/route';

const DONGJAK = { lat: 37.5025, lng: 126.9476 }, JONGNO = { lat: 37.572, lng: 126.979 }, GANGNEUNG = { lat: 37.7519, lng: 128.8761 };
const places = Array.from({ length: 60 }, (_, i) => ({
  id: i + 1, name: `가게${i}`, address: '서울특별시 동작구 상도로 1', lat: DONGJAK.lat + (i % 8 - 4) * 0.002, lng: DONGJAK.lng + (i % 5 - 2) * 0.002, spot_role: i % 3 ? 'restaurant' : 'cafe', status: '영업 중',
  last_checked_on: '2026-09-30', category: '백반/한정식', source_name: '소상공인시장진흥공단 상가(상권)정보', source_as_of: '2026-09-30', tour_content_id: null, licensed_on: null, attributes: {},
})) as FoodPlace[];
let serial = 0;
async function run(where: { lat: number; lng: number }, area: string, over: Record<string, unknown> = {}) {
  mocks.area = area;
  const response = await POST(new NextRequest('http://localhost/api/course', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': `f-${serial++}` },
    body: JSON.stringify({ ...where, duration: 'full_day', companion: 'solo', preferences: ['food'], visitDay: 'sat', ...over }) }));
  const { course } = await response.json();
  if (course?.verification) course.verification.checkedAt = '';
  return { status: response.status, course, input: mocks.inputs.at(-1), timings: response.headers.get('x-emochu-timings') ?? '' };
}
beforeEach(() => {
  vi.clearAllMocks(); mocks.inputs.length = 0;
  mocks.foods.mockResolvedValue(places); mocks.barrierFree.mockResolvedValue(new Map());
  vi.spyOn(console, 'info').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('장소 DB 와 코스 생성', () => {
  it.each([
    ['종로', JONGNO, '서울특별시 종로구'], ['강릉', GANGNEUNG, '강원특별자치도 강릉시'],
  ])('%s 코스는 표가 있든 없든 AI 에 보내는 글 · 보완용 목록 · 결과가 똑같고, 표를 읽지도 않는다', async (_name, where, area) => {
    for (const over of [{}, { duration: 'half_day', companion: 'family' }, { duration: 'overnight', feeling: 'foodie' }, { duration: 'leisurely', companion: 'friends', preferences: ['cafe'] }]) {
      const withTable = await run(where, area, over);
      mocks.foods.mockResolvedValue(null);
      const without = await run(where, area, over);
      mocks.foods.mockResolvedValue(places);
      expect(withTable.course.stops.length).toBeGreaterThan(0);
      expect({ input: withTable.input, course: withTable.course }).toEqual({ input: without.input, course: without.course });
      expect(withTable.timings).not.toContain('food');
    }
    expect(mocks.foods).not.toHaveBeenCalled();
  });
  it('동작구 코스의 식사 · 카페는 모두 장소 DB 에서 나오고, DB 번호로 무장애 정보를 묻지 않는다', async () => {
    const { course, timings, input } = await run(DONGJAK, '서울특별시 동작구', { accessibility: ['mobility'] });
    expect((input as { foodPool: unknown[] }).foodPool).toHaveLength(60);            // 자리 다시 고르기에 쓸 가게가 최종 단계까지 간다
    expect(input).toMatchObject({ variant: 'a' });
    const meals = course.stops.filter((s: { contentTypeId: string }) => s.contentTypeId === '39');
    expect(meals.length).toBeGreaterThanOrEqual(3);
    expect(meals.every((s: { source: string; dbPlace?: { reasons: string[] } }) => s.source === 'placedb' && s.dbPlace!.reasons.length > 0)).toBe(true);
    expect(timings).toContain('foodDb:used');
    expect(mocks.barrierFree.mock.calls[0][0].length).toBeGreaterThan(0);
    expect(mocks.barrierFree.mock.calls[0][0].some((id: string) => id.startsWith('db:'))).toBe(false);
  });
  it('표를 못 읽으면 지금 방식으로 만들고 그 사실을 남긴다', async () => {
    mocks.foods.mockResolvedValue(null);
    const { status, course, timings } = await run(DONGJAK, '서울특별시 동작구');
    expect(status).toBe(200);
    expect(course.stops.some((s: { contentTypeId: string }) => s.contentTypeId === '39')).toBe(true);
    expect(course.stops.every((s: { source: string }) => s.source === 'tourapi')).toBe(true);
    expect(timings).toContain('foodDb:unavailable');
  });
  it('표의 내용이 예상과 달라 고르기가 실패해도 코스는 나온다', async () => {
    mocks.foods.mockResolvedValue([{ ...places[0], attributes: null }]);
    const { status, timings } = await run(DONGJAK, '서울특별시 동작구');
    expect(status).toBe(200);
    expect(timings).toContain('foodDb:failed');
  });
  it('DB 번호로 상세를 열면 공사에 묻지 않고 404 다', async () => {
    expect((await getSpot(new NextRequest('http://localhost/api/spot?contentId=db:5'))).status).toBe(404);
    expect(mocks.detail).not.toHaveBeenCalled();
  });
});
