import type { FoodGroup, FoodMapPlace } from '@/lib/food-map';

export interface FoodFilter {
  role: 'all' | FoodMapPlace['role'];
  group: 'all' | FoodGroup;
  query: string;
  pickOnly: boolean;
}

export const NO_FILTER: FoodFilter = { role: 'all', group: 'all', query: '', pickOnly: false };

export interface Point { lat: number; lng: number }

const plain = (text: string) => text.toLowerCase().replace(/\s/g, '');

export function filterFoods(places: FoodMapPlace[], filter: FoodFilter): FoodMapPlace[] {
  const query = plain(filter.query);
  return places.filter(p =>
    (filter.role === 'all' || p.role === filter.role)
    && (filter.group === 'all' || p.group === filter.group)
    && (!filter.pickOnly || p.pick)
    && (!query || plain(p.name).includes(query)));
}

/** 직선거리(m). 한 구 안의 순서를 정하는 데만 써서 평면으로 계산한다. */
export function metersBetween(a: Point, b: Point): number {
  const x = (a.lng - b.lng) * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(x, a.lat - b.lat) * 111_195;
}

const byName = new Intl.Collator('ko');
const rank = (p: FoodMapPlace) => (p.pick ? 0 : p.status === '영업 중' ? 1 : 2);

/** near 가 있으면 가까운 순, 없으면 직접 고른 곳 → 영업 중 → 미확인, 그 안에서 이름순. */
export function sortFoods(places: FoodMapPlace[], near: Point | null): FoodMapPlace[] {
  return [...places].sort((a, b) => near
    ? metersBetween(near, a) - metersBetween(near, b)
    : rank(a) - rank(b) || byName.compare(a.name, b.name));
}

/** 많은 순, 「기타」는 맨 뒤. */
export function groupCounts(places: FoodMapPlace[], role: FoodFilter['role']): [FoodGroup, number][] {
  const counts = new Map<FoodGroup, number>();
  for (const p of places) if (role === 'all' || p.role === role) counts.set(p.group, (counts.get(p.group) ?? 0) + 1);
  return [...counts].sort((a, b) => Number(a[0] === '기타') - Number(b[0] === '기타') || b[1] - a[1]);
}
