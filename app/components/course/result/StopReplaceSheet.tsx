'use client';

// 장소 교체 시트.
//
// 🔑 AI 를 다시 부르지 않는다. 서버가 그 장소 **주변에서 같은 역할**의 후보를
//    가까운 순으로 뽑아 주고, 사용자는 고르기만 한다.
// 🔑 「원래 자리에서 몇 km」를 같이 보여준다 — 코스에서 가장 중요한 건 동선이라,
//    이름만 보고 고르면 코스가 망가진다.

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { X, Loader2, MapPin } from 'lucide-react';
import type { DbPlace } from '@/lib/weekend-types';
import { checkedLabel } from './dbPlace';

export interface AlternativeSpot {
  contentId: string;
  title: string;
  addr1: string;
  imageUrl?: string;
  detourKm: number;
  dbPlace?: DbPlace;
}

interface Props {
  slug: string;
  editToken: string;
  /** 바꾸려는 장소의 order 와 이름. 제목에 쓴다. */
  order: number;
  currentTitle: string;
  onPick: (contentId: string) => Promise<void>;
  onClose: () => void;
}

export default function StopReplaceSheet({
  slug, editToken, order, currentTitle, onPick, onClose,
}: Props) {
  const [items, setItems] = useState<AlternativeSpot[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeAction = useRef(onClose);
  useEffect(() => { closeAction.current = onClose; }, [onClose]);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); closeAction.current(); }
      if (e.key !== 'Tab') return;
      const focusable = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), [tabindex="0"]') ?? []);
      const first = focusable[0]; const last = focusable.at(-1);
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
      previous?.focus();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(`/api/course/${slug}/alternatives?order=${order}`, {
          headers: { 'x-edit-token': editToken },
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
        });
        const json = await res.json();
        if (cancelled) return;
        if (!res.ok) throw new Error(json.error ?? '주변 장소를 불러오지 못했어요.');
        setItems(json.alternatives as AlternativeSpot[]);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : '주변 장소를 불러오지 못했어요.');
      }
    })();
    return () => { cancelled = true; controller.abort(); };
  }, [slug, order, editToken]);

  const handlePick = async (contentId: string) => {
    if (picking) return;
    setPicking(contentId);
    try {
      await onPick(contentId);
    } finally {
      setPicking(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40"
      onClick={onClose}
      role="presentation"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={`${currentTitle} 대신 갈 곳 고르기`}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md max-h-[80vh] flex flex-col bg-surface-elevated rounded-t-2xl sm:rounded-2xl border border-line shadow-xl"
      >
        <div className="flex items-center gap-3 px-5 py-4 border-b border-line">
          <div className="flex-1 min-w-0">
            <p className="text-xs text-ink-4">이 자리에 대신 갈 곳</p>
            <p className="text-sm font-bold text-ink-1 truncate">{currentTitle}</p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="h-11 w-11 flex items-center justify-center rounded-lg text-ink-3 hover:bg-surface-sunken transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3">
          {error && <p role="alert" className="p-4 text-sm text-red-500 text-center">{error}</p>}

          {/* 🔑 결과와 같은 모양의 뼈대를 먼저 둔다 — 빈 화면이 1.5초 넘게 남으면
              기능이 멈춘 것처럼 보이고, 시연·촬영에도 그대로 찍힌다(2026-09-21 관찰). */}
          {!items && !error && (
            <div aria-busy="true">
              <p className="flex items-center justify-center gap-2 text-sm text-ink-3 pb-3" role="status">
                <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                주변을 찾는 중…
              </p>
              <ul className="space-y-2" aria-hidden="true">
                {Array.from({ length: 3 }, (_, i) => (
                  <li key={i} className="flex items-center gap-3 p-2 rounded-lg border border-line">
                    <div className="w-16 h-16 flex-shrink-0 rounded-md skeleton" />
                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="h-4 w-2/3 rounded-md skeleton" />
                      <div className="h-3 w-1/2 rounded-md skeleton" />
                      <div className="h-3 w-1/3 rounded-md skeleton" />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {items?.length === 0 && (
            <p className="p-8 text-sm text-ink-3 text-center break-keep">
              이 근처에 바꿀 만한 곳을 못 찾았어요. 다른 장소를 바꿔보세요.
            </p>
          )}

          <ul className="space-y-2">
            {items?.map((it) => (
              <li key={it.contentId}>
                <button
                  type="button"
                  onClick={() => handlePick(it.contentId)}
                  disabled={picking !== null}
                  className="w-full flex items-center gap-3 p-2 rounded-lg border border-line text-left hover:border-brand disabled:opacity-60 transition-colors"
                >
                  {/* DB 가게는 대부분 사진이 없다. 빈 칸이 줄지어 보이지 않게 카드처럼 칸을 그리지 않는다. */}
                  {(it.imageUrl || !it.dbPlace) && (
                    <div className="relative w-16 h-16 flex-shrink-0 rounded-md overflow-hidden bg-surface-sunken">
                      {it.imageUrl
                        ? <Image src={it.imageUrl} alt="" fill sizes="64px" className="object-cover" />
                        : <span className="absolute inset-0 flex items-center justify-center text-ink-4"><MapPin size={18} /></span>}
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-ink-1 truncate">{it.title}</p>
                    <p className="text-xs text-ink-3 truncate">{it.addr1}</p>
                    {it.dbPlace && (
                      <>
                        {it.dbPlace.reasons.map((reason) => <p key={reason} className="text-xs text-ink-2 break-keep break-words">{reason}</p>)}
                        <p className="text-xs text-ink-3 break-keep">{checkedLabel(it.dbPlace)}</p>
                      </>
                    )}
                    {/* DB 가게는 이유 문장이 이미 거리를 말하는 경우가 많다. */}
                    {!it.dbPlace?.reasons.some((reason) => reason.includes('직선으로')) && (
                      <p className="text-xs text-ink-4 mt-0.5">원래 자리에서 {it.detourKm}km</p>
                    )}
                  </div>
                  {picking === it.contentId && (
                    <Loader2 size={16} className="animate-spin text-brand flex-shrink-0" aria-hidden="true" />
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
