import type { CourseStop } from '@/lib/weekend-types';

// shortcut: engineering 8fd9faa 의 lib/weekend-types.ts DbPlace 와 같은 모양, 그 커밋이 main 에 들어오면 지우고 그것을 import 한다.
export interface DbPlace {
  id: number;
  /** 업종 이름. 출처에서 알 수 없으면 없다. */
  category?: string;
  sourceName: string;
  /** 출처 자료의 기준일 (YYYY-MM-DD) */
  sourceDate: string;
  /** 영업을 마지막으로 확인한 날 (YYYY-MM-DD). 없으면 확인이 필요한 곳이다. */
  lastCheckedOn?: string;
  reasons: string[];
  /** 네이버 지도 검색에 붙일 동네 이름 */
  area?: string;
}

export function getDbPlace(stop: CourseStop): DbPlace | undefined {
  return (stop as CourseStop & { dbPlace?: DbPlace }).dbPlace;
}

/** 공사 번호가 없는 가게. 공사와 같은 가게로 묶인 곳은 공사 번호를 쓰므로 해당하지 않는다. */
export function isDbOnly(stop: { contentId?: string }): boolean {
  return stop.contentId?.startsWith('db:') ?? false;
}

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
