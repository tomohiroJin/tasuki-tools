/**
 * カットインを出す振りの判定（#725・設計 §12.6）。純粋関数で、wire には載せない
 * （全員が同じ出目から同じ判定をする）。乱数・時計は読まない。
 *
 * **伏せた出目が漏れない**: 値が 1 つでも欠けた入力（他人の伏せた未公開の振り）は `null`。
 * `secret` の振りに出さない判断（本人・公開後も出さない）は呼ぶ側（画面）が持つ。
 */
import type { DieView } from "./projection.js";

export type DiceCutInKind = "all-max" | "all-min" | "doubles";

/**
 * 2 個以上で判定する。全部が各面の最大 → `all-max`、全部 1 → `all-min`、全部同じ面で同じ出目 → `doubles`。
 * 両方に当たれば `all-max`・`all-min` を優先する。値が欠けたら `null`。D100 は 1〜100 の 1 個として数える。
 */
export function cutInKindOf(dice: readonly DieView[]): DiceCutInKind | null {
  if (dice.length < 2) return null;
  const first = dice[0]!;
  let allMax = true;
  let allMin = true;
  let sameFace = true;
  for (const die of dice) {
    if (die.value === undefined) return null;
    if (die.value !== die.sides) allMax = false;
    if (die.value !== 1) allMin = false;
    if (die.sides !== first.sides || die.value !== first.value) sameFace = false;
  }
  if (allMax) return "all-max";
  if (allMin) return "all-min";
  return sameFace ? "doubles" : null;
}
