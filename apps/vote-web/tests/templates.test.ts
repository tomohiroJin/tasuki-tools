import { describe, expect, it } from 'vitest';
import { MAX_OPTION_LENGTH, MAX_OPTIONS, MIN_OPTIONS } from '@tasuki/vote-core';
import { TEMPLATES, templateOf } from '../src/templates';

/**
 * ひな形（#765）。押すだけで始まるので、どれもそのまま wire の検証（個数・長さ・重複なし）を通ること。
 */
describe('ひな形', () => {
  it('Given ひな形の一覧 / When 見る / Then 設計の 7 つが、はい／いいえ・同意／反対・いいね／いまいち・1〜5・A／B・A／B／C・続ける／変える／やめるの順に並ぶ', () => {
    expect(TEMPLATES.map((t) => t.title)).toEqual(['はい／いいえ', '同意／反対', 'いいね／いまいち', '1〜5', 'A／B', 'A／B／C', '続ける／変える／やめる']);
    expect(TEMPLATES.map((t) => t.options.join('|'))).toEqual(['はい|いいえ', '同意|反対|どちらでもない', 'いいね|いまいち', '1|2|3|4|5', 'A|B', 'A|B|C', '続ける|変える|やめる']);
  });

  it('Given どのひな形も / When 検証の物差しに当てる / Then 個数・長さ・重複が wire の上限の中', () => {
    for (const t of TEMPLATES) {
      expect(t.options.length).toBeGreaterThanOrEqual(MIN_OPTIONS);
      expect(t.options.length).toBeLessThanOrEqual(MAX_OPTIONS);
      expect(new Set(t.options).size).toBe(t.options.length);
      for (const o of t.options) expect(o.length >= 1 && o.length <= MAX_OPTION_LENGTH).toBe(true);
    }
  });

  it('Given 5 段階 / When 見る / Then 両端の意味（1 が弱い・5 が強い）を添える。親指の絵はいいね／いまいちだけ', () => {
    expect(TEMPLATES.find((t) => t.id === 'scale')?.note).toBe('1 が弱い・5 が強い');
    expect(TEMPLATES.filter((t) => t.thumbs).map((t) => t.id)).toEqual(['thumb']);
  });

  it('Given 候補の並び / When ひな形を探す / Then 完全に同じ並びだけが当たる（順違い・足した・書き換えたは当たらない）', () => {
    expect(templateOf(['はい', 'いいえ'])?.id).toBe('yesNo');
    expect(templateOf(['いいえ', 'はい'])).toBeUndefined();
    expect(templateOf(['はい', 'いいえ', 'たぶん'])).toBeUndefined();
    expect(templateOf(['A', 'B'])?.id).toBe('ab');
    expect(templateOf(['A', 'B', 'C'])?.id).toBe('abc');
  });
});
