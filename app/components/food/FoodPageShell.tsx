'use client';

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { LocateFixed, Search, SearchX } from 'lucide-react';
import Button from '@/app/components/ui/Button';
import Container from '@/app/components/ui/Container';
import { koreanDate } from '@/app/components/course/result/dbPlace';
import FoodMap from './FoodMap';
import FoodRow from './FoodRow';
import { filterFoods, groupCounts, metersBetween, NO_FILTER, sortFoods, type FoodFilter, type Point } from './food-filter';
import type { FoodMapResponse } from '@/lib/food-map';

const PAGE = 30;
const selectClass = 'min-h-11 w-full min-w-0 rounded-md border border-line bg-surface-elevated px-2 text-sm sm:w-auto sm:px-3 font-semibold text-ink-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand';
const toggleClass = (on: boolean) => `inline-flex min-h-11 items-center justify-center gap-1 rounded-md border px-1 text-sm whitespace-nowrap sm:gap-1.5 sm:px-3 font-semibold transition-colors ${on ? 'border-brand bg-brand-soft text-brand' : 'border-line bg-surface-elevated text-ink-2 hover:border-ink-4'}`;

export default function FoodPageShell() {
  const [data, setData] = useState<FoodMapResponse | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);

  const [filter, setFilter] = useState<FoodFilter>(NO_FILTER);
  const [near, setNear] = useState<Point | null>(null);
  const [nearState, setNearState] = useState<'idle' | 'asking' | 'failed'>('idle');
  /** 지도에서 누른, 한 자리에 모인 가게들. 목록만 좁힌다. */
  const [spot, setSpot] = useState<Set<number> | null>(null);
  const [picked, setPicked] = useState<{ id: number; from: 'list' | 'map' } | null>(null);
  const [range, setRange] = useState({ from: 0, to: PAGE });
  const listHead = useRef<HTMLDivElement>(null);
  useEffect(() => { if (spot) listHead.current?.scrollIntoView({ block: 'nearest' }); }, [spot]);

  useEffect(() => {
    // AbortSignal.any 는 iOS 17.4 이전 Safari 에 없다.
    const controller = new AbortController();
    let left = false;
    const timer = setTimeout(() => controller.abort(), 15_000);
    fetch('/api/food-places', { signal: controller.signal })
      .then((res) => { if (!res.ok) throw new Error('FOOD_UNAVAILABLE'); return res.json(); })
      .then((json: FoodMapResponse) => {
        if (!Array.isArray(json?.places) || !json.places.length) throw new Error('FOOD_UNAVAILABLE');
        setData(json);
      })
      .catch(() => { if (!left) setError(true); });
    return () => { left = true; clearTimeout(timer); controller.abort(); };
  }, [retry]);

  const places = useMemo(() => data?.places ?? [], [data]);
  // 글자를 칠 때마다 지도까지 다시 묶으면 입력이 밀린다.
  const applied = useDeferredValue(filter);
  const filtered = useMemo(() => filterFoods(places, applied), [places, applied]);
  const sorted = useMemo(() => sortFoods(filtered, near), [filtered, near]);
  const listed = useMemo(() => (spot ? sorted.filter((p) => spot.has(p.id)) : sorted), [sorted, spot]);
  const groups = useMemo(() => groupCounts(places, filter.role), [places, filter.role]);
  const hasPicks = useMemo(() => places.some((p) => p.pick), [places]);
  const selected = (picked && filtered.find((p) => p.id === picked.id)) || null;

  const resetList = () => { setSpot(null); setPicked(null); setRange({ from: 0, to: PAGE }); };
  const change = (patch: Partial<FoodFilter>) => { setFilter((f) => ({ ...f, ...patch })); resetList(); };

  const selectOnMap = useCallback((id: number) => {
    const inSpot = spot?.has(id) ?? true;
    if (!inSpot) setSpot(null);
    const index = (inSpot ? listed : sorted).findIndex((p) => p.id === id);
    const from = Math.floor(index / PAGE) * PAGE;
    setRange((r) => (inSpot && index >= r.from && index < r.to ? r : { from, to: from + PAGE }));
    setPicked({ id, from: 'map' });
  }, [listed, sorted, spot]);

  const openSpot = useCallback((ids: number[]) => {
    setSpot(new Set(ids));
    setPicked(null);
    setRange({ from: 0, to: PAGE });
  }, []);

  const toggleNear = () => {
    if (near) { setNear(null); resetList(); return; }
    if (!navigator.geolocation) { setNearState('failed'); return; }
    setNearState('asking');
    // 공용 위치(LocationContext)에 넣으면 다른 화면이 서버로 보낸다. 여기서 받은 위치는 이 화면의 정렬에만 쓴다.
    navigator.geolocation.getCurrentPosition(
      (pos) => { setNear({ lat: pos.coords.latitude, lng: pos.coords.longitude }); setNearState('idle'); resetList(); },
      () => setNearState('failed'),
      { timeout: 8000 },
    );
  };

  return (
    <Container className="py-5 lg:py-8">
      <h1 className="text-2xl font-bold text-ink-1 lg:text-3xl" style={{ fontFamily: 'var(--font-display)' }}>맛집</h1>
      <p className="mt-1.5 text-sm text-ink-3 break-keep">동작구 음식점 · 카페를 지도에서 찾아보세요. 공공 자료를 모은 목록이고 맛을 평가한 순위는 아니에요.</p>

      {error ? (
        <div role="alert" className="py-12 text-center">
          <h2 className="font-bold text-ink-1">맛집 정보를 불러오지 못했어요</h2>
          <p className="mt-2 mb-5 text-sm text-ink-3 break-keep">가게가 없다는 뜻은 아니에요. 잠시 후 다시 확인해주세요.</p>
          <Button variant="secondary" onClick={() => { setError(false); setRetry((n) => n + 1); }}>다시 불러오기</Button>
        </div>
      ) : !data ? (
        <div aria-busy="true" className="mt-4 space-y-2">
          <p role="status" className="text-sm text-ink-3">음식점 · 카페를 불러오는 중이에요</p>
          <div className="skeleton h-[34dvh]" />
          {Array.from({ length: 4 }, (_, i) => <div key={i} className="skeleton h-16" />)}
        </div>
      ) : (
        <>
          <div role="search" className="mt-3 grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
            <label className="relative col-span-3 sm:w-64">
              <span className="sr-only">가게 이름 검색</span>
              <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-3" aria-hidden="true" />
              <input
                type="search"
                value={filter.query}
                onChange={(e) => change({ query: e.target.value })}
                placeholder="가게 이름"
                className="min-h-11 w-full rounded-md border border-line bg-surface-elevated pr-3 pl-9 text-base text-ink-1 placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              />
            </label>
            <select aria-label="음식점 또는 카페" value={filter.role} onChange={(e) => change({ role: e.target.value as FoodFilter['role'], group: 'all' })} className={selectClass}>
              <option value="all">전체</option>
              <option value="restaurant">음식점</option>
              <option value="cafe">카페</option>
            </select>
            <select aria-label="음식 종류" value={filter.group} onChange={(e) => change({ group: e.target.value as FoodFilter['group'] })} className={selectClass}>
              <option value="all">종류</option>
              {groups.map(([group, count]) => <option key={group} value={group}>{group} ({count.toLocaleString()})</option>)}
            </select>
            <button type="button" aria-pressed={near !== null} onClick={toggleNear} disabled={nearState === 'asking'} className={toggleClass(near !== null)}>
              <LocateFixed size={15} aria-hidden="true" />
              {nearState === 'asking' ? '확인 중…' : '가까운 순'}
            </button>
            {hasPicks && <button type="button" aria-pressed={filter.pickOnly} onClick={() => change({ pickOnly: !filter.pickOnly })} className={toggleClass(filter.pickOnly)}>직접 고른 곳</button>}
          </div>
          {nearState === 'failed' && <p role="alert" className="mt-2 text-xs text-ink-2">위치를 확인하지 못했어요. 브라우저의 위치 권한을 확인해주세요.</p>}

          <div className="mt-3 lg:grid lg:grid-cols-[24rem_1fr] lg:gap-6">
            <FoodMap places={filtered} selected={selected} follow={picked?.from === 'list'} onSelect={selectOnMap} onOpenSpot={openSpot} />

            <section aria-label="가게 목록" className="min-w-0 lg:order-1">
              <div ref={listHead} className="flex min-h-11 scroll-mt-[calc(34dvh+5rem)] flex-wrap items-center justify-between gap-x-3 pb-1 lg:scroll-mt-20">
                <p role="status" className="text-sm font-semibold text-ink-1">{spot ? '이 자리의 가게 ' : ''}{listed.length.toLocaleString()}곳</p>
                {spot
                  ? <button type="button" onClick={resetList} className="min-h-11 text-sm font-semibold text-brand">전체 보기</button>
                  : <p className="text-xs text-ink-3">{near ? '내 위치에서 직선으로 가까운 순' : '확인된 곳 먼저 · 이름순'}</p>}
              </div>

              {listed.length === 0 ? (
                <div className="flex flex-col items-center px-4 py-12 text-center">
                  <SearchX size={48} strokeWidth={1.5} className="mb-4 text-ink-4" aria-hidden="true" />
                  <h2 className="text-base font-bold text-ink-1" style={{ fontFamily: 'var(--font-display)' }}>조건에 맞는 곳이 없어요</h2>
                  <p className="mt-2 mb-6 text-sm text-ink-3">이름이나 종류를 바꿔 보세요</p>
                  <Button variant="secondary" onClick={() => change(NO_FILTER)}>조건 지우기</Button>
                </div>
              ) : (
                <>
                  {range.from > 0 && <Button variant="ghost" className="mb-2 w-full" onClick={() => setRange((r) => ({ ...r, from: Math.max(0, r.from - PAGE) }))}>앞의 가게 보기</Button>}
                  <ul className="space-y-2">
                    {listed.slice(range.from, range.to).map((p) => (
                      <FoodRow
                        key={p.id}
                        place={p}
                        meters={near ? metersBetween(near, p) : null}
                        open={selected?.id === p.id}
                        reveal={selected?.id === p.id && picked?.from === 'map'}
                        onToggle={() => setPicked(selected?.id === p.id ? null : { id: p.id, from: 'list' })}
                      />
                    ))}
                  </ul>
                  {range.to < listed.length && <Button variant="secondary" className="mt-3 w-full" onClick={() => setRange((r) => ({ ...r, to: r.to + PAGE }))}>더 보기</Button>}
                </>
              )}

              <div className="mt-6 border-t border-line pt-4 text-xs leading-relaxed text-ink-3 break-keep">
                <h2 className="font-semibold text-ink-2">음식점 · 카페 자료</h2>
                <ul className="mt-1 space-y-0.5">
                  {data.sources.map((s) => <li key={s.name}>{s.attribution} · {koreanDate(s.asOf)} 기준</li>)}
                </ul>
              </div>
            </section>
          </div>
        </>
      )}
    </Container>
  );
}
