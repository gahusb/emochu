// 장소 DB 사본(wk_food_places, 마이그레이션 018) 읽기. 서버 전용이다.
import { createAdminClient } from './supabase/admin';
import type { SpotRole } from './weekend-types';

export interface FoodPlace {
  id: number;
  name: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  /** null = 업종을 못 가림. 추천에 쓰지 않는다. */
  spot_role: Extract<SpotRole, 'restaurant' | 'cafe'> | null;
  status: '영업 중' | '폐업' | '휴업' | '미확인' | '후보';
  last_checked_on: string | null;
  category: string | null;
  source_name: string;
  /** 출처 표기 문구 */
  source_attribution: string;
  source_as_of: string;
  tour_content_id: string | null;
  licensed_on: string | null;
  attributes: Record<string, { value: string; validFrom?: string; validTo?: string }>;
}

const COLUMNS = 'id, name, address, lat, lng, spot_role, status, last_checked_on, category, source_name, source_attribution, source_as_of, tour_content_id, licensed_on, attributes';
const PAGE = 1000;               // Supabase 가 한 번에 주는 기본 상한
const TTL_MS = 10 * 60_000;      // 표를 비워 되돌리면 길어도 이만큼 뒤에 지금 방식으로 돌아간다
const TIMEOUT_MS = 4_000;

let cache: { places: FoodPlace[]; at: number } | null = null;
let pending: Promise<FoodPlace[] | null> | null = null;

async function readAll(): Promise<FoodPlace[]> {
  const db = createAdminClient();
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const page = async (from: number) => {
    const { data, error, count } = await db.from('wk_food_places')
      .select(COLUMNS, from === 0 ? { count: 'exact' } : undefined).order('id').range(from, from + PAGE - 1).abortSignal(signal);
    if (error) throw new Error(error.message);
    return { rows: (data ?? []) as unknown as FoodPlace[], count };
  };
  const first = await page(0);
  const total = first.count ?? 0;
  // 프로젝트 설정에 따라 PAGE 보다 적게 줄 수도 있어 첫 응답이 준 만큼씩 이어 읽는다.
  const step = first.rows.length || PAGE;
  const rest = await Promise.all(Array.from({ length: Math.max(0, Math.ceil(total / step) - 1) }, (_, i) => page((i + 1) * step)));
  const places = [first, ...rest].flatMap(p => p.rows);
  // 상한에 걸리거나 읽는 사이에 표가 바뀌면 오류 없이 일부만 온다. 일부로 추천하지 않는다.
  if (places.length !== total) throw new Error(`${total}행 가운데 ${places.length}행만 읽었다`);
  return places;
}

/** 표 전체(폐업 포함). 표가 없거나 비었거나 못 읽으면 null 이고, 부르는 쪽은 공사 후보만으로 만든다. */
export async function loadFoodPlaces(): Promise<FoodPlace[] | null> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.places;
  pending ??= readAll().then(places => {
    if (!places.length) {
      console.warn('[이모추API] 장소 DB 표가 비어 있음 → 공사 후보로 진행');
      return null;
    }
    cache = { places, at: Date.now() };
    return places;
  }).catch((err: unknown) => {
    console.warn('[이모추API] 장소 DB 읽기 실패 → 공사 후보로 진행:', err instanceof Error ? err.message : err);
    return null;
  }).finally(() => { pending = null; });
  return pending;
}
