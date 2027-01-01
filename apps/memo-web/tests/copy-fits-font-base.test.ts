/**
 * UI の文言は書体の常用の層（base）に収める（`packages/ui/README.md`）。
 * **ここが見るのは `src/copy.ts` と memo-core の文言表だけである。** 画面に直書きした文言は
 * `tests/rendered-text-fits-font-base.test.tsx` が拾う。
 */
import { describe, expect, it } from 'vitest';
import { MEMO_ERROR_CODES, memoErrorMessageFor } from '@tasuki/memo-core';
import * as copy from '../src/copy';
import { baseFaces, outsideBase } from '@tasuki/test-css/font-base';

function allTexts(): string[] {
  const flat = (value: unknown): string[] => {
    if (typeof value === 'string') return [value];
    if (typeof value === 'function') return [(value as (...args: unknown[]) => string)('Ab', 'Cd')];
    if (typeof value === 'object' && value !== null) return Object.values(value).flatMap(flat);
    return [];
  };
  return [...Object.values(copy).flatMap(flat), ...MEMO_ERROR_CODES.map(memoErrorMessageFor)];
}

describe('UI の文言は書体の常用の層に収まる', () => {
  it('Given fonts.css / When 常用の層の面を読む / Then 3 つの太さが見つかる', () => {
    // 0 面のまま下の判定が走ると、どの字も「外れない」ことになって緑に倒れる
    expect([...baseFaces().keys()].sort()).toEqual(['zkgn-400-base.woff2', 'zkgn-500-base.woff2', 'zkgn-700-base.woff2']);
  });

  it('Given メモの文言とエラーの文言 / When 常用の層の範囲に当てる / Then 外れる字は無い', () => {
    const texts = allTexts();
    expect(outsideBase(texts)).toEqual([]);
    expect(texts.length).toBeGreaterThan(20);
  });

  it('対照: 検査は base 層に無い字を拾う（拾えない検査は常に緑になる）', () => {
    expect(outsideBase(['議論'])).not.toEqual([]);
  });
});
