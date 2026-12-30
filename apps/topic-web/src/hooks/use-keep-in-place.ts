/**
 * 自分の操作で要素が動いたとき、画面の上の位置が変わらないように、動いた分だけページを送る（#448）。
 * 「上へ」「下へ」を同じ場所で続けて押せるようにするため。ページが短くて送れないときは、何も起きない。
 *
 * ほかの人の操作では送らない: 覚えておくのは自分の操作の 1 件だけで、その結果が映った描画でだけ送る。
 */
import { useCallback, useLayoutEffect, useRef } from 'react';

interface Pending {
  readonly element: HTMLElement;
  /** この描画に、自分の操作の結果が映ったか */
  readonly landed: () => boolean;
}

export function useKeepInPlace(landed: (key: { id: string; toIndex: number }) => boolean) {
  const pendingRef = useRef<Pending | null>(null);
  const landedRef = useRef(landed);
  landedRef.current = landed;

  // 描く直前（DOM を変える前）の位置。押した時でなくここで測る（返事を待つ間のスクロールやほかの操作を数えない）
  const pending = pendingRef.current;
  const before = pending?.element.isConnected === true ? pending.element.getBoundingClientRect().top : null;

  useLayoutEffect(() => {
    if (pending === null || pendingRef.current !== pending || !pending.landed()) return;
    pendingRef.current = null;
    if (before === null) return;
    const moved = pending.element.getBoundingClientRect().top - before;
    if (moved !== 0) window.scrollBy(0, moved);
  });

  return {
    keep: useCallback((element: HTMLElement, key: { id: string; toIndex: number }) => {
      pendingRef.current = { element, landed: () => landedRef.current(key) };
    }, []),
    forget: useCallback(() => {
      pendingRef.current = null;
    }, []),
  };
}
