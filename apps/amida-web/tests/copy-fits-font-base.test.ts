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
  // 持ち出し（Markdown・CSV）の字も画面と同じ言い換え（お休み・メンバー・N 回目）で、下の試験が base 層に収まるかを見る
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

  it('amida-core の持ち出しの字（お休み・列の見出し・N 回目・手直し）も base 層に収まる（玄関の持ち帰り箱と手で選ぶ欄が描く）', () => {
    expect(outsideBase([NO_DUTY_TEXT, ...RESULT_COLUMNS, markdownHeading(3), ADJUSTED_TEXT, ADJUSTED_NOTE])).toEqual([]);
  });

  it('割り振る人の数の文言は、ゲストの枝（＋ゲスト N 人）の字も base 層に収まる（allTexts の仮の値ではゲストの枝を通らない）', () => {
    const withGuests = copy.membersSummaryText(2, 3, 1);
    // 枝を通っていること（通らなければ下の判定は空振りする）
    expect(withGuests).toContain('ゲスト');
    expect(outsideBase([withGuests, copy.membersSummaryText(2, 3)])).toEqual([]);
  });

  it('Given あみだの文言とエラーの文言 / When 常用の層の範囲に当てる / Then 外れる字は無い', () => {
    const texts = allTexts();
    expect(outsideBase(texts)).toEqual([]);
    // 件数も固定する（`copy.ts` の import が空振りしても緑にしない）
    expect(texts.length).toBeGreaterThan(60);
  });
});
