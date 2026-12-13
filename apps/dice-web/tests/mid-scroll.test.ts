/**
 * @requirements #769 レビュー 5 回目 1・4（広い幅のログのタブで、送る場所を中ほどの 1 つにする判断と、続きの有無）
 */
import { describe, expect, it } from 'vitest';
import { midScrollNeeded, moreAboveOf, moreBelowOf } from '../src/result/mid-scroll';

describe('midScrollNeeded（中ほどが送るか）', () => {
  // 一覧の下限 120 + 間 11 + 書き出し 98 = 229
  const base = { listFloor: 120, gap: 11, exportHeight: 98 };

  it('Given 中ほどが「一覧の下限＋間＋書き出し」より低い / When 判断する / Then 中ほどが送る', () => {
    expect(midScrollNeeded({ ...base, panelHeight: 197 })).toBe(true);
    expect(midScrollNeeded({ ...base, panelHeight: 228 })).toBe(true);
  });

  it('Given 中ほどが「一覧の下限＋間＋書き出し」以上 / When 判断する / Then 一覧が自分で送る（中ほどは送らない）', () => {
    expect(midScrollNeeded({ ...base, panelHeight: 229 })).toBe(false);
    expect(midScrollNeeded({ ...base, panelHeight: 436 })).toBe(false);
  });

  it('Given 端数の差（0.5px 以内） / When 判断する / Then 送らない側（100% の配置を動かさない）', () => {
    expect(midScrollNeeded({ ...base, panelHeight: 228.6 })).toBe(false);
  });

  it('Given 書き出しが高くなった（知らせ） / When 判断する / Then 下限が上がり、送る側へ傾く', () => {
    expect(midScrollNeeded({ ...base, panelHeight: 240 })).toBe(false);
    expect(midScrollNeeded({ ...base, panelHeight: 240, exportHeight: 150 })).toBe(true);
  });
});

describe('midScrollNeeded（持ち帰りの帯の高さ・#766 と #769 の合わせ方）', () => {
  // 一覧の下限 120 + 間 11 + 書き出し 98 = 229。帯が 214 なら、一覧の窓は帯より高くなければならず 214 + 11 + 98 = 323
  const base = { listFloor: 120, gap: 11, exportHeight: 98 };

  it('Given 帯が一覧の下限より高く、中ほどが「帯＋間＋書き出し」より低い / When 判断する / Then 中ほどが送る（帯が一覧の窓を埋めない）', () => {
    expect(midScrollNeeded({ ...base, bandHeight: 214, panelHeight: 286 })).toBe(true);
    expect(midScrollNeeded({ ...base, bandHeight: 214, panelHeight: 322 })).toBe(true);
  });

  it('Given 中ほどが「帯＋間＋書き出し」以上 / When 判断する / Then 一覧が自分で送る', () => {
    expect(midScrollNeeded({ ...base, bandHeight: 214, panelHeight: 323 })).toBe(false);
    expect(midScrollNeeded({ ...base, bandHeight: 214, panelHeight: 436 })).toBe(false);
  });

  it('Given 帯が一覧の下限より低い・帯が無い / When 判断する / Then 下限で決まる（帯の有無で配置を動かさない）', () => {
    expect(midScrollNeeded({ ...base, bandHeight: 100, panelHeight: 229 })).toBe(false);
    expect(midScrollNeeded({ ...base, bandHeight: 0, panelHeight: 228 })).toBe(true);
  });
});

describe('moreBelowOf（続きが下にあるか）', () => {
  it('Given 下に隠れた行がある / When 見る / Then true', () => {
    expect(moreBelowOf({ scrollTop: 0, clientHeight: 200, scrollHeight: 500 })).toBe(true);
    expect(moreBelowOf({ scrollTop: 100, clientHeight: 200, scrollHeight: 500 })).toBe(true);
  });

  it('Given 末尾まで送った・端数 1px 以内 / When 見る / Then false', () => {
    expect(moreBelowOf({ scrollTop: 300, clientHeight: 200, scrollHeight: 500 })).toBe(false);
    expect(moreBelowOf({ scrollTop: 299.5, clientHeight: 200, scrollHeight: 500 })).toBe(false);
  });

  it('Given 全部入っている / When 見る / Then false', () => {
    expect(moreBelowOf({ scrollTop: 0, clientHeight: 500, scrollHeight: 500 })).toBe(false);
  });
});

describe('moreAboveOf（上に続きがあるか）', () => {
  it('Given 先頭まで送った（scrollTop 0〜1） / When 見る / Then 上に続きは無い', () => {
    expect(moreAboveOf({ scrollTop: 0 })).toBe(false);
    expect(moreAboveOf({ scrollTop: 1 })).toBe(false);
  });

  it('Given 先頭から送った / When 見る / Then 上に続きがある', () => {
    expect(moreAboveOf({ scrollTop: 2 })).toBe(true);
    expect(moreAboveOf({ scrollTop: 386 })).toBe(true);
  });
});
