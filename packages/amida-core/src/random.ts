/**
 * 乱数のポート（#735）。**乱数の権威はサーバー**で、ドメインは引数で受ける
 * （`scripts/audit-domain-side-effects.mjs`。`docs/adr/0026`）。
 */

/** `randomInt(n)` は `[0, n)` の整数を一様に返す。 */
export interface RandomSource {
  randomInt(maxExclusive: number): number;
}

/** 乱数源が契約（`[0, n)` の整数）を破ったら undefined */
export function drawIndex(random: RandomSource, maxExclusive: number): number | undefined {
  const v = random.randomInt(maxExclusive);
  return Number.isInteger(v) && v >= 0 && v < maxExclusive ? v : undefined;
}
