/**
 * 一覧か場のお題が変わったとき、触っている所の画面の上の位置が変わらないように、動いた分だけページを送る（#448）。
 * ほかの人が場に出すと上の札の背丈が変わり、並べ替えると行が動く。そのまま指を下ろすと別の所に当たる。
 *
 * 基準は、自分の「上へ」「下へ」を待っている間は押したボタン、それ以外は呼び出し側が指す要素
 * （触っていなければ null）。基準が画面の外にあるときは送らない。ページが短くて送れないときは、何も起きない。
 *
 * ブラウザのスクロールアンカーと二重に効かないように、触っている間はアンカーを切る（index.css）。
 */
import { useCallback, useLayoutEffect, useRef } from 'react';

interface Options {
  /** これのどれかが変わった描画でだけ送る */
  readonly watched: readonly unknown[];
  readonly anchor: () => HTMLElement | null;
  /** この描画に、自分の移動の結果が映ったか */
  readonly landed: (key: { id: string; toIndex: number }) => boolean;
}

/** 画面に見えていれば上端の位置、見えていなければ null */
function visibleTop(element: HTMLElement): number | null {
  const rect = element.getBoundingClientRect();
  return rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight ? rect.top : null;
}

export function useKeepInPlace({ watched, anchor, landed }: Options) {
  const mineRef = useRef<{ element: HTMLElement; key: { id: string; toIndex: number } } | null>(null);
  const seenRef = useRef(watched);

  // 描く直前（DOM を変える前）の位置。押した時でなくここで測る（返事を待つ間のスクロールやほかの操作を数えない）
  const changed = watched.some((value, i) => value !== seenRef.current[i]);
  const mine = mineRef.current;
  const element = changed ? (mine?.element.isConnected === true ? mine.element : anchor()) : null;
  const before = element === null ? null : visibleTop(element);

  useLayoutEffect(() => {
    seenRef.current = watched;
    if (mine !== null && mineRef.current === mine && landed(mine.key)) mineRef.current = null;
    if (element === null || before === null || !element.isConnected) return;
    const moved = element.getBoundingClientRect().top - before;
    if (moved !== 0) window.scrollBy(0, moved);
  });

  return {
    keep: useCallback((pressed: HTMLElement, key: { id: string; toIndex: number }) => {
      mineRef.current = { element: pressed, key };
    }, []),
    forget: useCallback(() => {
      mineRef.current = null;
    }, []),
  };
}
