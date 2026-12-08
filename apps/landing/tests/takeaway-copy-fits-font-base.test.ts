/**
 * 区画「持ち帰り」の文言（#741）は書体の常用の層（base）に収める（`packages/ui/README.md`）。
 * **「節」「各」は層に無い**ので画面の文言に使わない（「玄関」の字はいまは層にある。2026-12-08 に足した。言葉はそのまま）。数を入れる文は 0・1・12 を当てる。
 */
import { describe, expect, it } from 'vitest';
import { outsideBase } from '@tasuki/test-css/font-base';
import { TAKEAWAY_PANEL_TEXT } from '../src/screens/TakeawayPanel.js';

describe('区画「持ち帰り」の文言は書体の常用の層に収まる', () => {
  it('Given 区画の固定の文言と数つきの文 / When 常用の層の範囲に当てる / Then 外れる字は無い', () => {
    const { pending, ...fixed } = TAKEAWAY_PANEL_TEXT;
    const texts = [...Object.values(fixed), pending(0), pending(1), pending(12)];
    expect(outsideBase(texts)).toEqual([]);
  });

  it('Given 層に無いと実測した字 / When 文言に含まれるか見る / Then どの文言にも無い', () => {
    const { pending, ...fixed } = TAKEAWAY_PANEL_TEXT;
    const joined = [...Object.values(fixed), pending(3)].join('');
    for (const ch of ['節', '玄', '各']) expect(joined).not.toContain(ch);
  });
});
