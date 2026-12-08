/**
 * UI の文言は書体の常用の層（base）に収める（`packages/ui/README.md`）。
 *
 * **ここが見るのは `src/copy.ts` と vote-core の文言表（エラーの文）だけである。** 画面（`.tsx`）に直書きした
 * 文言は、`tests/rendered-text-fits-font-base.test.tsx`（描いた画面の文字を当てる）が拾う。
 * 「締」「肢」「立」は base 層に無い（「文」は 2026-12-08 に足した。言葉はそのまま。vote-core の実装と道具の説明で分かった）。締め切る → 開票する、選択肢 → 候補と書く。
 */
import { describe, expect, it } from 'vitest';
import { VOTE_ERROR_CODES, voteErrorMessageFor } from '@tasuki/vote-core';
import * as copy from '../src/copy';
import { baseFaces, outsideBase } from '@tasuki/test-css/font-base';

/**
 * 文言の一覧。`copy.ts` の文字列・表・並びと、名前などを差し込む関数（**ASCII の仮の値で呼んだ結果**。
 * 利用者の入力は判定の外）を平たくする。
 */
function allTexts(): string[] {
  const flat = (value: unknown): string[] => {
    if (typeof value === 'string') return [value];
    if (typeof value === 'number') return [];
    if (typeof value === 'function') return [(value as (...args: unknown[]) => string)('Ab', 2, 3)];
    if (typeof value === 'object' && value !== null) return Object.values(value).flatMap(flat);
    return [];
  };
  return [...Object.values(copy).flatMap(flat), ...VOTE_ERROR_CODES.map(voteErrorMessageFor)];
}

/**
 * @requirements #573 設計 §6（文言が書体の base 層に収まる）
 */
describe('UI の文言は書体の常用の層に収まる', () => {
  it('Given fonts.css / When 常用の層の面を読む / Then 3 つの太さが見つかる', () => {
    // 0 面のまま下の判定が走ると、どの字も「外れない」ことになって緑に倒れる
    const faces = [...baseFaces().keys()].sort();
    expect(faces).toEqual(['zkgn-400-base.woff2', 'zkgn-500-base.woff2', 'zkgn-700-base.woff2']);
  });

  it('Given 投票の文言とエラーの文言 / When 常用の層の範囲に当てる / Then 外れる字は無い', () => {
    const texts = allTexts();
    const failures = outsideBase(texts);
    // 件数も固定する（`copy.ts` の import が空振りしても緑にしない）
    expect(failures).toEqual([]);
    expect(texts.length).toBeGreaterThan(40);
  });

  it('Given 投票の文言 / When 「締」「文」「肢」「立」を探す / Then どれも使っていない', () => {
    const joined = allTexts().join('\n');
    for (const ch of ['締', '文', '肢', '立']) expect(joined).not.toContain(ch);
  });

  it('対照: 検査は base 層に無い字を拾う（拾えない検査は常に緑になる）', () => {
    expect(outsideBase(['議論'])).not.toEqual([]);
    expect(outsideBase(['締'])).not.toEqual([]);
  });
});
