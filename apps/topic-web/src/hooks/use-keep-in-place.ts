/**
 * 一覧か場のお題が変わったとき、触っている所の画面の上の位置が変わらないように、動いた分だけページを送る（#448）。
 * ほかの人が場に出すと上の札の背丈が変わり、並べ替えると行が動く。そのまま指を下ろすと別の所に当たる。
 * 自分の「上へ」「下へ」も同じ道で、同じ場所で続けて押せる。
 *
 * 基準は呼び出し側が指す要素（触っていなければ null）。
 *
 * - **基準が画面の中にある描画でだけ**自分で送る。その描画の間はブラウザのスクロールアンカーを切り、描き終えたら戻す。
 *   切らないと二重に送られ、触っている行が動かない並べ替えでは、ブラウザがほかの行を追って画面がずれる
 * - 基準が画面の外にあるとき（足した後や行を開いた後に、下へ送って読んでいる）は何もせず、ブラウザのアンカーに任せる
 */
import { useEffect, useLayoutEffect, useRef } from 'react';

/** 画面に見えていれば上端の位置、見えていなければ null */
function visibleTop(element: HTMLElement): number | null {
  const rect = element.getBoundingClientRect();
  return rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight ? rect.top : null;
}

const ANCHOR = 'overflow-anchor';

/** `watched` のどれかが変わった描画でだけ送る */
export function useKeepInPlace(watched: readonly unknown[], anchor: () => HTMLElement | null): void {
  const seenRef = useRef(watched);
  const frameRef = useRef(0);

  // 描く直前（DOM を変える前）の位置。押した時でなくここで測る（返事を待つ間のスクロールやほかの操作を数えない）
  const changed = watched.some((value, i) => value !== seenRef.current[i]);
  const element = changed ? anchor() : null;
  const before = element === null ? null : visibleTop(element);
  if (before !== null) {
    // DOM を変える前に切る。戻すのは、描いた結果が画面に出た後（次の次の描画）
    const style = document.documentElement.style;
    style.setProperty(ANCHOR, 'none');
    cancelAnimationFrame(frameRef.current);
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = requestAnimationFrame(() => style.removeProperty(ANCHOR));
    });
  }

  // 部品が外れた時も必ず戻す
  useEffect(
    () => () => {
      cancelAnimationFrame(frameRef.current);
      document.documentElement.style.removeProperty(ANCHOR);
    },
    [],
  );

  useLayoutEffect(() => {
    seenRef.current = watched;
    if (element === null || before === null || !element.isConnected) return;
    const moved = element.getBoundingClientRect().top - before;
    if (moved !== 0) window.scrollBy(0, moved);
  });
}
