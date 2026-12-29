/**
 * 振る内容の型（#725）。
 */

/** 使えるダイスの面の数。 */
export const DICE_SIDES = [4, 6, 8, 10, 12, 20, 100] as const;
export type DiceSides = (typeof DICE_SIDES)[number];

/** ダイスの色。式の値には関わらず、見た目だけを決める。 */
export const DICE_COLORS = ["ruby", "sapphire", "emerald", "amethyst", "amber", "clear"] as const;
export type DiceColor = (typeof DICE_COLORS)[number];

/** 項の色の「おまかせ」。1 個ずつ色を変える（振りの中の通し番号で `DICE_COLORS` を回す。`assignDiceColors`）。 */
export const AUTO_COLOR = "auto" as const;

/** 項に付けられる色。具体的な色か、おまかせ。配られるダイスは必ず具体的な色（`DiceColor`）を持つ。 */
export const TERM_COLORS = [...DICE_COLORS, AUTO_COLOR] as const;
export type TermColor = (typeof TERM_COLORS)[number];

/**
 * 「振る」の強さ（#900）。**見た目（転がりの計算）だけを変える**。出目・乱数の引き方・転がる長さには効かない。
 * 弱い順に並べる（画面の段の表示がこの順を使う）。強さごとの数は画面の舞台が持つ。
 */
export const ROLL_POWERS = ["soft", "normal", "strong"] as const;
export type RollPower = (typeof ROLL_POWERS)[number];
/** 指定が無いときの強さ。画面は、これのときコマンドに載せない（古いサーバーは余計な項目を拒む） */
export const DEFAULT_ROLL_POWER = "normal" satisfies RollPower;

/** 同じ面・同じ色のダイスの束（`NdM`）。色が `auto` の項は、ダイス 1 個ずつ色が違う。 */
export interface Term {
  readonly count: number;
  readonly sides: DiceSides;
  readonly color: TermColor;
}

/** 1 回に振る内容。項の並びと、末尾の修正値。 */
export interface RollSpec {
  readonly terms: readonly Term[];
  readonly modifier: number;
}
