import { describe, expect, it } from 'vitest';
import { MAX_DESTINATION_LENGTH, MAX_LINES } from '@tasuki/amida-core';
import { clampCount, expandDestinations, lineEstimate, startBlockOf, withTrailingEmpty, withoutTrailingEmpty } from '../src/setup/destinations';

/**
 * @requirements #735 設計 §4.2（行き先の行の展開・列の数・始められない理由）
 */
describe('行き先の行を展開する', () => {
  it('Given 回数 1 の行 / When 展開する / Then 名前のまま（前後の空白は落とす）', () => {
    expect(expandDestinations([{ name: '  レビュー ', count: 1 }])).toEqual(['レビュー']);
  });

  it('Given 回数 3 の行と回数 1 の行 / When 展開する / Then 番号を付けて並べ、行の順を保つ', () => {
    expect(
      expandDestinations([
        { name: '朝会', count: 3 },
        { name: 'ふりかえり', count: 1 },
      ]),
    ).toEqual(['朝会 1', '朝会 2', '朝会 3', 'ふりかえり']);
  });

  it('Given 回数の字が数でない・範囲の外 / When 収める / Then 1〜上限に収まる', () => {
    expect(clampCount(Number.NaN)).toBe(1);
    expect(clampCount(0)).toBe(1);
    expect(clampCount(2.7)).toBe(2);
    expect(clampCount(MAX_LINES + 5)).toBe(MAX_LINES);
  });
});

describe('列の数の見積もり', () => {
  it('Given 行き先 10・割り振る人 5 / When 見積もる / Then 10 列・1 人あたり 2 列・当番なし 0', () => {
    expect(lineEstimate(10, 5)).toEqual({ lines: 10, quota: 2, noDuty: 0 });
  });

  it('Given 行き先 2・割り振る人 3 / When 見積もる / Then 3 列・1 人あたり 1 列・当番なし 1', () => {
    expect(lineEstimate(2, 3)).toEqual({ lines: 3, quota: 1, noDuty: 1 });
  });

  it('Given 行き先 7・割り振る人 3 / When 見積もる / Then 1 人あたりは切り上げ（3 列）', () => {
    expect(lineEstimate(7, 3).quota).toBe(3);
  });

  it('Given 割り振る人 0 / When 見積もる / Then 1 人あたりは 0（割らない）', () => {
    expect(lineEstimate(4, 0)).toEqual({ lines: 4, quota: 0, noDuty: 0 });
  });
});

describe('始められない理由', () => {
  const ok = [{ name: '朝会', count: 2 }];

  it('Given 名前のある行と割り振る人 2 / When 確かめる / Then 始められる', () => {
    expect(startBlockOf(ok, 2)).toBeNull();
  });

  it.each([
    ['行が無い', [], 2, 'no-destinations'],
    ['空白だけの名前', [{ name: '  ', count: 1 }], 2, 'empty-name'],
    ['番号を付けると長すぎる', [{ name: 'あ'.repeat(MAX_DESTINATION_LENGTH - 1), count: 2 }], 2, 'name-too-long'],
    ['割り振る人が居ない', ok, 0, 'no-members'],
    ['列が 1 つ', [{ name: '朝会', count: 1 }], 1, 'too-few'],
    ['列が上限を超える', [{ name: '朝会', count: MAX_LINES }, { name: 'レビュー', count: 1 }], 2, 'too-many'],
  ] as const)('Given %s / When 確かめる / Then %s', (_label, rows, members, block) => {
    expect(startBlockOf(rows, members)).toBe(block);
  });

  it('Given 名前がちょうど上限 / When 確かめる / Then 始められる（境目は含む）', () => {
    expect(startBlockOf([{ name: 'あ'.repeat(MAX_DESTINATION_LENGTH), count: 1 }], 2)).toBeNull();
  });
});

describe('最後の空の欄', () => {
  const empty = { name: '', count: 1 };

  it('Given 最後が埋まっている / When 空の欄を足す / Then 空の欄が 1 つ増える。最後が空ならそのまま（常に 1 つ）', () => {
    expect(withTrailingEmpty([{ name: 'a', count: 2 }])).toEqual([{ name: 'a', count: 2 }, empty]);
    expect(withTrailingEmpty([{ name: 'a', count: 2 }, empty])).toEqual([{ name: 'a', count: 2 }, empty]);
    expect(withTrailingEmpty([])).toEqual([empty]);
    expect(withTrailingEmpty([{ name: '   ', count: 1 }])).toEqual([{ name: '   ', count: 1 }]);
  });

  it('Given 後ろに空の欄が続く / When 外す / Then 末尾の空だけを外し、途中の空は残す（始める前の確かめが拾う）', () => {
    expect(withoutTrailingEmpty([{ name: 'a', count: 1 }, empty, empty])).toEqual([{ name: 'a', count: 1 }]);
    expect(withoutTrailingEmpty([empty, { name: 'b', count: 1 }, empty])).toEqual([empty, { name: 'b', count: 1 }]);
    expect(withoutTrailingEmpty([empty])).toEqual([]);
  });
});
