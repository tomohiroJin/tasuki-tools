/**
 * 端末に覚える「面ごとの色の並び」の、生の項目の列との行き来（#725 設計 §4.9）。純粋判断で、端末を読まない。
 *
 * 保存の項目は `{ sides, colors }` だけ。出目・合計・名前・伏せたか・個数・修正値は持たない。
 * 読むときは検証して捨て、書くときは振った面の項目だけを差し替えて、ほかの生の項目はそのまま残す
 * （別の版の画面が書いた項目を壊さない。`@tasuki/web-kit/device` の `versioned-list.ts` の契約）。
 */
import { DICE_SIDES, TERM_COLORS, type DiceSides, type RollSpec, type TermColor } from '@tasuki/dice-core';
import { MAX_REMEMBERED_COLORS, rememberColors, type FaceColors } from './draft';

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

const isSides = (x: unknown): x is DiceSides => DICE_SIDES.some((s) => s === x);

/** 覚えた色の 1 つ。色の名前か、おまかせ（`auto`） */
const isColor = (x: unknown): x is TermColor => TERM_COLORS.some((c) => c === x);

/** 生の項目 1 つの面。面が `DICE_SIDES` の外・記録の形でないなら null（その面の項目ではない） */
function sidesOf(raw: unknown): DiceSides | null {
  return isRecord(raw) && isSides(raw.sides) ? raw.sides : null;
}

/** 生の項目の列から、検証を通った色の並びを取り出す。知らない面・知らない色は捨て、並びが空になった面は無いものとし、7 色目からは捨てる */
export function faceColorsFromItems(rawItems: readonly unknown[]): FaceColors {
  const result: Partial<Record<DiceSides, readonly TermColor[]>> = {};
  for (const raw of rawItems) {
    const sides = sidesOf(raw);
    if (sides === null || !isRecord(raw) || !Array.isArray(raw.colors)) continue;
    if (result[sides] !== undefined) continue;
    const colors = (raw.colors as unknown[]).filter(isColor).slice(0, MAX_REMEMBERED_COLORS);
    if (colors.length > 0) result[sides] = colors;
  }
  return result;
}

/** 振った式の面の項目だけを差し替え、ほかの生の項目はそのまま残した列（別の版の画面が書いた項目を壊さない） */
export function itemsAfterRoll(rawItems: readonly unknown[], spec: RollSpec): unknown[] {
  const rolled = rememberColors({}, spec);
  const rolledSides = new Set<DiceSides>(spec.terms.map((t) => t.sides));
  const kept = rawItems.filter((raw) => {
    const sides = sidesOf(raw);
    return sides === null || !rolledSides.has(sides);
  });
  const written = [...rolledSides].map((sides) => ({ sides, colors: rolled[sides] ?? [] }));
  return [...kept, ...written];
}
