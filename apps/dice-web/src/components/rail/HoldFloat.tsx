/**
 * 押している札の上に、段の札を画面に対して固定で出す（#907）。
 *
 * 一覧の `overflow`・`mask-image` は固定配置の子も切るので、`body` の直下へ出す。読み上げは一覧の側が持つ（ここは隠す）。
 * 端との間は置き場の内側の余白（`input.css`）が持つので、ここは箱を画面の中へ寄せるだけ。
 */
import { useLayoutEffect, useRef, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { RollPower } from '@tasuki/dice-core';
import { HoldBadge } from './HoldBadge';

export function HoldFloat({ power, anchor }: { readonly power: RollPower; readonly anchor: RefObject<HTMLElement | null> }) {
  const ref = useRef<HTMLDivElement>(null);
  // 段の名前で幅が変わるので、段が進むたびに置き直す。押したまま一覧やページが送られると札が動くので、出している間はそれにも付いていく
  useLayoutEffect(() => {
    const place = (): void => {
      const box = ref.current;
      const target = anchor.current;
      if (box === null || target === null) return;
      const at = target.getBoundingClientRect();
      const rightmost = document.documentElement.clientWidth - box.offsetWidth;
      box.style.left = `${Math.max(0, Math.min(at.left + (at.width - box.offsetWidth) / 2, rightmost))}px`;
      box.style.top = `${Math.max(0, at.top - box.offsetHeight)}px`;
    };
    place();
    const listeners = new AbortController();
    const { signal } = listeners;
    window.addEventListener('scroll', place, { capture: true, passive: true, signal });
    window.addEventListener('resize', place, { signal });
    return () => listeners.abort();
  }, [power, anchor]);
  return createPortal(
    <div ref={ref} className="dice-hold-float" aria-hidden="true">
      <HoldBadge power={power} />
    </div>,
    document.body,
  );
}
