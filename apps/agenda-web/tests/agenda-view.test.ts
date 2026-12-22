/**
 * 盤の文字（#429 spec §7.3・§7.6）。どの局面で何を出すかを、agenda-core の遷移で作った写しで見る。
 */
import { describe, expect, it } from 'vitest';
import {
  backTargetId,
  centerLines,
  clockStyleForPlannedMs,
  clockStyleOf,
  durationClock,
  formatClock,
  driftShort,
  driftTone,
  extensionLine,
  footerParts,
  nextStepName,
  projectedEndClock,
  roundBadge,
  signedDuration,
  returnedTo,
  stepRows,
  wentBack,
  summaryText,
} from '../src/agenda-view';
import { FOOTER_SEPARATOR } from '../src/copy';
import { wallClockText } from '../src/platform/wall-clock';
import { Driver, MIN, idleView } from './support/agenda-states';

/** 2026-10-20 14:00 の手元の時計 */
const WALL = new Date(2026, 9, 20, 14, 0, 0);

/**
 * @requirements #429 spec §7.3（文字の優先順位）・§7.4（色以外の手がかり）
 */
describe('盤の中央の文字', () => {
  it('進行中は残りを m:ss で出す（秒は切り上げ。残り 0.4 秒は 0:01）', () => {
    const d = new Driver([5, 7]);
    expect(centerLines(d.view(1 * MIN)).primary).toBe('4:00');
    expect(centerLines(d.view(5 * MIN - 400)).primary).toBe('0:01');
    expect(centerLines(d.view(1 * MIN)).isOverrun).toBe(false);
  });

  it('オーバー中は「+」が付いて +0:30 で始まり、isOverrun になる（m446）', () => {
    const lines = centerLines(new Driver([5, 7]).view(5 * MIN + 30_000));
    expect(lines.primary).toBe('+0:30');
    expect(lines.isOverrun).toBe(true);
  });

  it('残りがちょうど 0 になったら +0:00（0:00 から切り替わる）', () => {
    const lines = centerLines(new Driver([5]).view(5 * MIN));
    expect(lines.primary).toBe('+0:00');
    expect(lines.isOverrun).toBe(true);
  });

  it('60 分を超える残りも分を繰り上げずに出す', () => {
    expect(centerLines(new Driver([90]).view(0)).primary).toBe('90:00');
  });

  it('押し巻きは 3 通り: 予定より +3 分・予定より −2 分（U+2212）・予定どおり', () => {
    const late = new Driver([5, 7]).extend(3).view(1 * MIN);
    expect(centerLines(late).drift).toBe('予定より +3 分');
    expect(driftTone(late)).toBe('late');
    const early = new Driver([5, 7]).next(3 * MIN).view(3 * MIN);
    expect(centerLines(early).drift).toBe('予定より −2 分');
    expect(driftTone(early)).toBe('early');
    const even = new Driver([5, 7]).view(2 * MIN);
    expect(centerLines(even).drift).toBe('予定どおり');
    expect(driftTone(even)).toBe('even');
  });

  it('巻きも押しと同じ境目で丸める（−30 秒は −1 分・−29 秒は予定どおり・−90 秒は −2 分）', () => {
    // 5 分 + 7 分。1 つ目を早めに終えた分だけ巻く（見込み = 経過 + 7 分）
    const at = (earlyMs: number) => new Driver([5, 7]).next(5 * MIN - earlyMs).view(5 * MIN - earlyMs);
    expect(centerLines(at(30_000)).drift).toBe('予定より \u22121 分');
    expect(driftTone(at(30_000))).toBe('early');
    expect(centerLines(at(29_000)).drift).toBe('予定どおり');
    expect(driftTone(at(29_000))).toBe('even');
    expect(centerLines(at(90_000)).drift).toBe('予定より \u22122 分');
  });

  it('押し巻きは分へ丸める（29 秒の押しは予定どおり・31 秒は +1 分）', () => {
    expect(centerLines(new Driver([5, 7]).view(5 * MIN + 29_000)).drift).toBe('予定どおり');
    expect(centerLines(new Driver([5, 7]).view(5 * MIN + 31_000)).drift).toBe('予定より +1 分');
  });

  it('名前は 40 字でも切らずにそのまま返す（切り詰めは CSS の 2 行）', () => {
    const long = 'あ'.repeat(40);
    const d = new Driver([5]);
    const v = { ...d.view(0), steps: d.view(0).steps.map((x) => ({ ...x, name: long })) };
    expect(centerLines(v).name).toBe(long);
  });

  it('開始前は予定の合計・ステップの数・開始前を出す', () => {
    expect(centerLines(idleView([5], undefined, 6)).name).toBe('今日の進行 1 ステップ × 6 回');
    expect(centerLines(idleView([5], undefined, 6)).name).not.toContain('6 ステップ');
    expect(centerLines(idleView([5, 7], undefined, 3)).name).toBe('今日の進行 2 ステップ × 3 回');
    const lines = centerLines(idleView([5, 7, 1, 40, 7]));
    expect(lines).toEqual({ primary: '60:00', style: 'm:ss', isOverrun: false, name: '今日の進行 5 ステップ', drift: '開始前' });
    expect(driftTone(idleView([5]))).toBe('idle');
  });

  it('終了したら、かかった時間と確定した押し巻きを出す', () => {
    const v = new Driver([5, 5]).next(6 * MIN).next(14 * MIN).view(20 * MIN);
    const lines = centerLines(v);
    expect(lines.primary).toBe('14:00');
    expect(lines.drift).toBe('予定より +4 分');
    expect(lines.isOverrun).toBe(false);
  });
});

describe('盤の下の一行', () => {
  /** 画面が描く並び（次の案内があれば区切りでつなぎ、終了後は空） */
  const line = (v: Parameters<typeof footerParts>[0]): string => {
    const { next, end } = footerParts(v, WALL, wallClockText);
    return next === '' ? end : `${next}${FOOTER_SEPARATOR}${end}`;
  };

  it('次のステップの名前と終了見込みを出す', () => {
    // 10 分の盤の 1 分目・予定どおり → 14:09 に終わる見込み
    expect(line(new Driver([5, 5]).view(1 * MIN))).toBe('次は S2 ・ 14:09 に終了見込み');
  });

  it('飛ばしたステップは次に数えない。最後のステップなら終了見込みだけ', () => {
    expect(line(new Driver([5, 5, 5]).skip('s-2').view(0))).toBe('次は S3 ・ 14:10 に終了見込み');
    expect(line(new Driver([5]).view(0))).toBe('14:05 に終了見込み');
  });

  it('開始前は 1 つ目と、いま始めたときの終了見込み。終了後は出さない', () => {
    expect(line(idleView([30, 32]))).toBe('次は S1 ・ 15:02 に終了見込み');
    expect(line(new Driver([5]).next(1 * MIN).view(2 * MIN))).toBe('');
  });
});

describe('盤の下の一行の部品', () => {
  it('次のステップと終了見込みに分かれる', () => {
    const v = new Driver([5, 5]).view(1 * MIN);
    expect(footerParts(v, WALL, wallClockText)).toEqual({ next: '次は S2', end: '14:09 に終了見込み' });
  });

  it('最後のステップは next が空、終了後は両方空', () => {
    expect(footerParts(new Driver([5]).view(0), WALL, wallClockText)).toEqual({ next: '', end: '14:05 に終了見込み' });
    expect(footerParts(new Driver([5]).next(1 * MIN).view(2 * MIN), WALL, wallClockText)).toEqual({ next: '', end: '' });
  });
});

describe('進行表の行', () => {
  it('1 回あたり 1 ステップで回数 2 以上は、行の番号が回の数になる。2 ステップ以上は回の中の番号', () => {
    expect(stepRows(new Driver([5], 'Daily', 'wait', 3).view(0)).map((r) => r.number)).toEqual([1, 2, 3]);
    expect(stepRows(new Driver([5, 5], 'LT', 'wait', 2).view(0)).map((r) => r.number)).toEqual([1, 2, 1, 2]);
  });

  it('済み・いま・スキップ・まだ を分ける', () => {
    const v = new Driver([5, 5, 5, 5]).skip('s-3').next(4 * MIN).extend(3).view(5 * MIN);
    expect(stepRows(v).map((r) => [r.number, r.status, r.plannedMin, r.extensionMin])).toEqual([
      [1, 'done', 5, 0],
      [2, 'now', 5, 3],
      [3, 'skipped', 5, 0],
      [4, 'todo', 5, 0],
    ]);
  });
});

describe('読み上げの要約', () => {
  it('進行中: 名前・残り・押し巻き', () => {
    expect(summaryText(new Driver([5, 7]).view(1 * MIN))).toBe('S1、残り 4 分、予定どおり');
  });

  it('オーバー中・一時停止中は、それぞれを言葉で添える', () => {
    expect(summaryText(new Driver([5, 7]).view(7 * MIN))).toBe('S1、オーバー 2 分、予定より +2 分');
    expect(summaryText(new Driver([5, 7]).pause(1 * MIN).view(3 * MIN))).toBe('S1、残り 4 分、予定より +2 分、一時停止中');
  });

  it('オーバーの最初の 1 分は「0 分」と言わない', () => {
    expect(summaryText(new Driver([5, 7]).view(5 * MIN + 20_000))).toBe('S1、オーバー、予定どおり');
    expect(summaryText(new Driver([5, 7]).view(6 * MIN + 1000))).toBe('S1、オーバー 1 分、予定より +1 分');
  });

  it('開始前と終了', () => {
    expect(summaryText(idleView([5, 7]))).toBe('今日の進行 2 ステップ、予定 12 分、開始前');
    // 回数 2 以上は定義のステップ数 × 回数（展開後の数ではない）
    expect(summaryText(idleView([5], undefined, 6))).toBe('今日の進行 1 ステップ × 6 回、予定 30 分、開始前');
    expect(summaryText(idleView([5, 7], undefined, 2))).toContain('今日の進行 2 ステップ × 2 回');
    expect(summaryText(new Driver([5, 5]).next(6 * MIN).next(14 * MIN).view(20 * MIN))).toBe('終了、予定より +4 分');
  });
});

/**
 * @requirements #429 spec §7.2（延長の添え書き）・§7.5（映す表示の右の列）・§4.3（終了の一覧）
 */
describe('進める画面と映す表示の文字', () => {
  it('いまのステップを延長したときだけ「予定 7 分 + 3 分」と添える', () => {
    const d = new Driver([7, 5]);
    expect(extensionLine(d.view(MIN))).toBe('');
    expect(extensionLine(d.extend(3).view(2 * MIN))).toBe('予定 7 分 + 3 分');
    // 次へ移ったら、前のステップの延長は添えない
    expect(extensionLine(d.next(8 * MIN).view(9 * MIN))).toBe('');
  });

  it('映す表示の押し巻きは「+n 分」「−n 分」「予定どおり」', () => {
    expect(driftShort(new Driver([5, 7]).view(MIN))).toBe('予定どおり');
    expect(driftShort(new Driver([5, 7]).pause(MIN).view(4 * MIN))).toBe('+3 分');
    expect(driftShort(new Driver([5, 7]).next(MIN).view(MIN))).toBe('−4 分');
    expect(driftShort(idleView([5]))).toBe('');
  });

  it('次のステップの名前は飛ばしたものを除き、最後のステップでは空', () => {
    const d = new Driver([1, 2, 3]).skip('s-2');
    expect(nextStepName(d.view(0))).toBe('S3');
    expect(nextStepName(d.next(MIN).view(MIN))).toBe('');
  });

  it('終了見込みの時刻は、いまの時刻に残りの見込みを足す', () => {
    // 12 分の予定を 1 分進めた → 残りの見込みは 11 分
    expect(projectedEndClock(new Driver([5, 7]).view(MIN), WALL, wallClockText)).toBe('14:11');
  });

  it('差は印を付けて m:ss（負は U+2212・0 は印なし・秒は四捨五入）', () => {
    expect(signedDuration(30_000, 'm:ss')).toBe('+0:30');
    expect(signedDuration(-110_000, 'm:ss')).toBe('−1:50');
    expect(signedDuration(400, 'm:ss')).toBe('0:00');
    expect(signedDuration(-29_600, 'm:ss')).toBe('−0:30');
  });
});

/**
 * @requirements #429 spec §7.3（回の札）
 */
describe('回の札', () => {
  // 2 区切り × 6 回。s-3・s-4 が 2 回目
  const six = (): Driver => new Driver([1, 1], 'LT', 'wait', 6);

  it('回数 6 の進行で 2 回目の区切りにいると「2 / 6 回」（m458）', () => {
    expect(roundBadge(six().view(0))).toBe('1 / 6 回');
    expect(roundBadge(six().next(MIN).next(2 * MIN).view(2 * MIN))).toBe('2 / 6 回');
  });

  it('一時停止中も出る', () => {
    expect(roundBadge(six().next(MIN).next(2 * MIN).pause(2 * MIN).view(3 * MIN))).toBe('2 / 6 回');
  });

  it('回数 1・開始前・終了では空（m458）', () => {
    expect(roundBadge(new Driver([1, 1]).view(0))).toBe('');
    expect(roundBadge(idleView([1, 1], 'LT', 6))).toBe('');
    const d = new Driver([1], 'LT', 'wait', 2);
    expect(roundBadge(d.next(MIN).next(2 * MIN).view(2 * MIN))).toBe('');
  });

  it('読み上げの要約は回数 2 以上なら名前の次に回を入れ、回数 1 は第 1 段のまま', () => {
    expect(summaryText(six().next(MIN).next(2 * MIN).view(2 * MIN + 30_000))).toBe('S1、2 / 6 回、残り 1 分、予定どおり');
    expect(summaryText(new Driver([5, 7]).view(MIN))).toBe('S1、残り 4 分、予定どおり');
  });

  it('進行表の行は回を持つ', () => {
    expect(stepRows(six().view(0)).map((r) => r.round)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6]);
  });

  it('進行表の行の番号は、回数 2 以上では回の中の番号、回数 1 では通しの番号', () => {
    expect(stepRows(six().view(0)).map((r) => r.number)).toEqual([1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2]);
    expect(stepRows(new Driver([1, 1, 1]).view(0)).map((r) => r.number)).toEqual([1, 2, 3]);
  });
});

/**
 * @requirements #455（設計 §3）
 */
describe('長い会の時計', () => {
  it('書き方は m:ss と h:mm:ss', () => {
    expect(formatClock(240, 'm:ss')).toBe('4:00');
    expect(formatClock(7200, 'm:ss')).toBe('120:00');
    expect(formatClock(0, 'h:mm:ss')).toBe('0:00:00');
    expect(formatClock(300, 'h:mm:ss')).toBe('0:05:00');
    expect(formatClock(11109, 'h:mm:ss')).toBe('3:05:09');
    expect(formatClock(43200, 'h:mm:ss')).toBe('12:00:00');
    expect(formatClock(47100, 'h:mm:ss')).toBe('13:05:00');
  });

  it('境目は予定の合計 180 分ちょうど（以上が h:mm:ss）', () => {
    expect(clockStyleForPlannedMs(10_799_000)).toBe('m:ss');
    expect(clockStyleForPlannedMs(10_800_000)).toBe('h:mm:ss');
  });

  it('179 分の会は m:ss、180 分の会は h:mm:ss', () => {
    expect(centerLines(idleView([120, 59])).primary).toBe('179:00');
    expect(centerLines(idleView([120, 60])).primary).toBe('3:00:00');
    expect(centerLines(new Driver([120, 59]).view(0)).primary).toBe('120:00');
    expect(centerLines(new Driver([120, 60]).view(0)).primary).toBe('2:00:00');
  });

  it('長い会の 1 時間未満の残りも時を省かない', () => {
    expect(centerLines(new Driver([120, 60]).next(120 * MIN).view(176 * MIN)).primary).toBe('0:04:00');
  });

  it('長い会の残りは切り上げ（239.5 秒は 0:04:00）', () => {
    // 2 ステップ目（60 分）を 120 分で始め、176 分 0.5 秒の時点＝残り 239.5 秒
    expect(centerLines(new Driver([120, 60]).next(120 * MIN).view(176 * MIN + 500)).primary).toBe('0:04:00');
  });

  it('長い会のオーバーは切り捨て（30.9 秒は +0:00:30）', () => {
    expect(centerLines(new Driver([120, 60]).view(120 * MIN + 30_900)).primary).toBe('+0:00:30');
  });

  it('長い会のオーバーは +h:mm:ss', () => {
    expect(centerLines(new Driver([120, 60]).view(120 * MIN + 30_000)).primary).toBe('+0:00:30');
  });

  it('延長しても書き方は変わらない（179 分の会を 5 分延長しても m:ss）', () => {
    const v = new Driver([120, 59]).extend(5).view(MIN);
    expect(clockStyleOf(v)).toBe('m:ss');
    expect(centerLines(v).primary).toBe('124:00');
  });

  it('長い会を終えたら、かかった時間を h:mm:ss', () => {
    expect(centerLines(new Driver([120, 60]).next(125 * MIN).next(175 * MIN).view(175 * MIN)).primary).toBe('2:55:00');
  });

  it('差と長さは渡した書き方で書く', () => {
    expect(signedDuration(30_000, 'h:mm:ss')).toBe('+0:00:30');
    expect(signedDuration(-600_000, 'h:mm:ss')).toBe('−0:10:00');
    expect(signedDuration(400, 'h:mm:ss')).toBe('0:00:00');
    expect(durationClock(7_500_000, 'h:mm:ss')).toBe('2:05:00');
  });
});

/**
 * 前の写しからいまの写しへ、ステップが戻ったか（取り消しの知らせの判断・#771）。
 */
describe('wentBack（取り消しで戻ったか）', () => {
  it('次へを取り消して前のステップへ戻ったら true', () => {
    const d = new Driver([5, 7]).next(1 * MIN);
    const advanced = d.view(1 * MIN + 1000);
    d.undo(1 * MIN + 2000, 's-2');
    expect(wentBack(advanced, d.view(1 * MIN + 2000))).toBe(true);
  });

  it('終了を取り消して最後のステップへ戻ったら true', () => {
    const d = new Driver([5]).next(1 * MIN);
    const finished = d.view(1 * MIN + 1000);
    d.undo(1 * MIN + 2000, null);
    expect(wentBack(finished, d.view(1 * MIN + 2000))).toBe(true);
  });

  it('進んだときと、同じステップのままのときは false', () => {
    const d = new Driver([5, 7]);
    const first = d.view(1000);
    expect(wentBack(first, d.view(2000))).toBe(false);
    d.next(1 * MIN);
    expect(wentBack(first, d.view(1 * MIN))).toBe(false);
  });

  it('最後のステップから終了へ進んだときは false', () => {
    const d = new Driver([5]);
    const running = d.view(1000);
    d.next(2000);
    expect(wentBack(running, d.view(2000))).toBe(false);
  });

  it('開始前に戻った（最初から）ときと、開始前から始まったときは false', () => {
    const d = new Driver([5, 7]).next(1 * MIN);
    const advanced = d.view(1 * MIN);
    expect(wentBack(advanced, idleView([5, 7]))).toBe(false);
    expect(wentBack(idleView([5, 7]), advanced)).toBe(false);
  });

  it('済んだステップへ戻った（進みの通番が増えた）ときは、取り消しではないので false', () => {
    const d = new Driver([5, 7, 9]).next(1 * MIN).next(2 * MIN);
    const before = d.view(2 * MIN + 1000);
    d.back(2 * MIN + 2000, 's-1');
    expect(wentBack(before, d.view(2 * MIN + 2000))).toBe(false);
  });
});

/**
 * 前の写しからいまの写しへ、済んだステップへ戻ったか。戻ったなら戻り先のステップ（知らせに名前を出す。#771 の 2 切れ目）。
 */
describe('returnedTo（済んだステップへ戻ったか）', () => {
  it('済んだステップへ戻ったら、戻り先のステップを返す', () => {
    const d = new Driver([5, 7, 9]).next(1 * MIN).next(2 * MIN);
    const before = d.view(2 * MIN + 1000);
    d.back(2 * MIN + 2000, 's-2');
    expect(returnedTo(before, d.view(2 * MIN + 2000))?.name).toBe('S2');
  });

  it('終了の後から戻ったときも返す', () => {
    const d = new Driver([5]).next(1 * MIN);
    const finished = d.view(1 * MIN + 1000);
    d.back(1 * MIN + 2000, 's-1');
    expect(returnedTo(finished, d.view(1 * MIN + 2000))?.name).toBe('S1');
  });

  it('取り消しで戻ったとき・進んだとき・同じステップのままのときは null', () => {
    const d = new Driver([5, 7]).next(1 * MIN);
    const advanced = d.view(1 * MIN + 1000);
    d.undo(1 * MIN + 2000, 's-2');
    expect(returnedTo(advanced, d.view(1 * MIN + 2000))).toBeNull();
    const d2 = new Driver([5, 7]);
    const first = d2.view(1000);
    expect(returnedTo(first, d2.view(2000))).toBeNull();
    d2.next(1 * MIN);
    expect(returnedTo(first, d2.view(1 * MIN))).toBeNull();
  });

  it('開始前に戻った（最初から）ときは null', () => {
    const d = new Driver([5, 7]).next(1 * MIN);
    expect(returnedTo(d.view(1 * MIN), idleView([5, 7]))).toBeNull();
  });
});

/**
 * 映す表示の ← で戻る先（#771 の 3 切れ目）。いまのステップより前で最後に済んだ（所要が確定し、飛ばしていない）ステップ。
 */
describe('backTargetId（← で戻る先）', () => {
  it('2 つ目のステップが進行中なら、済んだ 1 つ目', () => {
    const d = new Driver([5, 7]).next(1 * MIN);
    expect(backTargetId(d.view(1 * MIN + 20_000))).toBe('s-1');
  });

  it('3 つ目が進行中なら、すぐ前の済んだステップ（2 つ目）', () => {
    const d = new Driver([1, 2, 3]).next(1 * MIN).next(3 * MIN);
    expect(backTargetId(d.view(3 * MIN + 20_000))).toBe('s-2');
  });

  it('すぐ前が飛ばしたステップなら、それを越えて済んだステップへ', () => {
    const d = new Driver([1, 2, 3]).skip('s-2').next(1 * MIN);
    expect(backTargetId(d.view(1 * MIN + 20_000))).toBe('s-1');
  });

  it('終了の後は、最後に済んだステップ（最後が飛ばしなら、その前）', () => {
    const done = new Driver([1, 2]).next(1 * MIN).next(3 * MIN);
    expect(backTargetId(done.view(5 * MIN))).toBe('s-2');
    const skipped = new Driver([1, 2]).skip('s-2').next(1 * MIN);
    expect(backTargetId(skipped.view(5 * MIN))).toBe('s-1');
  });

  it('最初のステップ・済んだステップが無いときは null', () => {
    const d = new Driver([5, 7]);
    expect(backTargetId(d.view(1000))).toBeNull();
  });

  it('開始前は null', () => {
    expect(backTargetId(idleView([5, 7]))).toBeNull();
  });

  it('一時停止中も同じ（いまのステップより前の済んだステップ）', () => {
    const d = new Driver([1, 2]).next(1 * MIN).pause(1 * MIN + 30_000);
    expect(backTargetId(d.view(1 * MIN + 40_000))).toBe('s-1');
  });
});
