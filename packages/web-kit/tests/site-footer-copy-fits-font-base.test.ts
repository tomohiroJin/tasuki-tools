/**
 * フッターの文言は書体の常用の層（base）に収める（`packages/ui/README.md`）。
 * 外れると ext 層（約 210KB）を全道具の画面で取りに行き、700 の太さは代替の書体になる。
 */
import { describe, expect, it } from 'vitest';
import { SITE_FOOTER_TEXT, SITE_PAGES } from '../src/room/index.js';
import { outsideBase } from '@tasuki/test-css/font-base';

describe('フッターの文言は書体の常用の層に収まる', () => {
  it('Given 常用の層の外の字 / When 当てる / Then 外れる字として返る（対照）', () => {
    expect(outsideBase(['𠮷'])).not.toEqual([]);
  });

  it('Given ページの題と nav の名前と新しいタブの添え書き / When 常用の層に当てる / Then 外れる字は無い', () => {
    const texts = [...SITE_PAGES.map((p) => p.title), SITE_FOOTER_TEXT.navLabel, SITE_FOOTER_TEXT.newTabNote];
    expect(texts.length).toBeGreaterThanOrEqual(6);
    expect(outsideBase(texts)).toEqual([]);
  });
});
