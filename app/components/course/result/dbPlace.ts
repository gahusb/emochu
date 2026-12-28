import type { DbPlace } from '@/lib/weekend-types';

function koreanDate(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return `${y}년 ${m}월 ${d}일`;
}

export function checkedLabel(place: DbPlace): string {
  return place.lastCheckedOn
    ? `마지막 확인 ${koreanDate(place.lastCheckedOn)}`
    : `확인 필요 · ${place.sourceName} ${koreanDate(place.sourceDate)} 기준`;
}

export function naverMapSearchUrl(title: string, area?: string): string {
  return `https://map.naver.com/p/search/${encodeURIComponent([area, title].filter(Boolean).join(' '))}`;
}
