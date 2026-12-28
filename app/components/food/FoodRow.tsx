import { useEffect, useRef } from 'react';
import { ChevronDown, MapPin } from 'lucide-react';
import { ROLE_MAP } from '@/lib/course-role';
import { checkedLabel, distanceText, naverMapSearchUrl } from '@/app/components/course/result/dbPlace';
import type { FoodMapPlace } from '@/lib/food-map';

interface Props {
  place: FoodMapPlace;
  meters: number | null;
  open: boolean;
  /** 지도에서 고른 가게면 목록을 이 줄까지 옮긴다. */
  reveal: boolean;
  onToggle: () => void;
}

export default function FoodRow({ place, meters, open, reveal, onToggle }: Props) {
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => { if (reveal) ref.current?.scrollIntoView({ block: 'nearest' }); }, [reveal]);

  const role = ROLE_MAP[place.role === 'cafe' ? 'cafe' : 'food'];
  const detailId = `food-${place.id}`;
  return (
    // 모바일에서는 위쪽 지도와 아래쪽 탭이 화면을 덮고 있어 그만큼 띄워서 멈춘다.
    <li
      ref={ref}
      className={`scroll-mb-24 scroll-mt-[calc(34dvh+5rem)] rounded-lg border bg-surface-elevated lg:scroll-mb-6 lg:scroll-mt-20 ${open ? 'border-brand ring-2 ring-brand/20' : 'border-line'}`}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={detailId}
        className="flex w-full items-start gap-3 rounded-lg p-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        <span className="mt-1.5 h-2.5 w-2.5 flex-shrink-0 rounded-full" style={{ backgroundColor: role.colorHex }} aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-ink-1 break-keep break-words">{place.name}</span>
          <span className="mt-0.5 block text-xs text-ink-3 break-keep">
            {[place.category ?? role.label, meters !== null && distanceText(meters)].filter(Boolean).join(' · ')}
          </span>
          {place.pick && <span className="mt-1 mr-1.5 inline-block rounded-md bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand">이모추가 직접 고른 곳</span>}
          {place.status === '미확인' && <span className="mt-1 inline-block rounded-md border border-line bg-surface-sunken px-2 py-0.5 text-[11px] font-medium text-ink-2">확인 필요</span>}
        </span>
        <ChevronDown size={16} className={`mt-0.5 flex-shrink-0 text-ink-3 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      <div id={detailId} hidden={!open} className="px-3 pb-3 pl-[2.125rem]">
        {open && (
          <>
            <dl className="space-y-1 text-xs text-ink-2 break-keep">
              <div className="flex gap-2"><dt className="w-8 flex-shrink-0 text-ink-3">업종</dt><dd className="min-w-0 break-words">{role.label}{place.category ? ` · ${place.category}` : ''}</dd></div>
              <div className="flex gap-2"><dt className="w-8 flex-shrink-0 text-ink-3">주소</dt><dd className="min-w-0 break-words">{place.address ?? '주소 정보가 없어요'}</dd></div>
              <div className="flex gap-2"><dt className="w-8 flex-shrink-0 text-ink-3">상태</dt><dd className="min-w-0 break-words">{place.status === '영업 중' ? '영업 중 · ' : ''}{checkedLabel(place)}</dd></div>
            </dl>
            <p className="mt-2 text-xs text-ink-3 break-keep">오늘 문을 여는지는 가기 전에 확인해주세요.</p>
            <a
              href={naverMapSearchUrl(place.name, '동작구')}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${place.name} 네이버 지도에서 보기 (새 창)`}
              className="mt-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line bg-surface-elevated px-3 text-xs font-semibold text-ink-2 transition-colors hover:border-brand hover:text-brand"
            >
              <MapPin size={13} strokeWidth={2} aria-hidden="true" />
              네이버 지도에서 보기
            </a>
          </>
        )}
      </div>
    </li>
  );
}
