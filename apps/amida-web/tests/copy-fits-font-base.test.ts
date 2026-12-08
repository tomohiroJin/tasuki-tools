/**
 * UI の文言は書体の常用の層（base）に収める（`packages/ui/README.md`）。
 *
 * **ここが見るのは `src/copy.ts` と amida-core の文言（エラーの文・持ち出しの字）だけである。** 画面（`.tsx`）に直書きした
 * 文言は、`tests/rendered-text-fits-font-base.test.tsx`（描いた画面の文字を当てる）が拾う。
 * base 層に「縦」「線」「本」「号」「違」「位」が無いので、縦線は「列」と言い換える（`src/copy.ts` の冒頭）。
 */
import { describe, expect, it } from 'vitest';
import { ADJUSTED_NOTE, ADJUSTED_TEXT, AMIDA_ERROR_CODES, NO_DUTY_TEXT, RESULT_COLUMNS, amidaErrorMessageFor, markdownHeading } from '@tasuki/amida-core';
import * as copy from '../src/copy';
import { baseFaces, outsideBase } from '@tasuki/test-css/font-base';

/** 文言の一覧。文字列・表と、名前などを差し込む関数（**ASCII の仮の値で呼んだ結果**。利用者の入力は判定の外）を平たくする。 */
function allTexts(): string[] {
  const fromCopy = Object.values(copy).flatMap((value) => {
    if (typeof value === 'string') return [value];
    if (typeof value === 'function') return [(value as (...args: unknown[]) => string)(2, 'Ab', 'Cd')];
    if (typeof value === 'object' && value !== null) return (Object.values(value) as unknown[]).filter((v): v is string => typeof v === 'string');
    return [];
  });
  // amida-core の字のうち画面に出すのは、エラーの文と手直しの印（「あり」）だけ。
  // 「当番なし」「担当」「第 N 回」は持ち出し（Markdown・CSV）の字で、base 層の外（下の対照の試験）なので画面に出さない
  return [...fromCopy, ...AMIDA_ERROR_CODES.map(amidaErrorMessageFor), ADJUSTED_TEXT];
}

/**
 * @requirements #735（文言は書体の base 層に収める）
 */
describe('UI の文言は書体の常用の層に収まる', () => {
  it('Given fonts.css / When 常用の層の面を読む / Then 3 つの太さが見つかる', () => {
    // 0 面のまま下の判定が走ると、どの字も「外れない」ことになって緑に倒れる
    const faces = [...baseFaces().keys()].sort();
    expect(faces).toEqual(['zkgn-400-base.woff2', 'zkgn-500-base.woff2', 'zkgn-700-base.woff2']);
  });

  it('対照: 検査は base 層に無い字を拾う（「縦線」は外れる）', () => {
    expect(outsideBase(['縦線'])).not.toEqual([]);
  });

  it('対照: amida-core の持ち出しの字（当番なし・担当・第 N 回）は base 層の外。画面はこれらを出さず copy.ts の字を使う', () => {
    expect(outsideBase([NO_DUTY_TEXT])).not.toEqual([]);
    expect(outsideBase([...RESULT_COLUMNS])).not.toEqual([]);
    expect(outsideBase([markdownHeading(3)])).not.toEqual([]);
    // 手直しの注記（「手直しあり」）は収まる（持ち出しだけの字だが、念のため測っておく）
    expect(outsideBase([ADJUSTED_NOTE])).toEqual([]);
  });

  it('Given あみだの文言とエラーの文言 / When 常用の層の範囲に当てる / Then 外れる字は無い', () => {
    const texts = allTexts();
    expect(outsideBase(texts)).toEqual([]);
    // 件数も固定する（`copy.ts` の import が空振りしても緑にしない）
    expect(texts.length).toBeGreaterThan(60);
  });
});
