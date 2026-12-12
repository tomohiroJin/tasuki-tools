/**
 * 持ち帰りに入れる部品の文言（#741）は書体の常用の層（base）に収める（`packages/ui/README.md`）。
 * 層に無い字を使うと 210KB の ext 層が読み込まれる。**「節」「各」は層に無い**ので画面の文言に使わない（「玄関」の「玄」「関」は 2026-12-08 に層へ足した。言葉はそのまま）。
 *
 * 案内の文（入れた後に「どこで見られるか」）も同じ表にある。道具の画面は玄関を「最初の画面」と呼ぶ（「玄関」の字はいまは層にある。2026-12-08 に足した。言葉はそのまま）。
 * ボタンの見える字（`TAKEAWAY_PUT_LABEL`）も同じ。
 */
import { describe, expect, it } from 'vitest';
import { outsideBase } from '@tasuki/test-css/font-base';
import { TAKEAWAY_PUT_LABEL, TAKEAWAY_PUT_NOTE, TAKEAWAY_PUT_OPEN_LINK, TAKEAWAY_PUT_STORED_NOTE, TAKEAWAY_PUT_TEXT } from '../src/room/takeaway-put-button.js';

describe('持ち帰りに入れる部品の文言は書体の常用の層に収まる', () => {
  it('Given 部品の固定の文言 / When 常用の層の範囲に当てる / Then 外れる字は無い', () => {
    expect(outsideBase(Object.values(TAKEAWAY_PUT_TEXT))).toEqual([]);
  });

  it('Given 添え書きと行き先のリンクの字（#766） / When 常用の層の範囲に当てる / Then 外れる字は無い', () => {
    expect(outsideBase([TAKEAWAY_PUT_NOTE, TAKEAWAY_PUT_OPEN_LINK, TAKEAWAY_PUT_STORED_NOTE])).toEqual([]);
  });

  it('Given ボタンの見える字 / When 常用の層の範囲に当てる / Then 外れる字は無い', () => {
    expect(outsideBase(Object.values(TAKEAWAY_PUT_LABEL))).toEqual([]);
  });

  it('Given 層に無いと実測した字 / When 文言に含まれるか見る / Then どの文言にも無い', () => {
    const joined = [...Object.values(TAKEAWAY_PUT_TEXT), ...Object.values(TAKEAWAY_PUT_LABEL)].join('');
    // 「玄」は 2026-12-08 に base 層へ足したので、いまも無い字だけを並べる
    for (const ch of ['節', '各']) expect(joined).not.toContain(ch);
    // 検査そのものが生きている（層に無い字を渡せば外れ字が返る）こと。
    expect(outsideBase(['節各']).length).toBeGreaterThan(0);
  });

  it('Given 入れた後の文 / When 読む / Then どこで見られるかの案内が 1 文入っている', () => {
    expect(TAKEAWAY_PUT_TEXT.stored).toBe('持ち帰りに入れました。選択画面の「持ち帰り」で見られます。');
  });
});
