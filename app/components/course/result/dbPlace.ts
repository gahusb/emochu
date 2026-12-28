import type { DbPlace } from '@/lib/weekend-types';

export function koreanDate(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return `${y}년 ${m}월 ${d}일`;
}

export function checkedLabel(place: Pick<DbPlace, 'sourceName' | 'sourceDate'> & { lastCheckedOn?: string | null }): string {
  return place.lastCheckedOn
    ? `마지막 확인 ${koreanDate(place.lastCheckedOn)}`
    : `확인 필요 · ${place.sourceName} ${koreanDate(place.sourceDate)} 기준`;
}

export function naverMapSearchUrl(title: string, area?: string): string {
  return `https://map.naver.com/p/search/${encodeURIComponent([area, title].filter(Boolean).join(' '))}`;
}

/** 1km 미만은 10m 단위(최소 10m), 그 위는 0.1km 단위. */
export function distanceText(meters: number): string {
  const rounded = Math.max(10, Math.round(meters / 10) * 10);
  return rounded < 1000 ? `${rounded}m` : `${(meters / 1000).toFixed(1)}km`;
}
