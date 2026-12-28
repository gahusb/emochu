import { describe, expect, it } from 'vitest';
import type { FoodMapPlace } from '@/lib/food-map';
import { filterFoods, groupCounts, metersBetween, NO_FILTER, sortFoods } from '@/app/components/food/food-filter';

const place = (id: number, name: string, overrides: Partial<FoodMapPlace> = {}): FoodMapPlace => ({
  id, name, address: null, lat: 37.5, lng: 126.95, role: 'restaurant', category: null, group: '한식',
  status: '영업 중', lastCheckedOn: '2026-09-30', sourceName: '예시 자료', sourceDate: '2026-09-30', pick: false, ...overrides,
});
const cafe = { role: 'cafe', group: '카페·디저트' } as const;
const ids = (places: FoodMapPlace[]) => places.map((p) => p.id);

describe('filterFoods', () => {
  const places = [
    place(1, '예시 식당'),
    place(2, '예시반점', { group: '중식', pick: true }),
    place(3, 'Cafe 예시', cafe),
    place(4, '다른 카페', { ...cafe, pick: true }),
  ];

  it('조건이 없으면 모두 남긴다', () => {
    expect(ids(filterFoods(places, NO_FILTER))).toEqual([1, 2, 3, 4]);
  });

  it('음식점 · 카페, 종류, 직접 고른 곳으로 거른다', () => {
    expect(ids(filterFoods(places, { ...NO_FILTER, role: 'cafe' }))).toEqual([3, 4]);
    expect(ids(filterFoods(places, { ...NO_FILTER, group: '중식' }))).toEqual([2]);
    expect(ids(filterFoods(places, { ...NO_FILTER, pickOnly: true }))).toEqual([2, 4]);
  });

  it('이름은 띄어쓰기와 대소문자를 가리지 않고 찾는다', () => {
    expect(ids(filterFoods(places, { ...NO_FILTER, query: ' 예시식 당' }))).toEqual([1]);
    expect(ids(filterFoods(places, { ...NO_FILTER, query: 'CAFE예' }))).toEqual([3]);
    expect(filterFoods(places, { ...NO_FILTER, query: '없는 이름' })).toEqual([]);
  });

  it('여러 조건은 모두 맞아야 한다', () => {
    expect(ids(filterFoods(places, { ...NO_FILTER, role: 'cafe', pickOnly: true, query: '카페' }))).toEqual([4]);
    expect(filterFoods(places, { ...NO_FILTER, role: 'cafe', group: '중식' })).toEqual([]);
  });
});

describe('sortFoods', () => {
  // 이름순과 반대로 두어 순서가 이름만으로는 맞지 않게 한다. 5번은 고른 곳이면서 미확인이다.
  const places = [
    place(1, '가', { status: '미확인' }),
    place(2, '다'),
    place(3, '나'),
    place(4, '하', { pick: true }),
    place(5, '파', { pick: true, status: '미확인' }),
  ];

  it('직접 고른 곳, 영업 중, 미확인 순서이고 그 안에서는 이름순이다', () => {
    expect(ids(sortFoods(places, null))).toEqual([5, 4, 3, 2, 1]);
  });

  it('위치가 있으면 고른 곳인지와 상관없이 가까운 순이다', () => {
    const near = { lat: 37.5, lng: 126.95 };
    const spread = [place(1, '가', { lat: 37.53, pick: true }), place(2, '나', { lat: 37.51, status: '미확인' }), place(3, '다', { lng: 126.96 })];
    expect(ids(sortFoods(spread, near))).toEqual([3, 2, 1]);
  });

  it('받은 배열을 바꾸지 않는다', () => {
    sortFoods(places, null);
    expect(ids(places)).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('metersBetween', () => {
  const here = { lat: 37.5, lng: 126.95 };

  it('위도와 경도 0.01도를 미터로 잰다', () => {
    expect(metersBetween(here, here)).toBe(0);
    expect(metersBetween(here, { lat: 37.51, lng: 126.95 })).toBeCloseTo(1112, 0);
    // 경도 1도는 위도 37.5도에서 cos(37.5°) = 0.793 배로 짧다
    expect(metersBetween(here, { lat: 37.5, lng: 126.96 })).toBeCloseTo(882, 0);
  });
});

describe('groupCounts', () => {
  const places = [
    place(1, '가', { group: '기타' }), place(2, '나', { group: '기타' }), place(3, '다', { group: '기타' }),
    place(4, '라', { group: '중식' }),
    place(5, '마'), place(6, '바'),
    place(7, '사', cafe),
  ];

  it('많은 순으로 세고 기타는 많아도 맨 뒤에 둔다', () => {
    expect(groupCounts(places, 'all')).toEqual([['한식', 2], ['중식', 1], ['카페·디저트', 1], ['기타', 3]]);
  });

  it('고른 역할의 가게만 세고 없는 종류는 넣지 않는다', () => {
    expect(groupCounts(places, 'cafe')).toEqual([['카페·디저트', 1]]);
  });
});
