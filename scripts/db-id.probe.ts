// AI 가 장소 DB 번호('db:123')를 그대로 돌려주는지 한 번 본다.
// 원장 사본만 읽고 Supabase · 관광 API 는 부르지 않는다. EMOCHU_DB_ID_LIVE=1 일 때만 Gemini 를 부른다(유료).
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { openDb } from './place-db/db.mjs';
import { readLedger } from './place-db/export-service.mjs';
import { selectWithFoodPlaces } from '@/lib/food-recommend';
import type { FoodPlace } from '@/lib/food-places';
import { finalizeCourse } from '@/lib/course-quality';
import { generateCourse, haversineKm, scoreAndRankCandidates, type CourseGenerationInput, type ScoredSpot } from '@/lib/weekend-ai';
import { isDbOnly, type WeekendWeather } from '@/lib/weekend-types';

const live = process.env.EMOCHU_DB_ID_LIVE === '1';
const START = { lat: 37.5028, lng: 126.9479 }; // 상도역
// 볼거리는 시험용이다. 번호는 지어낸 것이고 좌표는 근사값이다
const SIGHTS: [string, number, number][] = [['국립서울현충원', 37.5006, 126.9722], ['보라매공원', 37.4928, 126.9196], ['사육신공원', 37.5137, 126.9488], ['상도근린공원', 37.4975, 126.953], ['까치산공원', 37.486, 126.965]];
const weather = { saturday: { pop: 0, summary: '' }, sunday: { pop: 0, summary: '' }, recommendation: '', unavailable: true } as unknown as WeekendWeather;

async function readCopy(): Promise<FoodPlace[]> {
  const dir = mkdtempSync(join(tmpdir(), 'emochu-ledger-'));
  cpSync(process.env.EMOCHU_LEDGER ?? '.place-db/main', join(dir, 'db'), { recursive: true });
  const db = await openDb(join(dir, 'db'));
  try { return await readLedger(db) as FoodPlace[]; } finally { await db.close(); rmSync(dir, { recursive: true, force: true }); }
}

/** AI 응답 원문의 contentId 를 모은다. 성공 응답을 한 번 받으면 그 뒤 호출은 보내지 않는다. */
function watchFetch(fake: () => object) {
  const real = globalThis.fetch;
  const seen = { requests: 0, answered: 0, ids: [] as string[], usage: undefined as unknown, http: [] as number[] };
  globalThis.fetch = async (url, init) => {
    if (new URL(String(url)).hostname !== 'generativelanguage.googleapis.com') throw new Error('이 확인에서는 Gemini 밖의 주소를 부르지 않는다');
    if (seen.answered) throw new Error('이미 한 번 응답을 받았다');
    seen.requests++;
    const response = live ? await real(url, init) : Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(fake()) }] }, finishReason: 'STOP' }] });
    seen.http.push(response.status);
    if (response.ok) {
      seen.answered++;
      const body = await response.clone().json();
      const text: string = body.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? '';
      seen.ids = [...text.matchAll(/"contentId"\s*:\s*"([^"]*)"/g)].map(m => m[1]);
      seen.usage = body.usageMetadata;
    }
    return response;
  };
  return { seen, restore: () => { globalThis.fetch = real; } };
}

it('AI 가 db: 번호를 그대로 돌려주는가', async () => {
  if (live && !process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY 를 환경변수로 넣는다');
  if (!live) process.env.GEMINI_API_KEY = 'fake';
  process.env.COURSE_COMPOSITION_RETRY = '0';
  const places = await readCopy();
  const sights: ScoredSpot[] = SIGHTS.map(([title, latitude, longitude], i) => ({ contentId: `90000${i}`, contentTypeId: 12, title, addr1: '서울특별시 동작구', cat1: 'A02', cat2: '', cat3: '', latitude, longitude, distanceKm: haversineKm(START.lat, START.lng, latitude, longitude), score: 0 }));
  const trip = { preferences: ['food' as const], companion: 'solo' as const, duration: 'full_day' as const, weather, visitDay: 'sat' as const };
  const ranked = scoreAndRankCandidates(sights, trip.preferences, trip.companion, trip.duration, weather, undefined, trip.visitDay);
  const picked = selectWithFoodPlaces({ ranked, candidates: sights, places, departure: START, ...trip });
  const input: CourseGenerationInput = { ...trip, departure: { name: '상도역', ...START }, candidates: picked.candidates, repairCandidates: picked.repairCandidates, foodPool: picked.foodPool, variant: 'a', festivals: [], stays: [], budgetMs: 60_000 };
  const sent = input.candidates.map(c => c.contentId);

  const { seen, restore } = watchFetch(() => ({
    title: '가짜 응답', summary: '요약', totalDistanceKm: 1, tip: '',
    stops: input.candidates.slice(-5).map((c, i) => ({ order: i + 1, contentId: c.contentId, title: c.title, timeStart: `${11 + i * 2}:00`, durationMin: 60, latitude: c.latitude, longitude: c.longitude, description: '', tip: '', isFestival: false })),
  }));
  const course = await generateCourse(input).finally(restore);
  // AI 가 돌려준 원문으로만 판정한다. 최종 코스는 순서가 정해진 뒤 가까운 가게로 바뀌므로 번호가 달라도 된다.
  const unknown = seen.ids.filter(id => !sent.includes(id));
  console.log(JSON.stringify({
    방식: live ? '실제 Gemini' : '가짜 응답(네트워크 없음)', 요청: seen.requests, HTTP: seen.http, 토큰: seen.usage,
    보낸DB가게: sent.filter(isDbOnly), 돌아온번호: seen.ids, 돌아온DB번호: seen.ids.filter(isDbOnly).length, 바뀐번호: unknown,
    결과: course.generationMode, 최종코스_번호가_위와_달라도_정상: finalizeCourse(course, input).stops.map(s => `${s.timeStart} ${s.title} (${s.source})`), 제목: course.title, 요약: course.summary,
  }, null, 1));
  if (!seen.answered) throw new Error('응답을 한 번도 받지 못했다 — 확인하지 못한 것이지 실패가 아니다');
  expect(unknown, 'AI 가 보낸 적 없는 번호를 돌려줬다').toEqual([]);
  if (!seen.ids.some(isDbOnly)) throw new Error('AI 가 장소 DB 가게를 하나도 고르지 않았다 — 확인하지 못한 것이다');
});
