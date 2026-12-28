import { useMediaQuery } from './use-media-query.js';

const QUERY = '(prefers-reduced-motion: reduce)';

/**
 * 動きを減らす設定か。**rAF の回転は CSS の一括の手当ての外**なので、JS が自分で止める。
 * 設定は実行中にも変わりうるので、変化を購読する。
 * timer-web の `use-reduced-motion` は書き方が違うので寄せていない。
 */
export function usePrefersReducedMotion(): boolean {
  return useMediaQuery(QUERY);
}
