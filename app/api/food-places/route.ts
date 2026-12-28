import { NextResponse } from 'next/server';
import { toFoodMap } from '@/lib/food-map';
import { loadFoodPlaces } from '@/lib/food-places';
import { kstToday } from '@/lib/usage-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic'; // 빌드할 때 표를 읽어 굳히지 않는다

export async function GET() {
  const rows = await loadFoodPlaces();
  const body = rows && toFoodMap(rows, kstToday());
  if (!body?.places.length) {
    return NextResponse.json({ places: [], sources: [], error: '먹을 곳 정보를 불러오지 못했어요. 잠시 후 다시 확인해주세요.' }, {
      status: 503, headers: { 'Cache-Control': 'no-store' },
    });
  }
  // 서버도 읽은 표를 10분 기억한다(food-places.ts). 표를 비웠을 때 더 늦어지지 않게 CDN 은 짧게 둔다.
  return NextResponse.json(body, { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=60' } });
}
