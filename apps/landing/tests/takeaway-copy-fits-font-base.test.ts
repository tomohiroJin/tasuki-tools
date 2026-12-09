/**
 * 持ち帰りのページと入口（受け皿）の文言（#741・#766）は書体の常用の層（base）に収める（`packages/ui/README.md`）。
 * **「節」「各」は層に無い**ので画面の文言に使わない（「玄関」の字はいまは層にある。2026-12-08 に足した。言葉はそのまま）。数を入れる文は 0・1・12 を当てる。
 */
import { describe, expect, it } from 'vitest';
import { outsideBase } from '@tasuki/test-css/font-base';
import { TAKEAWAY_PANEL_TEXT } from '../src/screens/TakeawayPage.js';
import { TAKEAWAY_TRAY_TEXT } from '../src/screens/TakeawayTray.js';

/** 文字列でない項（数を入れる文の関数）を除いて、固定の文言と、数つきの文（0・1・12）を並べる。 */
function textsOf(table: Record<string, string | ((n: number) => string)>): string[] {
  const out: string[] = [];
  for (const value of Object.values(table)) {
    if (typeof value === 'string') out.push(value);
    else out.push(value(0), value(1), value(12));
  }
  return out;
}

describe('持ち帰りのページと入口の文言は書体の常用の層に収まる', () => {
  it('Given ページの固定の文言と数つきの文 / When 常用の層の範囲に当てる / Then 外れる字は無い', () => {
    expect(outsideBase(textsOf(TAKEAWAY_PANEL_TEXT))).toEqual([]);
  });

  it('Given 入口（受け皿）の固定の文言と数つきの文 / When 常用の層の範囲に当てる / Then 外れる字は無い', () => {
    expect(outsideBase(textsOf(TAKEAWAY_TRAY_TEXT))).toEqual([]);
  });

  it('Given 層に無いと実測した字 / When 文言に含まれるか見る / Then どの文言にも無い', () => {
    const joined = [...textsOf(TAKEAWAY_PANEL_TEXT), ...textsOf(TAKEAWAY_TRAY_TEXT)].join('');
    for (const ch of ['節', '玄', '各']) expect(joined).not.toContain(ch);
  });
});
