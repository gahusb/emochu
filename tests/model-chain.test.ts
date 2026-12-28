import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateCourse, type CourseGenerationInput } from '@/lib/weekend-ai';

// SDK 는 진짜를 쓰고 네트워크와 시계만 가짜다. 시간 초과는 SDK 가 요청을 끊는 데서 생기므로 SDK 를 흉내 내면 확인할 수 없다.
type Step = 'answer' | 'silent' | 400 | 404 | 429 | 503; // silent = 끊을 때까지 답이 없음
const FIRST = 'gemini-3.6-flash', BACKUP = 'gemini-3.5-flash-lite';
const start = new Date('2026-12-29T00:00:00Z').getTime();
const now = () => Date.now() - start;
let calls: { model: string; at: number; endedAt?: number; config: Record<string, unknown> }[] = [];
let steps: Step[] = [];

beforeEach(() => {
  calls = [];
  vi.useFakeTimers({ now: start });
  vi.spyOn(Math, 'random').mockReturnValue(0.5); // 쉬는 시간 = 2.5초
  vi.stubEnv('GEMINI_API_KEY', 'test-key');
  vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.stubGlobal('fetch', async (url: string | URL, init: RequestInit) => {
    const call: (typeof calls)[number] = { model: /models\/([^:]+):/.exec(String(url))![1], at: now(), config: JSON.parse(String(init.body)).generationConfig };
    const step = steps[calls.push(call) - 1];
    if (step === undefined) throw new Error('예상보다 많이 불렀다');
    if (typeof step === 'number') return new Response('{}', { status: step });
    if (step === 'silent') return new Promise<Response>((_, reject) => init.signal!.addEventListener('abort', () => {
      call.endedAt = now();
      reject(new DOMException('This operation was aborted', 'AbortError'));
    }));
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({
      title: 'AI 코스', summary: '요약', stops: [{ contentId: '1', title: '장소1', timeStart: '10:00', durationMin: 60, latitude: 37.5, longitude: 127 }],
    }) }] } }] });
  });
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

/** 정한 순서대로 답하게 하고 끝까지 돌린다. endedAt = 코스가 나온 시각 */
async function run(script: Step[], budgetMs = 50_000, signal?: AbortSignal) {
  steps = script;
  const input = {
    departure: { name: '서울', lat: 37.5, lng: 127 }, duration: 'half_day', companion: 'solo', preferences: ['nature'], festivals: [], stays: [], budgetMs, signal,
    candidates: [{ contentId: '1', contentTypeId: 12, title: '장소1', addr1: '서울', cat1: '', cat2: '', cat3: '', latitude: 37.5, longitude: 127, distanceKm: 1, score: 1 }],
    weather: { saturday: { pop: 0, summary: '맑음' }, sunday: { pop: 0, summary: '맑음' }, recommendation: '' },
  } as unknown as CourseGenerationInput;
  const pending = generateCourse(input).then(course => ({ mode: course.generationMode, endedAt: now() }));
  await vi.advanceTimersByTimeAsync(90_000);
  return { ...await pending, calls: calls.map(c => [c.model, c.at]) };
}

it.each([['503 일 때 바로', 503, 0], ['시간 초과일 때 12초 뒤에', 'silent', 12_000]] as const)('첫 모델이 %s 3.5-flash-lite 로 넘어간다', async (_name, first, at) => {
  expect(await run([first, 'answer'])).toEqual({ mode: 'ai', endedAt: at, calls: [[FIRST, 0], [BACKUP, at]] });
  expect(calls[1].config).toMatchObject({ maxOutputTokens: 16384, responseMimeType: 'application/json', responseSchema: { type: 'object' }, thinkingConfig: { thinkingBudget: 512 } });
});

// 마지막 모델 = 남은 시간 − 여유 2초, 최대 45초
it.each([[50_000, 'silent', 48_000], [70_000, 'silent', 57_000], [50_000, 503, 45_000]] as const)('예산 %i · 첫 모델 %s 이면 마지막 모델은 %i 에 끊긴다', async (budget, first, endedAt) => {
  expect(await run([first, 'silent'], budget)).toMatchObject({ mode: 'rules', endedAt });
  expect(calls).toHaveLength(2); // 마지막이 503 이 아니면 두 번째 바퀴는 없다
});

describe('503 두 번째 바퀴', () => {
  it('둘 다 503 이면 쉬었다가 한 바퀴 더 돌아 성공한다', async () => {
    expect(await run([503, 503, 'answer'])).toEqual({ mode: 'ai', endedAt: 2_500, calls: [[FIRST, 0], [BACKUP, 0], [FIRST, 2_500]] });
  });
  it('끝까지 503 이면 요청 4번에서 멈추고 규칙 코스를 낸다', async () => {
    expect(await run([503, 503, 503, 503])).toEqual({ mode: 'rules', endedAt: 2_500, calls: [[FIRST, 0], [BACKUP, 0], [FIRST, 2_500], [BACKUP, 2_500]] });
  });
  it('첫 모델이 시간 초과이고 예비가 503 이면 예비만 다시 부른다', async () => {
    expect(await run(['silent', 503, 'answer'])).toEqual({ mode: 'ai', endedAt: 14_500, calls: [[FIRST, 0], [BACKUP, 12_000], [BACKUP, 14_500]] });
  });
  it.each([429, 400, 404] as const)('%i 를 준 모델은 다시 부르지 않는다', async (code) => {
    expect((await run([code, 503, 503])).calls).toEqual([[FIRST, 0], [BACKUP, 0], [BACKUP, 2_500]]);
  });
  it.each([429, 400, 404] as const)('마지막 모델이 %i 로 끝나면 두 번째 바퀴가 없다', async (code) => {
    expect(await run([503, code])).toEqual({ mode: 'rules', endedAt: 0, calls: [[FIRST, 0], [BACKUP, 0]] });
  });
  it('시간 상한은 두 번째 바퀴에도 같다 — 첫 모델 12초, 마지막 모델은 남은 시간', async () => {
    expect(await run([503, 503, 'silent', 'silent'])).toMatchObject({ mode: 'rules', endedAt: 48_000 });
    expect(calls.map(c => c.endedAt)).toEqual([undefined, undefined, 14_500, 48_000]);
  });
  // 남아야 하는 시간 = 쉬는 2.5초 + 여유 2초 + 최소 6초
  it.each([[10_499, 2, 0], [10_500, 4, 2_500]])('예산 %i 이면 요청 %i번이고 %i 에 끝난다 — 모자라면 기다리지 않는다', async (budget, count, endedAt) => {
    expect(await run([503, 503, 503, 503], budget)).toMatchObject({ mode: 'rules', endedAt });
    expect(calls).toHaveLength(count);
  });
  it('쉬는 동안 취소되면 바로 멈추고 더 부르지 않는다', async () => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 1_000);
    expect(await run([503, 503], 50_000, controller.signal)).toMatchObject({ mode: 'rules', endedAt: 1_000 });
    expect(calls).toHaveLength(2);
  });
});
