'use client';
/* eslint-disable @typescript-eslint/no-explicit-any -- Kakao 지도 SDK는 공식 타입이 없다 */

import { useEffect, useRef, useState } from 'react';
import { ROLE_MAP } from '@/lib/course-role';
import type { FoodMapPlace } from '@/lib/food-map';

interface Props {
  places: FoodMapPlace[];
  selected: FoodMapPlace | null;
  /** 목록에서 고른 가게면 지도를 그 자리로 옮긴다. 지도에서 고른 가게면 보던 화면을 그대로 둔다. */
  follow: boolean;
  onSelect: (id: number) => void;
  /** 더 확대해도 풀리지 않는 묶음을 눌렀을 때. 한 건물에 가게가 여럿이면 좌표가 같다. */
  onOpenSpot: (ids: number[]) => void;
}

const DOT = 18;
const dotImage = (maps: any, color: string) => new maps.MarkerImage(
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${DOT}" height="${DOT}"><circle cx="9" cy="9" r="7.5" fill="${color}" stroke="#fff" stroke-width="2"/></svg>`)}`,
  new maps.Size(DOT, DOT),
  { offset: new maps.Point(DOT / 2, DOT / 2) },
);
const cluster = (size: number) => ({
  width: `${size}px`, height: `${size}px`, lineHeight: `${size}px`, borderRadius: '50%', textAlign: 'center',
  background: 'rgba(139, 94, 60, 0.9)', border: '2px solid #fff', boxSizing: 'content-box', color: '#fff', fontSize: '12px', fontWeight: '700',
});
/** 이보다 좁은 묶음(약 10m)은 같은 자리로 본다. */
const SAME_SPOT_DEG = 0.0001;

export default function FoodMap({ places, selected, follow, onSelect, onOpenSpot }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const clustererRef = useRef<any>(null);
  const markersRef = useRef(new Map<number, any>());
  const callbacks = useRef({ onSelect, onOpenSpot });
  useEffect(() => { callbacks.current = { onSelect, onOpenSpot }; }, [onSelect, onOpenSpot]);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'failed'>('loading');

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = setTimeout(() => { cancelled = true; clearTimeout(timer); setPhase('failed'); }, 8_000);

    const create = () => {
      if (cancelled || !boxRef.current) return;
      clearTimeout(deadline);
      try {
        const { maps } = window.kakao;
        if (!mapRef.current) {
          const map = new maps.Map(boxRef.current, { center: new maps.LatLng(37.4965, 126.9443), level: 6 });
          map.addControl(new maps.ZoomControl(), maps.ControlPosition.RIGHT);
          // minLevel 1: 가장 크게 확대해도 묶는다. 풀어 두면 좌표가 같은 가게는 맨 위 하나만 눌린다.
          const clusterer = new maps.MarkerClusterer({
            map, averageCenter: true, minLevel: 1, disableClickZoom: true,
            calculator: [10, 100], styles: [cluster(32), cluster(40), cluster(50)],
          });
          maps.event.addListener(clusterer, 'clusterclick', (c: any) => {
            const bounds = c.getBounds();
            const sw = bounds.getSouthWest(), ne = bounds.getNorthEast();
            const sameSpot = ne.getLat() - sw.getLat() < SAME_SPOT_DEG && ne.getLng() - sw.getLng() < SAME_SPOT_DEG;
            if (sameSpot || map.getLevel() <= 1) callbacks.current.onOpenSpot(c.getMarkers().map((m: any) => m.foodId));
            else map.setLevel(Math.max(1, map.getLevel() - 2), { anchor: c.getCenter() });
          });
          mapRef.current = map;
          clustererRef.current = clusterer;
        }
        setPhase('ready');
      } catch { setPhase('failed'); }
    };
    const wait = () => {
      if (cancelled) return;
      if (window.kakao?.maps) window.kakao.maps.load(create);
      else timer = setTimeout(wait, 300);
    };
    wait();
    return () => { cancelled = true; clearTimeout(timer); clearTimeout(deadline); };
  }, []);

  useEffect(() => {
    if (phase !== 'ready') return;
    const { maps } = window.kakao;
    const images = { restaurant: dotImage(maps, ROLE_MAP.food.colorHex), cafe: dotImage(maps, ROLE_MAP.cafe.colorHex) };
    const bounds = new maps.LatLngBounds();
    const markers = places.map((p) => {
      let marker = markersRef.current.get(p.id);
      if (!marker) {
        marker = new maps.Marker({ position: new maps.LatLng(p.lat, p.lng), title: p.name, image: images[p.role] });
        marker.foodId = p.id;
        maps.event.addListener(marker, 'click', () => callbacks.current.onSelect(p.id));
        markersRef.current.set(p.id, marker);
      }
      bounds.extend(marker.getPosition());
      return marker;
    });
    clustererRef.current.clear();
    if (markers.length) { mapRef.current.setBounds(bounds); clustererRef.current.addMarkers(markers); }
  }, [places, phase]);

  useEffect(() => {
    if (phase !== 'ready' || !selected) return;
    const { maps } = window.kakao;
    const position = new maps.LatLng(selected.lat, selected.lng);
    const pin = document.createElement('div');
    pin.style.cssText = 'display:flex;flex-direction:column;align-items:center;pointer-events:none';
    const label = document.createElement('div');
    label.style.cssText = 'padding:6px 10px;border-radius:8px;background:#C5532D;color:#fff;font-size:12px;font-weight:700;white-space:nowrap;max-width:200px;overflow:hidden;text-overflow:ellipsis;box-shadow:0 2px 6px rgba(0,0,0,.25)';
    label.textContent = selected.name;
    const tip = document.createElement('div');
    tip.style.cssText = 'border:6px solid transparent;border-top-color:#C5532D;border-bottom:0';
    pin.append(label, tip);
    const overlay = new maps.CustomOverlay({ position, content: pin, yAnchor: 1, zIndex: 10 });
    overlay.setMap(mapRef.current);
    if (follow) {
      if (mapRef.current.getLevel() > 3) mapRef.current.setLevel(3);
      mapRef.current.setCenter(position);
    }
    return () => overlay.setMap(null);
  }, [selected, follow, phase]);

  useEffect(() => {
    if (phase !== 'ready' || !boxRef.current) return;
    const observer = new ResizeObserver(() => mapRef.current.relayout());
    observer.observe(boxRef.current);
    return () => observer.disconnect();
  }, [phase]);

  if (phase === 'failed') {
    return (
      <p role="status" className="my-2 self-start rounded-lg border border-line bg-surface-sunken p-4 text-sm text-ink-2 break-keep lg:order-2 lg:my-0">
        지도를 불러오지 못했어요. 목록과 검색은 그대로 쓸 수 있어요.
      </p>
    );
  }
  return (
    // 모바일은 지도를 위에 붙여 두고 목록이 그 아래로 지나간다.
    <div className="sticky top-14 z-20 -mx-5 bg-surface-base px-5 py-2 lg:top-20 lg:z-0 lg:order-2 lg:m-0 lg:self-start lg:p-0">
    <div className="relative h-[34dvh] min-h-52 overflow-hidden rounded-lg border border-line bg-surface-sunken lg:h-[calc(100dvh-7rem)]">
      <div ref={boxRef} className="h-full w-full" aria-label="음식점 · 카페 지도. 같은 가게를 목록에서도 고를 수 있어요." role="region" />
      {phase === 'loading' && <p role="status" className="absolute inset-0 flex items-center justify-center bg-surface-sunken text-sm text-ink-2">지도를 불러오는 중이에요…</p>}
    </div>
    </div>
  );
}
