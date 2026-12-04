import { describe, expect, it } from 'vitest';
import { elapsedNow, isHiddenRoll, isSettled, traysOf } from '../src/dice-view';
import { diceView, hiddenRoll, rollView } from './support/dice-states';

/**
 * @requirements #725 設計 §4.3〜4.6（経過は受け取った時刻から画面の時計で進める）
 */
describe('elapsedNow', () => {
  it('Given 受け取った経過 300ms / When 200ms 経つ / Then 500ms', () => {
    expect(elapsedNow(rollView({ elapsedMs: 300 }), 200)).toBe(500);
  });

  it('Given 経過が durationMs に届く / When ちょうど届く / Then durationMs で頭打ち', () => {
    expect(elapsedNow(rollView({ elapsedMs: 600 }), 400)).toBe(1000);
    expect(elapsedNow(rollView({ elapsedMs: 600 }), 9999)).toBe(1000);
  });

  it('Given 受け取った経過が既に durationMs / When 時計が 0 / Then durationMs のまま', () => {
    expect(elapsedNow(rollView({ elapsedMs: 1000 }), 0)).toBe(1000);
  });

  it('Given 負の経過時間（時計のずれ） / When 進める / Then 受け取った経過より戻らない', () => {
    expect(elapsedNow(rollView({ elapsedMs: 300 }), -50)).toBe(300);
  });
});

describe('isSettled', () => {
  it('Given durationMs の 1ms 前 / When 見る / Then 転がっている', () => {
    expect(isSettled(rollView({ elapsedMs: 999 }), 0)).toBe(false);
  });

  it('Given ちょうど durationMs / When 見る / Then 止まっている', () => {
    expect(isSettled(rollView({ elapsedMs: 500 }), 500)).toBe(true);
  });

  it('Given 受け取った経過が既に durationMs / When 時計が 0 / Then 止まっている', () => {
    expect(isSettled(rollView({ elapsedMs: 1000 }), 0)).toBe(true);
  });
});

describe('isHiddenRoll', () => {
  it('Given 値と合計のある通常の振り / When 見る / Then 隠さない', () => {
    expect(isHiddenRoll(rollView(), 'p2')).toBe(false);
  });

  it('Given 合計の無い振り（サーバーが投影で落とした） / When 見る / Then 隠す', () => {
    expect(isHiddenRoll(hiddenRoll(), 'p1')).toBe(true);
  });

  it('Given 伏せていない振りで合計だけが無い / When 見る / Then 隠す（伏せ振りの条件とは別に、合計の有無で隠す）', () => {
    const { total, ...withoutTotal } = rollView();
    expect(total).toBe(8);
    expect(withoutTotal.secret).toBe(false);
    expect(isHiddenRoll(withoutTotal, 'p1')).toBe(true);
  });

  it('Given 他人の伏せた未公開の振り（値が載っていても） / When 見る / Then 隠す', () => {
    expect(isHiddenRoll(rollView({ by: { id: 'p2', name: 'ゆう' }, secret: true, revealed: false }), 'p1')).toBe(true);
  });

  it('Given 自分の伏せた未公開の振り / When 見る / Then 隠さない', () => {
    expect(isHiddenRoll(rollView({ secret: true, revealed: false }), 'p1')).toBe(false);
  });

  it('Given 公開された伏せ振り / When 見る / Then 隠さない', () => {
    expect(isHiddenRoll(rollView({ by: { id: 'p2', name: 'ゆう' }, secret: true, revealed: true }), 'p1')).toBe(false);
  });
});

describe('traysOf', () => {
  it('Given 振りが無い / When 盤を作る / Then 空', () => {
    expect(traysOf(diceView([]), 0)).toEqual([]);
  });

  it('Given 転がっている 1 件 / When 盤を作る / Then 名前・ダイス・経過を持つ区画が 1 つ', () => {
    const trays = traysOf(diceView([rollView({ elapsedMs: 100 })]), 50);
    expect(trays).toEqual([
      {
        key: 'r1',
        owner: 'あや',
        dice: [
          { sides: 6, color: 'ruby', value: 4 },
          { sides: 6, color: 'ruby', value: 3 },
        ],
        durationMs: 1000,
        elapsedMs: 150,
      },
    ]);
  });

  it('Given 同じ人の止まった古い振りと新しい振り / When 盤を作る / Then その人の最新の 1 件だけ', () => {
    const old = rollView({ id: 'old', elapsedMs: 1000 });
    const latest = rollView({ id: 'latest', elapsedMs: 1000 });
    expect(traysOf(diceView([old, latest]), 0).map((t) => t.key)).toEqual(['latest']);
  });

  it('Given 各参加者の止まった振り / When 盤を作る / Then 止まった後も残り、古い順に並ぶ', () => {
    const a = rollView({ id: 'a', elapsedMs: 1000 });
    const b = rollView({ id: 'b', by: { id: 'p2', name: 'ゆう' }, elapsedMs: 1000 });
    expect(traysOf(diceView([a, b]), 0).map((t) => t.key)).toEqual(['a', 'b']);
  });

  it('Given 止まった振りと転がっている振り / When 盤を作る / Then 両方が古い順に出る', () => {
    const settled = rollView({ id: 'a', elapsedMs: 1000 });
    const rolling = rollView({ id: 'b', by: { id: 'p2', name: 'ゆう' }, elapsedMs: 0 });
    expect(traysOf(diceView([settled, rolling]), 0).map((t) => t.key)).toEqual(['a', 'b']);
  });

  it('Given 人ごとの最新でない振りが転がっている / When 盤を作る / Then 転がっている振りも出る', () => {
    const rollingOld = rollView({ id: 'a', elapsedMs: 0 });
    const latest = rollView({ id: 'b', elapsedMs: 1000 });
    expect(traysOf(diceView([rollingOld, latest]), 0).map((t) => t.key)).toEqual(['a', 'b']);
  });

  it('Given 他人の伏せた未公開の振り / When 盤を作る / Then 各ダイスの value は null', () => {
    const [tray] = traysOf(diceView([hiddenRoll()]), 0);
    expect(tray?.dice).toEqual([{ sides: 20, color: 'ruby', value: null }]);
    expect(tray?.owner).toBe('ゆう');
  });

  it('Given 伏せた他人の未公開の振りに値が載っている / When 盤を作る / Then value は null（画面は出さない）', () => {
    const leaked = rollView({ by: { id: 'p2', name: 'ゆう' }, secret: true, revealed: false, elapsedMs: 1000 });
    const [tray] = traysOf(diceView([leaked]), 0);
    expect(tray?.dice.map((d) => d.value)).toEqual([null, null]);
  });

  it('Given 自分の伏せた未公開の振り・公開された他人の振り / When 盤を作る / Then 値は残る', () => {
    const own = rollView({ id: 'a', secret: true, revealed: false, elapsedMs: 1000 });
    const revealed = rollView({ id: 'b', by: { id: 'p2', name: 'ゆう' }, secret: true, revealed: true, elapsedMs: 1000 });
    const trays = traysOf(diceView([own, revealed]), 0);
    expect(trays.map((t) => t.dice.map((d) => d.value))).toEqual([
      [4, 3],
      [4, 3],
    ]);
  });

  it('Given 受け取った経過が既に durationMs / When 時計が 0 / Then elapsedMs は durationMs', () => {
    const [tray] = traysOf(diceView([rollView({ elapsedMs: 1000 })]), 0);
    expect(tray?.elapsedMs).toBe(tray?.durationMs);
  });
});
