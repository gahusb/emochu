import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CourseData, CourseStop } from '@/lib/weekend-types';
import type { DbPlace } from '@/app/components/course/result/dbPlace';
import StopCard from '@/app/components/course/result/StopCard';
import CourseEvidence from '@/app/components/course/result/CourseEvidence';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const stop = (overrides: Partial<CourseStop> & { dbPlace?: DbPlace }) => ({
  order: 1, contentId: '100001', title: '예시 음식점', timeStart: '12:00', durationMin: 60,
  description: '공사 소개문', tip: '', latitude: 37.5, longitude: 126.95, isFestival: false,
  contentTypeId: '39', openStatus: 'unknown', hoursStatus: 'unknown', ...overrides,
}) as CourseStop;

const dbPlace: DbPlace = {
  id: 101, sourceName: '예시 상가정보', sourceDate: '2026-09-30', lastCheckedOn: '2026-10-05',
  area: '동작구', reasons: ['첫째 이유예요.', '둘째 이유예요.', '셋째 이유예요.'],
};
const tourStop = stop({ source: 'tourapi' });
const dbStop = stop({ contentId: 'db:101', title: '예시 국숫집', dbPlace });
const mergedStop = stop({ contentId: '100002', source: 'tourapi', dbPlace });

const card = (s: CourseStop) => renderToStaticMarkup(
  createElement(StopCard, { stop: s, isLast: true, isActive: true, onActivate: vi.fn() }),
);
const evidence = (stops: CourseStop[]) => renderToStaticMarkup(createElement(CourseEvidence, {
  course: {
    title: '', summary: '', totalDistanceKm: 0, tip: '', stops,
    verification: { visitDates: ['2027-01-02'], checkedAt: '', warnings: [] },
  } satisfies CourseData,
}));

describe('장소 DB 가게 카드', () => {
  it('이유 두 개와 확인일을 보이고, 맛집 · 공사 출처 · 상세 안내는 붙이지 않는다', () => {
    const html = card(dbStop);
    expect(html).toContain('둘째 이유예요.');
    expect(html).not.toContain('셋째 이유예요.');
    expect(html).toContain('마지막 확인 2026년 10월 5일');
    expect(html).toContain('음식점</span>');
    expect(html).not.toContain('맛집');
    expect(html).not.toContain('한국관광공사');
    expect(html).not.toContain('다시 눌러 상세 보기');
    expect(html).toContain(`https://map.naver.com/p/search/${encodeURIComponent('동작구 예시 국숫집')}`);
  });

  it('확인일이 없으면 출처와 기준일로 확인이 필요하다고 말한다', () => {
    const html = card(stop({ contentId: 'db:102', dbPlace: { ...dbPlace, lastCheckedOn: undefined } }));
    expect(html).toContain('확인 필요 · 예시 상가정보 2026년 9월 30일 기준');
    expect(html).not.toContain('마지막 확인');
  });

  it('공사 번호가 있는 가게는 소개문과 상세 이동을 유지한다', () => {
    const html = card(mergedStop);
    expect(html).toContain('다시 눌러 상세 보기');
    expect(html).toContain('공사 소개문');
    expect(html).toContain('네이버 지도에서 보기');
  });

  it('DB 정보가 없는 기존 카드에는 새 요소가 없다', () => {
    const html = card(tourStop);
    expect(html).toContain('다시 눌러 상세 보기');
    expect(html).not.toMatch(/네이버|마지막 확인|확인 필요 ·/);
  });

  it('DB 가게를 공사 대조 건수와 나눠 센다', () => {
    expect(evidence([tourStop, mergedStop, dbStop])).toContain('한국관광공사 원본 대조 2/2곳 · 예시 상가정보 자료 1곳');
    expect(evidence([tourStop])).toContain('한국관광공사 원본 대조 1/1곳</p>');
    expect(evidence([dbStop])).not.toContain('한국관광공사');
  });
});
