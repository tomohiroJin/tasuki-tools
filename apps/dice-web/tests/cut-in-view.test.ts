import { describe, expect, it } from 'vitest';
import type { DieView, RollView } from '@tasuki/dice-core';
import { CUTIN_ALL_MAX, CUTIN_ALL_MIN, CUTIN_DOUBLES } from '../src/copy-result';
import { EMPTY_WATCH, cutInFor, nextCutIn, sameWatch } from '../src/result/cut-in-view';
import type { CutInWatch } from '../src/result/cut-in-view';
import { rollView } from './support/dice-states';

const dice = (sides: 6 | 20, values: number[]): DieView[] => values.map((value) => ({ sides, color: 'ruby', value }));

/** 2D6 の 6・6（全部最大）。既定は転がる時間 1000ms・受け取った経過 0 */
const sixes = (over: Partial<RollView> = {}): RollView =>
  rollView({ id: 's', expr: '2D6', dice: dice(6, [6, 6]), modifier: 0, total: 12, ...over });
/** 当たらない 2D6（2・5） */
const plain = (over: Partial<RollView> = {}): RollView =>
  rollView({ id: 'p', expr: '2D6', dice: dice(6, [2, 5]), modifier: 0, total: 7, ...over });

const step = (watch: CutInWatch, rolls: RollView[], sinceReceivedMs: number, joined = true) =>
  nextCutIn(watch, { joined, rolls, sinceReceivedMs });

/**
 * @requirements #725 設計 §12.6（カットイン。接続中に見届けた当たりの振りに 1 度だけ）
 */
describe('cutInFor', () => {
  it('Given 全部最大・全部 1・ゾロ目 / When 判定する / Then 題と振った人の名前・gold の色が付く', () => {
    expect(cutInFor(sixes())).toEqual({ title: CUTIN_ALL_MAX, sub: 'あや', kicker: 'DICE', tone: 'gold' });
    expect(cutInFor(sixes({ dice: dice(6, [1, 1]), total: 2 }))?.title).toBe(CUTIN_ALL_MIN);
    expect(cutInFor(sixes({ dice: dice(6, [3, 3]), total: 6 }))?.title).toBe(CUTIN_DOUBLES);
  });

  it('Given 当たらない振り・1 個の振り / When 判定する / Then null', () => {
    expect(cutInFor(plain())).toBeNull();
    expect(cutInFor(rollView({ expr: '1D6', dice: dice(6, [6]), total: 6 }))).toBeNull();
  });

  it('Given 自分の伏せた 2D6 の 6・6 / When 判定する / Then null（本人にも出さない）', () => {
    expect(cutInFor(sixes({ secret: true, revealed: false }))).toBeNull();
  });

  it('Given 公開した伏せ振り / When 見る / Then cutInFor は null', () => {
    expect(cutInFor(sixes({ secret: true, revealed: true }))).toBeNull();
  });

  it('Given 他人の伏せた振りに値が誤って載っている / When 判定する / Then null', () => {
    expect(cutInFor(sixes({ by: { id: 'p2', name: 'ゆう' }, secret: true, revealed: false }))).toBeNull();
  });

  it('Given 振った人の名前が HTML の形 / When 判定する / Then 文字列のまま（解釈しない）', () => {
    expect(cutInFor(sixes({ by: { id: 'p1', name: '<b>あや</b>' } }))?.sub).toBe('<b>あや</b>');
  });
});

describe('nextCutIn', () => {
  it('Given 接続中に転がっている 2D6 の 6・6 を見た / When 止まる / Then fire はその id', () => {
    const rolling = step(EMPTY_WATCH, [sixes()], 0);
    expect(rolling.fire).toBeNull();
    expect(step(rolling.watch, [sixes()], 1000).fire).toBe('s');
  });

  it('Given 最初のフレームで既に止まっている / When 進める / Then fire は null', () => {
    expect(step(EMPTY_WATCH, [sixes({ elapsedMs: 1000 })], 0).fire).toBeNull();
  });

  it('Given 出した後 / When 同じフレームを受け直す / Then fire は null', () => {
    const rolling = step(EMPTY_WATCH, [sixes()], 0);
    const fired = step(rolling.watch, [sixes()], 1000);
    expect(step(fired.watch, [sixes({ elapsedMs: 1000 })], 0).fire).toBeNull();
    expect(step(fired.watch, [sixes()], 1000).fire).toBeNull();
  });

  it('Given 出した後 / When 同じ振りが再び転がって止まる（フレームの受け直し）/ Then 2 度目は fire が null', () => {
    const rolling = step(EMPTY_WATCH, [sixes()], 0);
    const fired = step(rolling.watch, [sixes()], 1000);
    expect(fired.fire).toBe('s');
    // 同じ id がもう一度「転がっている」と見え、また止まる
    const again = step(fired.watch, [sixes()], 0);
    expect(again.fire).toBeNull();
    expect(step(again.watch, [sixes()], 1000).fire).toBeNull();
  });

  it('Given 転がっている間に切れて入り直す / When 止まる / Then fire は null', () => {
    const rolling = step(EMPTY_WATCH, [sixes()], 0);
    const dropped = step(rolling.watch, [sixes()], 300, false);
    expect(dropped.fire).toBeNull();
    const rejoined = step(dropped.watch, [sixes({ elapsedMs: 1000 })], 0);
    expect(rejoined.fire).toBeNull();
  });

  it('Given 当たる 2 つが同じ描画で止まる / When 進める / Then 止まる時刻が後の方', () => {
    const first = sixes({ id: 'a', durationMs: 1000 });
    const second = sixes({ id: 'b', durationMs: 1200, by: { id: 'p2', name: 'ゆう' } });
    // 同じフレーム（elapsedMs 0）で後から止まるのは second
    const rolling = step(EMPTY_WATCH, [first, second], 0);
    expect(step(rolling.watch, [first, second], 1200).fire).toBe('b');
    // ログの並びが逆でも、止まる時刻が後の方
    const reversed = step(EMPTY_WATCH, [second, first], 0);
    expect(step(reversed.watch, [second, first], 1200).fire).toBe('b');
  });

  it('Given 先に振った 10D6 と後から振った 2D6 がどちらも当たり、同じ描画で止まったとみなす / When 進める / Then 止まる時刻が後の 10D6', () => {
    const big = rollView({ id: 'big', expr: '10D6', dice: dice(6, Array(10).fill(6)), modifier: 0, total: 60, durationMs: 2400, elapsedMs: 0 });
    const small = sixes({ id: 'small', durationMs: 1000, elapsedMs: 0 });
    const rolling = step(EMPTY_WATCH, [big, small], 0);
    expect(step(rolling.watch, [big, small], 2400).fire).toBe('big');
  });

  it('Given 当たる振りと当たらない振りが同じ描画で止まる / When 進める / Then fire は当たる振り', () => {
    const hit = sixes({ id: 'hit', durationMs: 1000 });
    const miss = plain({ id: 'miss', durationMs: 1500 });
    const rolling = step(EMPTY_WATCH, [hit, miss], 0);
    expect(step(rolling.watch, [hit, miss], 1500).fire).toBe('hit');
  });

  it('Given 当たらない振りだけが止まる / When 進める / Then fire は null', () => {
    const rolling = step(EMPTY_WATCH, [plain()], 0);
    expect(step(rolling.watch, [plain()], 1000).fire).toBeNull();
  });

  it('Given 自分の伏せた 2D6 の 6・6 / When 止まる / Then fire は null', () => {
    const secret = sixes({ secret: true, revealed: false });
    const rolling = step(EMPTY_WATCH, [secret], 0);
    expect(step(rolling.watch, [secret], 1000).fire).toBeNull();
  });

  it('Given 伏せた振りが止まった後に公開される / When 公開のフレームを受ける / Then fire は null', () => {
    const secret = sixes({ secret: true, revealed: false });
    const rolling = step(EMPTY_WATCH, [secret], 0);
    const settled = step(rolling.watch, [secret], 1000);
    const revealed = sixes({ secret: true, revealed: true, elapsedMs: 1000 });
    expect(step(settled.watch, [revealed], 0).fire).toBeNull();
  });

  it('Given 当たらない振りが止まった / When 当たる振りがまだ転がっている / Then 当たる方は後で出る', () => {
    const miss = plain({ id: 'miss', durationMs: 500 });
    const hit = sixes({ id: 'hit', durationMs: 1000 });
    const rolling = step(EMPTY_WATCH, [miss, hit], 0);
    const afterMiss = step(rolling.watch, [miss, hit], 500);
    expect(afterMiss.fire).toBeNull();
    expect(step(afterMiss.watch, [miss, hit], 1000).fire).toBe('hit');
  });

  it('Given 見た振りがログから落ちた / When 進める / Then 覚えているのはいまのログにある id だけ', () => {
    const rolling = step(EMPTY_WATCH, [sixes()], 0);
    const fired = step(rolling.watch, [sixes()], 1000);
    expect([...fired.watch.fired]).toEqual(['s']);
    const dropped = step(fired.watch, [plain({ elapsedMs: 1000 })], 0);
    expect([...dropped.watch.fired]).toEqual([]);
    expect([...dropped.watch.rolling]).toEqual([]);
  });

  it('Given 何も変わらない描画 / When 進める / Then 控えは同じ中身（描き直しを増やさない）', () => {
    const rolling = step(EMPTY_WATCH, [sixes()], 0);
    expect(sameWatch(step(rolling.watch, [sixes()], 100).watch, rolling.watch)).toBe(true);
    expect(sameWatch(step(rolling.watch, [sixes()], 1000).watch, rolling.watch)).toBe(false);
  });
});
