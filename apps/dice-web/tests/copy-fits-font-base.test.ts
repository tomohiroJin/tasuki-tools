/**
 * UI の文言は書体の常用の層（base）に収める（`packages/ui/README.md`）。
 *
 * **ここが見るのは `src/copy.ts` と dice-core の文言表（エラーの文）だけである。** 画面（`.tsx`）に直書きした
 * 文言は、`tests/rendered-text-fits-font-base.test.tsx`（描いた画面の文字を当てる）が拾う。
 */
import { describe, expect, it } from 'vitest';
import { DICE_ERROR_CODES, diceErrorMessageFor } from '@tasuki/dice-core';
import * as copy from '../src/copy';
import { baseFaces, outsideBase } from '@tasuki/test-css/font-base';

/**
 * 文言の一覧。`copy.ts` の文字列・表と、名前などを差し込む関数（**ASCII の仮の値で呼んだ結果**。
 * 利用者の入力は判定の外）を平たくする。
 */
function allTexts(): string[] {
  const fromCopy = Object.values(copy).flatMap((value) => {
    if (typeof value === 'string') return [value];
    if (typeof value === 'function') return [(value as (...args: unknown[]) => string)('Ab', 2, 3)];
    if (typeof value === 'object' && value !== null) return Object.values(value).filter((v): v is string => typeof v === 'string');
    return [];
  });
  return [...fromCopy, ...DICE_ERROR_CODES.filter((code) => !OUTSIDE_IN_CORE.has(code)).map(diceErrorMessageFor)];
}

/**
 * dice-core の文言のうち、base 層の外の字（「色」）を含むもの。文言は dice-core（このアプリの外）の正本なので、
 * ここでは直せない。**既知の例外として 1 件だけ外し、まだ外れていることを下の試験で固定する**
 * （直ったらこの例外が落ちて、外すよう知らせる）。このアプリの形（色は式で選べない）では、この失敗は画面に出ない。
 */
const OUTSIDE_IN_CORE: ReadonlySet<string> = new Set(['DICE_INVALID_COLOR']);

/**
 * @requirements #725 設計 §6.3（文言は書体の base 層に収める）
 */
describe('UI の文言は書体の常用の層に収まる', () => {
  it('Given fonts.css / When 常用の層の面を読む / Then 3 つの太さが見つかる', () => {
    // 0 面のまま下の判定が走ると、どの字も「外れない」ことになって緑に倒れる
    const faces = [...baseFaces().keys()].sort();
    expect(faces).toEqual(['zkgn-400-base.woff2', 'zkgn-500-base.woff2', 'zkgn-700-base.woff2']);
  });

  it('Given ダイスの文言とエラーの文言 / When 常用の層の範囲に当てる / Then 外れる字は無い', () => {
    const texts = allTexts();
    const failures = outsideBase(texts);
    // 件数も固定する（`copy.ts` の import が空振りしても緑にしない）
    expect(failures).toEqual([]);
    expect(texts.length).toBeGreaterThan(30);
  });

  it('Given dice-core の既知の例外 / When 常用の層に当てる / Then まだ外れている（直ったら例外から外す）', () => {
    const excluded = [...OUTSIDE_IN_CORE].map((code) => diceErrorMessageFor(code as (typeof DICE_ERROR_CODES)[number]));
    expect(excluded.length).toBe(OUTSIDE_IN_CORE.size);
    for (const text of excluded) expect(outsideBase([text])).not.toEqual([]);
  });

  it('Given 色の名前の表 / When 引く / Then ダイスの色の全部に日本語の名前がある', () => {
    expect(Object.keys(copy.COLOR_NAMES).sort()).toEqual(['amber', 'amethyst', 'clear', 'emerald', 'ruby', 'sapphire']);
  });
});
