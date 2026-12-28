import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { generateCourse, type CourseGenerationInput } from '@/lib/weekend-ai';

// SDK 는 진짜를 쓰고 네트워크만 가짜다. 시간 초과는 SDK 가 요청을 끊는 데서 생기므로 SDK 를 흉내 내면 확인할 수 없다.
const calls: { model: string; config: Record<string, unknown>; endedAt?: number }[] = [];
let first: 'busy' | 'silent';
const start = new Date('2026-12-29T00:00:00Z').getTime();
const input = (budgetMs: number) => ({
  departure: { name: '서울', lat: 37.5, lng: 127 }, duration: 'half_day', companion: 'solo', preferences: ['nature'], festivals: [], stays: [], budgetMs,
  candidates: [{ contentId: '1', contentTypeId: 12, title: '장소1', addr1: '서울', cat1: '', cat2: '', cat3: '', latitude: 37.5, longitude: 127, distanceKm: 1, score: 1 }],
  weather: { saturday: { pop: 0, summary: '맑음' }, sunday: { pop: 0, summary: '맑음' }, recommendation: '' },
}) as unknown as CourseGenerationInput;
const silent = (call: (typeof calls)[number], signal?: AbortSignal | null) => new Promise<Response>((_, reject) => signal!.addEventListener('abort', () => {
  call.endedAt = Date.now() - start;
  reject(new DOMException('This operation was aborted', 'AbortError'));
}));
let second: 'answer' | 'silent';

beforeEach(() => {
  calls.length = 0; second = 'answer';
  vi.useFakeTimers({ now: start });
  vi.stubEnv('GEMINI_API_KEY', 'test-key');
  vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.stubGlobal('fetch', async (url: string | URL, init: RequestInit) => {
    const call = { model: /models\/([^:]+):/.exec(String(url))![1], config: JSON.parse(String(init.body)).generationConfig };
    calls.push(call);
    if (calls.length === 1 && first === 'busy') return new Response('{}', { status: 503, statusText: 'Service Unavailable' });
    if (calls.length === 1 || second === 'silent') return silent(call, init.signal);
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({
      title: '예비 모델 코스', summary: '요약', stops: [{ contentId: '1', title: '장소1', timeStart: '10:00', durationMin: 60, latitude: 37.5, longitude: 127 }],
    }) }] } }] });
  });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it.each([['503 일 때 바로', 'busy', 0], ['시간 초과일 때 12초 뒤에', 'silent', 12_000]] as const)('첫 모델이 %s 3.5-flash-lite 로 넘어간다', async (_name, how, waited) => {
  first = how;
  const pending = generateCourse(input(50_000));
  await vi.advanceTimersByTimeAsync(waited);
  const course = await pending;
  expect(Date.now() - start).toBe(waited);
  expect(calls.map(c => c.model)).toEqual(['gemini-3.6-flash', 'gemini-3.5-flash-lite']);
  expect(calls[1].config).toMatchObject({ maxOutputTokens: 16384, responseMimeType: 'application/json', responseSchema: { type: 'object' }, thinkingConfig: { thinkingBudget: 512 } });
  expect(course).toMatchObject({ title: '예비 모델 코스', generationMode: 'ai' });
});

// 마지막 모델 = 남은 시간 − 여유 2초, 최대 45초
it.each([[50_000, 'silent', 48_000], [70_000, 'silent', 57_000], [50_000, 'busy', 45_000]] as const)('예산 %i · 첫 모델 %s 이면 마지막 모델은 %i 에 끊긴다', async (budget, how, endedAt) => {
  first = how; second = 'silent';
  const pending = generateCourse(input(budget));
  await vi.advanceTimersByTimeAsync(80_000);
  expect((await pending).generationMode).toBe('rules');
  expect(calls).toHaveLength(2);
  expect(calls[1].endedAt).toBe(endedAt);
});
