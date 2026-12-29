import { describe, expect, it } from 'vitest';
import { anchorOf, restoreScrollTop } from '../src/result/log-scroll';
import type { LogRowBox } from '../src/result/log-scroll';

const rows = (heights: Record<string, number>): LogRowBox[] => {
  let top = 0;
  return Object.entries(heights).map(([id, height]) => {
    const row = { id, top, height };
    top += height;
    return row;
  });
};

/**
 * @requirements #725 設計 §12.3（ログは自分の領域でスクロールし、読んでいる位置を勝手に動かさない）
 */
describe('anchorOf', () => {
  const base = [
    { id: 'a', top: 0, height: 40 },
    { id: 'b', top: 40, height: 40 },
  ];

  it('Given いちばん上を見ている / When 錨を取る / Then null', () => {
    expect(anchorOf(base, 0)).toBeNull();
  });

  /** @requirements #896（先頭の行の上に件数の知らせがあるとき、知らせの範囲はいちばん上） */
  it.each([30, 67])('Given 先頭の行の上端が 67px / When 上端より下へ送っていない（%ipx） / Then null（いちばん上を見ている）', (scrollTop) => {
    expect(anchorOf([{ id: 'a', top: 67, height: 79 }], scrollTop)).toBeNull();
  });

  it('Given 先頭の行の上端が 67px / When その行を読み進めた / Then その行が錨', () => {
    expect(anchorOf([{ id: 'a', top: 67, height: 79 }], 68)).toEqual({ rowId: 'a', offsetPx: -1 });
  });

  it('Given 2 行目の途中まで読み進めた / When 錨を取る / Then 見えている先頭の行と、領域の上端からの距離', () => {
    expect(anchorOf(base, 50)).toEqual({ rowId: 'b', offsetPx: -10 });
  });

  it('Given 3 行あり 2 行目の途中まで読み進めた / When 錨を取る / Then 上にはみ出している 2 行目が錨（次の行ではない）', () => {
    expect(anchorOf(rows({ a: 40, b: 40, c: 40 }), 50)).toEqual({ rowId: 'b', offsetPx: -10 });
  });

  it('Given 行が無い / When 錨を取る / Then null', () => {
    expect(anchorOf([], 30)).toBeNull();
  });

  it('Given 末尾を越えて読んでいる / When 錨を取る / Then 最後の行', () => {
    expect(anchorOf(base, 500)).toEqual({ rowId: 'b', offsetPx: -460 });
  });
});

describe('restoreScrollTop', () => {
  it('Given 錨 b / When 上に 60px の行が足されて b の top が 100 / Then 110', () => {
    const after = [
      { id: 'n', top: 0, height: 60 },
      { id: 'a', top: 60, height: 40 },
      { id: 'b', top: 100, height: 40 },
    ];
    expect(restoreScrollTop({ rowId: 'b', offsetPx: -10 }, after)).toBe(110);
  });

  it('Given 錨 b / When b より上の行が公開で 30px 高くなる / Then b の新しい top + 10（高さの差でなく行で合わせる）', () => {
    const after = rows({ a: 70, b: 40 });
    expect(restoreScrollTop({ rowId: 'b', offsetPx: -10 }, after)).toBe(after[1]!.top + 10);
  });

  it('Given 錨の行が消えた / When 戻す / Then 最後の行の top', () => {
    const after = rows({ x: 40, y: 40 });
    expect(restoreScrollTop({ rowId: 'gone', offsetPx: -5 }, after)).toBe(40);
  });

  it('Given 錨が null / When 行が足される / Then 0（新しい行が見える）', () => {
    expect(restoreScrollTop(null, rows({ n: 60, a: 40 }))).toBe(0);
  });

  /** @requirements #896（いちばん上の範囲〔先頭の行の上端まで〕で少し送った手を、描き直しで引き戻さない） */
  it.each([
    ['行が足されない描き直し', [{ id: 'a', top: 24, height: 79 }], 10],
    ['上に行が足される（先頭の行の上端は同じ）', [{ id: 'n', top: 24, height: 79 }, { id: 'a', top: 103, height: 79 }], 10],
    ['知らせが消える（先頭の行の上端が 0）', [{ id: 'a', top: 0, height: 79 }], 0],
    ['行が無い', [], 0],
  ])('Given 錨が null で 10px 送っている / When %s / Then いまの位置を先頭の行の上端で頭打ちにする', (_label, after, expected) => {
    expect(restoreScrollTop(null, after, 10)).toBe(expected);
  });

  it('Given 錨が null で先頭の行の上端より下の位置 / When 戻す / Then 先頭の行の上端まで（新しい行を上に隠さない）', () => {
    expect(restoreScrollTop(null, [{ id: 'a', top: 24, height: 79 }], 60)).toBe(24);
  });

  it('Given 錨の行が消えて行も無い / When 戻す / Then 0', () => {
    expect(restoreScrollTop({ rowId: 'gone', offsetPx: 0 }, [])).toBe(0);
  });

  it('Given 計算が負になる / When 戻す / Then 0 を下回らない', () => {
    expect(restoreScrollTop({ rowId: 'a', offsetPx: 20 }, rows({ a: 40 }))).toBe(0);
  });
});
