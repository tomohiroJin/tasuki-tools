/**
 * 札の一覧の上の「押すと何が起きるか」の字。動きを減らす設定でないときは、長押しで強さを選べることも続ける。
 * 長押しの部分は読み上げない（一覧の説明 `HOLD_HINT` が同じことを言う）。
 */
import { PATTERN_HOLD_SUFFIX, PATTERN_TAP_HINT } from '../../copy-input';

export function PatternTapHint({ reducedMotion }: { readonly reducedMotion: boolean }) {
  return (
    <>
      {PATTERN_TAP_HINT}
      {!reducedMotion && <span aria-hidden="true">{PATTERN_HOLD_SUFFIX}</span>}
    </>
  );
}
