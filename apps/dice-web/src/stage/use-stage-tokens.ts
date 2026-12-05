/**
 * 舞台が使うトークン（色・書体・区画の間）を、実行時に計算済みの様式から読む（#725 3D の Task 6）。
 * 同期フックの層（`getComputedStyle` に触れる）。色の値は `palette.css` の `--dice-*`・`--felt-*`・`--ivory`・`--coal` の 1 か所を共用し、
 * ここへ写さない。**読めない（`#rrggbb` でない・書体が空）なら null**（別の色で代えず、呼ぶ側が数字の盤へ戻す）。
 */
import { useLayoutEffect, useState, type RefObject } from 'react';
import { lengthToPx } from './camera-fit';
import { stageTokensFrom, type StageTokens } from './stage-colors';

/** 区画の間のトークン（`--space-2`）が読めないときの間（px）。数字の盤の `gap` とは別の、舞台の中の区画の間 */
export const FALLBACK_GAP_PX = 8;

export interface StageTokenSet {
  readonly tokens: StageTokens;
  readonly gapPx: number;
}

/** 要素の計算済みの様式から、舞台のトークンを読む。読めなければ null */
export function readStageTokens(element: Element): StageTokenSet | null {
  const style = getComputedStyle(element);
  const tokens = stageTokensFrom((name) => style.getPropertyValue(name));
  if (tokens === null) return null;
  const rootFontPx = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
  const gapPx = lengthToPx(style.getPropertyValue('--space-2'), Number.isFinite(rootFontPx) ? rootFontPx : 16) ?? FALLBACK_GAP_PX;
  return { tokens, gapPx };
}

/** 置いた直後に 1 度だけ読む（値は変わらない）。読めなければ `onInvalid` を呼ぶ */
export function useStageTokens(ref: RefObject<HTMLElement | null>, onInvalid: () => void): StageTokenSet | null {
  const [set, setSet] = useState<StageTokenSet | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null) return;
    const read = readStageTokens(element);
    if (read === null) onInvalid();
    else setSet(read);
    // 1 度だけ読む（トークンは実行中に変わらない）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return set;
}
