/**
 * 道具の札の段の割り方（#684）。
 *
 * 札が 7 枚になって、3 列の並びが 3 + 3 + 1 に崩れた。段ごとの枚数の差を 1 枚以内に収め、
 * 枚数ごとの決め打ちを置かない（札を足す・減らすたびに CSS を直さない）。8 枚目（投票・#573）を足しても割り方は変えない。
 *
 * @requirements #684
 */
import { describe, expect, it } from 'vitest';
import { balancedRows, handPlacements } from '../src/hand-rows.js';
import { TOOLS } from '../src/tools.js';

describe('札を段に割る', () => {
  it.each([
    [7, 4, [4, 3]],
    [7, 3, [3, 2, 2]],
    [7, 2, [2, 2, 2, 1]],
    [8, 4, [4, 4]],
    [6, 4, [3, 3]],
    [6, 3, [3, 3]],
    [5, 4, [3, 2]],
    [9, 4, [3, 3, 3]],
    [10, 4, [4, 3, 3]],
    [4, 4, [4]],
    [1, 4, [1]],
    [0, 4, []],
  ])('Given %i 枚・1 段に最大 %i 枚 / When 割る / Then %j', (count, max, expected) => {
    expect(balancedRows(count, max)).toEqual(expected);
  });

  it('Given 1〜40 枚・最大 2〜4 枚 / When 割る / Then 合計は枚数と同じで、段の差は 1 枚以内、最大を超えず、多い段が先に来る', () => {
    for (let count = 1; count <= 40; count += 1) {
      for (const max of [2, 3, 4]) {
        const rows = balancedRows(count, max);
        const where = `${String(count)} 枚・最大 ${String(max)}`;
        expect(rows.reduce((a, b) => a + b, 0), where).toBe(count);
        expect(Math.max(...rows) - Math.min(...rows), where).toBeLessThanOrEqual(1);
        expect(Math.max(...rows), where).toBeLessThanOrEqual(max);
        expect(rows.length, `${where}: 段の数は要る分だけ`).toBe(Math.ceil(count / max));
        expect([...rows].sort((a, b) => b - a), where).toEqual(rows);
      }
    }
  });
});

describe('札ごとの置き場所', () => {
  it('Given 7 枚 / When 置き場所を出す / Then 4 列では 4 + 3 で、短い段は半枚ぶん内へ寄り、段の両端が印になる', () => {
    const p = handPlacements(7);
    // 格子は「最大の枚数 × 2」本の列で、札 1 枚が 2 本ぶんを取る。段の頭の札だけが始まりの列を持つ
    expect(p.map((x) => x.start4)).toEqual([1, null, null, null, 2, null, null]);
    expect(p.map((x) => x.edge4)).toEqual(['start', null, null, 'end', 'start', null, 'end']);
  });

  it('Given 7 枚 / When 置き場所を出す / Then 3 列では 3 + 2 + 2、2 列では 2 + 2 + 2 + 1 で、短い段は中央へ寄る', () => {
    const p = handPlacements(7);
    expect(p.map((x) => x.start3)).toEqual([1, null, null, 2, null, 2, null]);
    expect(p.map((x) => x.start2)).toEqual([1, null, 1, null, 1, null, 2]);
  });

  it('Given 玄関の札（TOOLS・8 枚。#573 で投票を足した） / When 置き場所を出す / Then 4 列は 4 + 4、3 列は 3 + 3 + 2、2 列は 2 + 2 + 2 + 2 で、短い段だけ中央へ寄る', () => {
    expect(TOOLS).toHaveLength(8);
    const p = handPlacements(TOOLS.length);
    expect(balancedRows(TOOLS.length, 4)).toEqual([4, 4]);
    expect(balancedRows(TOOLS.length, 3)).toEqual([3, 3, 2]);
    expect(balancedRows(TOOLS.length, 2)).toEqual([2, 2, 2, 2]);
    expect(p.map((x) => x.start4)).toEqual([1, null, null, null, 1, null, null, null]);
    expect(p.map((x) => x.edge4)).toEqual(['start', null, null, 'end', 'start', null, null, 'end']);
    expect(p.map((x) => x.start3)).toEqual([1, null, null, 1, null, null, 2, null]);
    expect(p.map((x) => x.start2)).toEqual([1, null, 1, null, 1, null, 1, null]);
  });

  it('Given 1 段に 1 枚だけの段 / When 置き場所を出す / Then その札は傾けない（両端の印を付けない）', () => {
    // 5 枚・4 列は 3 + 2。1 枚だけの段は 1 枚のとき
    expect(handPlacements(1).map((x) => x.edge4)).toEqual([null]);
    expect(handPlacements(5).map((x) => x.edge4)).toEqual(['start', null, 'end', 'start', 'end']);
  });

  it('Given 8 枚（札を 1 枚足した）・6 枚（1 枚減らした） / When 置き場所を出す / Then 同じ規則で 4 + 4・3 + 3 になる', () => {
    expect(handPlacements(8).map((x) => x.start4)).toEqual([1, null, null, null, 1, null, null, null]);
    expect(handPlacements(6).map((x) => x.start4)).toEqual([2, null, null, 2, null, null]);
    expect(handPlacements(6).map((x) => x.start3)).toEqual([1, null, null, 1, null, null]);
  });

  /**
   * 置き場所の幾何（#684 のレビュー）。段の不足が 2 枚以上の段（5 枚・4 列の 2 段目など）は、上の例では値が分かれない。
   * 格子は「列の数 × 2」本・札 1 枚が 2 本ぶん。始まりの列から数えて、**左の空きと右の空きが等しい**ことを全部の段で見る。
   */
  it('Given 0〜40 枚・2〜4 列 / When 置き場所を出す / Then どの段も、左の空きと右の空きが同じ本数で、格子からはみ出さない', () => {
    let rowsChecked = 0;
    for (let count = 0; count <= 40; count += 1) {
      const placements = handPlacements(count);
      expect(placements).toHaveLength(count);
      for (const [max, key] of [[2, 'start2'], [3, 'start3'], [4, 'start4']] as const) {
        let index = 0;
        for (const size of balancedRows(count, max)) {
          const where = `${String(count)} 枚・${String(max)} 列・${String(index + 1)} 枚目から ${String(size)} 枚の段`;
          const start = placements[index]![key];
          expect(start, `${where}: 段の頭は始まりの列を持つ`).not.toBeNull();
          for (let i = 1; i < size; i += 1) expect(placements[index + i]![key], `${where}: 段の頭でない札は持たない`).toBeNull();
          const left = start! - 1;
          const right = 2 * max - left - 2 * size;
          expect(left, `${where}: 左の空きは 0 本以上`).toBeGreaterThanOrEqual(0);
          expect(right, `${where}: 左 ${String(left)} 本・右 ${String(right)} 本`).toBe(left);
          index += size;
          rowsChecked += 1;
        }
        expect(index, `${String(count)} 枚・${String(max)} 列: 全部の札を段に置く`).toBe(count);
      }
    }
    // 空振りの歯止め: 不足が 2 枚以上の段（始まりの列が 3 以上）を実際に通っている
    expect(rowsChecked).toBeGreaterThan(500);
    expect(handPlacements(5).map((x) => x.start4)).toEqual([2, null, null, 3, null]);
    expect(handPlacements(1).map((x) => x.start4)).toEqual([4]);
  });
});
