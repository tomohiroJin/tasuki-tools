import { describe, expect, it } from 'vitest';
import type { DieView, RollView } from '@tasuki/dice-core';
import { MAX_STAGE_DICE } from '@tasuki/dice-core';
import { EMPTY_PLAN, TRAY_LINGER_MS, planTrays, traysFromPlan } from '../src/result/tray-plan';
import type { TrayPlan } from '../src/result/tray-plan';
import { slotCountOf } from '../src/stage/types';
import { diceView, rollView } from './support/dice-states';

/** n 個の 6 面ダイス（値は 1〜6 をめぐる） */
const d6 = (n: number): DieView[] => Array.from({ length: n }, (_, i) => ({ sides: 6, color: 'ruby', value: (i % 6) + 1 }));

/** 転がる時間は 1000ms。elapsedMs 0 なら転がっている、1000 なら止まっている（受け取った時点） */
function roll(id: string, owner: string, over: Partial<RollView> = {}): RollView {
  return rollView({ id, by: { id: owner, name: owner }, elapsedMs: 0, dice: d6(2), ...over });
}

/** `since` は受け取ってからの時間。`now`（端末の時計）の既定は `since`（受け取ったのが時計 0 のとき） */
function plan(rolls: RollView[], over: Partial<{ since: number; now: number; previous: TrayPlan; narrow: boolean }> = {}): TrayPlan {
  const since = over.since ?? 0;
  return planTrays({ rolls, sinceReceivedMs: since, nowMs: over.now ?? since, previous: over.previous ?? EMPTY_PLAN, narrow: over.narrow ?? false });
}

/** 盤の割り当てを手で作る（`endsAt` は無し） */
const tp = (layout: TrayPlan['layout'], placed: TrayPlan['placed'], judged: readonly string[], endsAt: TrayPlan['endsAt'] = {}): TrayPlan => ({
  layout,
  placed,
  judged,
  endsAt,
});

/** 端末 1 台。フレームを受け取った時刻と、時計の進みを持つ（毎回、直前の結果を `previous` に渡す＝実際に届く順） */
interface Started {
  readonly id: string;
  readonly owner: string;
  readonly startedAt: number;
  readonly durationMs?: number;
}
function device() {
  let previous = EMPTY_PLAN;
  let frame: RollView[] = [];
  let receivedAt = 0;
  const at = (now: number): TrayPlan => {
    previous = planTrays({ rolls: frame, sinceReceivedMs: now - receivedAt, nowMs: now, previous, narrow: false });
    return previous;
  };
  return {
    /** サーバーが `now` に送るフレームを受け取る（経過は `durationMs` で頭打ち） */
    receive(now: number, started: readonly Started[]): TrayPlan {
      frame = started.map((s) => {
        const durationMs = s.durationMs ?? 1000;
        return roll(s.id, s.owner, { durationMs, elapsedMs: Math.min(durationMs, Math.max(0, now - s.startedAt)) });
      });
      receivedAt = now;
      return at(now);
    },
    at,
    /** `from` から `to` まで `step` ごとに時計を進めて割る（画面の時計の 100ms の刻み） */
    run(from: number, to: number, step = 100): TrayPlan {
      let last = previous;
      for (let t = from; t <= to; t += step) last = at(t);
      return last;
    },
  };
}

const slotsOf = (p: TrayPlan): Record<string, number> => Object.fromEntries(p.placed.map((x) => [x.rollId, x.slot]));
const idsOf = (p: TrayPlan): string[] => p.placed.map((x) => x.rollId);

/**
 * @requirements #725 設計 §4.5・§12.7（盤の区画の割り当て。盤に入れるかは届いた時点で 1 度だけ決める）
 */
describe('planTrays', () => {
  it('Given 振りが無い / When 割る / Then 空の割り当て', () => {
    expect(plan([])).toEqual(EMPTY_PLAN);
  });

  it('Given 転がっている 1 件 / When 割る / Then single で slot 0', () => {
    const p = plan([roll('a', 'あや')]);
    expect(p.layout).toBe('single');
    expect(p.placed).toEqual([{ rollId: 'a', slot: 0 }]);
    expect(p.judged).toEqual(['a']);
  });

  it('Given あやの振りが転がっている / When ゆうの振りが来る / Then pair で、あやは slot 0 のまま・ゆうは slot 1', () => {
    const first = plan([roll('a', 'あや')]);
    const next = plan([roll('a', 'あや'), roll('b', 'ゆう')], { previous: first });
    expect(next.layout).toBe('pair');
    expect(slotsOf(next)).toEqual({ a: 0, b: 1 });
  });

  it('Given あやの盤が slot 0・ゆうの盤が slot 1 / When あやが振り直す / Then ゆうは slot 1 のまま・あやの新しい振りは slot 0', () => {
    const rolling = [roll('a', 'あや'), roll('b', 'ゆう')];
    const before = plan(rolling);
    expect(slotsOf(before)).toEqual({ a: 0, b: 1 });
    // 2 人とも止まった後のフレームで、あやが振り直す
    const settled = [roll('a', 'あや', { elapsedMs: 1000 }), roll('b', 'ゆう', { elapsedMs: 1000 })];
    const after = plan([...settled, roll('a2', 'あや')], { previous: before, since: 100 });
    expect(slotsOf(after)).toEqual({ b: 1, a2: 0 });
    expect(after.layout).toBe('pair');
  });

  it('Given 4 人の盤のうち最も古いあやの振りが転がっている / When 5 人目が振る / Then あやの盤は外れず、5 人目は盤を持たない', () => {
    const four = [roll('a', 'あや'), roll('b', 'ゆう'), roll('c', 'しん'), roll('d', 'まい')];
    const before = plan(four);
    const after = plan([...four, roll('e', 'れん')], { previous: before });
    expect(slotsOf(after)).toEqual({ a: 0, b: 1, c: 2, d: 3 });
    expect(after.judged).toContain('e');
  });

  it('Given 3 人が転がっている / When 4 人目 / Then quad で 4 つ。5 人目は盤を持たない', () => {
    const three = [roll('a', 'あや'), roll('b', 'ゆう'), roll('c', 'しん')];
    const p3 = plan(three);
    expect(p3.layout).toBe('quad');
    const p4 = plan([...three, roll('d', 'まい')], { previous: p3 });
    expect(p4.layout).toBe('quad');
    expect(slotsOf(p4)).toEqual({ a: 0, b: 1, c: 2, d: 3 });
    const p5 = plan([...three, roll('d', 'まい'), roll('e', 'れん')], { previous: p4 });
    expect(idsOf(p5)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('Given 5 人目が盤を持たずに転がっている / When 先の 1 人が止まって TRAY_LINGER_MS を過ぎる / Then 5 人目は盤に現れない', () => {
    // a は 1000ms で止まる短い振り。b〜d と e は長く転がる
    const rolls = [
      roll('a', 'あや', { durationMs: 1000 }),
      roll('b', 'ゆう', { durationMs: 20000 }),
      roll('c', 'しん', { durationMs: 20000 }),
      roll('d', 'まい', { durationMs: 20000 }),
      roll('e', 'れん', { durationMs: 20000 }),
    ];
    const first = plan(rolls, { since: 0 });
    expect(idsOf(first)).toEqual(['a', 'b', 'c', 'd']);
    const later = plan(rolls, { since: 1000 + TRAY_LINGER_MS, previous: first });
    expect(idsOf(later)).toEqual(['b', 'c', 'd']);
    expect(slotsOf(later)).toEqual({ b: 1, c: 2, d: 3 });
  });

  it('Given quad で 4 つのうち 1 つが止まって 1 秒（TRAY_LINGER_MS 未満） / When 5 人目が振る / Then 止まった盤は外れず、5 人目は盤を持たない', () => {
    const four = [
      roll('a', 'あや', { durationMs: 1000 }),
      roll('b', 'ゆう', { durationMs: 20000 }),
      roll('c', 'しん', { durationMs: 20000 }),
      roll('d', 'まい', { durationMs: 20000 }),
    ];
    const before = plan(four);
    const since = 2000; // a は止まって 1 秒
    const after = plan([...four, roll('e', 'れん', { durationMs: 20000, elapsedMs: 0 })], { previous: before, since });
    expect(slotsOf(after)).toEqual({ a: 0, b: 1, c: 2, d: 3 });
  });

  it('Given quad で 4 つのうち 1 つが止まって TRAY_LINGER_MS を過ぎている / When 5 人目が振る / Then その盤を外して 5 人目が同じ slot に入る', () => {
    const four = [
      roll('a', 'あや', { durationMs: 1000 }),
      roll('b', 'ゆう', { durationMs: 20000 }),
      roll('c', 'しん', { durationMs: 20000 }),
      roll('d', 'まい', { durationMs: 20000 }),
    ];
    const before = plan(four);
    // a は時計 1000 に止まっている（`before` が見込んだ）。5 人目のフレームを、a が止まって 4 秒たつ直前・ちょうどに受ける
    // （フレームの elapsedMs は受け取った時点の経過。a は durationMs で頭打ち）
    const frame = [
      roll('a', 'あや', { durationMs: 1000, elapsedMs: 1000 }),
      roll('b', 'ゆう', { durationMs: 20000, elapsedMs: 5000 }),
      roll('c', 'しん', { durationMs: 20000, elapsedMs: 5000 }),
      roll('d', 'まい', { durationMs: 20000, elapsedMs: 5000 }),
      roll('e', 'れん', { durationMs: 20000, elapsedMs: 0 }),
    ];
    const after = plan(frame, { previous: before, since: 0, now: 1000 + TRAY_LINGER_MS - 1 });
    const later = plan(frame, { previous: before, since: 0, now: 1000 + TRAY_LINGER_MS });
    expect(slotsOf(after)).toEqual({ a: 0, b: 1, c: 2, d: 3 });
    expect(slotsOf(later)).toEqual({ b: 1, c: 2, d: 3, e: 0 });
  });

  it('Given 5 個と 5 個が転がっている / When 2 個の振りが来る / Then 盤を持たない（12 個になる）', () => {
    const base = [roll('a', 'あや', { dice: d6(5) }), roll('b', 'ゆう', { dice: d6(5) })];
    const before = plan(base);
    expect(idsOf(before)).toEqual(['a', 'b']);
    const after = plan([...base, roll('c', 'しん', { dice: d6(2) })], { previous: before });
    expect(idsOf(after)).toEqual(['a', 'b']);
  });

  it('Given 5 個と 4 個が転がっている / When 1 個の振りが来る / Then 入る（10 個ちょうど）', () => {
    const base = [roll('a', 'あや', { dice: d6(5) }), roll('b', 'ゆう', { dice: d6(4) })];
    const before = plan(base);
    const after = plan([...base, roll('c', 'しん', { dice: d6(1) })], { previous: before });
    expect(idsOf(after)).toEqual(['a', 'b', 'c']);
  });

  it('Given 10 個の振りが転がっている / When 別の人が 1 個振る / Then 盤は 10 個の 1 人だけ（single のまま）', () => {
    const base = [roll('a', 'あや', { dice: d6(10) })];
    const before = plan(base);
    expect(idsOf(before)).toEqual(['a']);
    const after = plan([...base, roll('b', 'ゆう', { dice: d6(1) })], { previous: before });
    expect(idsOf(after)).toEqual(['a']);
    expect(after.layout).toBe('single');
  });

  it('Given 盤の合計の上限（MAX_STAGE_DICE）まで 1 人が振っている / When 別の人が 1 個振る / Then 盤に入らない。1 個少なければ入る（上限の値から導いた場面）', () => {
    const full = [roll('a', 'あや', { dice: d6(MAX_STAGE_DICE) })];
    const overflow = plan([...full, roll('b', 'ゆう', { dice: d6(1) })], { previous: plan(full) });
    expect(idsOf(overflow)).toEqual(['a']);
    const room = [roll('a', 'あや', { dice: d6(MAX_STAGE_DICE - 1) })];
    const fits = plan([...room, roll('b', 'ゆう', { dice: d6(1) })], { previous: plan(room) });
    expect(idsOf(fits)).toEqual(['a', 'b']);
  });

  it('Given D100 を 2 個（物理 4 個）と 6D6 / When 1 個の振りが来る / Then 盤を持たない（11 個）', () => {
    const d100s: DieView[] = Array.from({ length: 2 }, () => ({ sides: 100, color: 'ruby', value: 50 }));
    const base = [roll('a', 'あや', { dice: d100s }), roll('b', 'ゆう', { dice: d6(6) })];
    const before = plan(base);
    expect(idsOf(before)).toEqual(['a', 'b']);
    const after = plan([...base, roll('c', 'しん', { dice: d6(1) })], { previous: before });
    expect(idsOf(after)).toEqual(['a', 'b']);
  });

  it('Given pair で slot 0 が止まって TRAY_LINGER_MS を過ぎた・slot 1 が転がっている / When 新しい振り / Then 新しい振りは slot 0 に入り、slot 1 は動かない', () => {
    const before = tp('pair', [{ rollId: 'a', slot: 0 }, { rollId: 'b', slot: 1 }], ['a', 'b']);
    const rolls = [
      roll('a', 'あや', { durationMs: 1000, elapsedMs: 1000 }),
      roll('b', 'ゆう', { durationMs: 20000, elapsedMs: 5000 }),
      roll('c', 'しん', { durationMs: 20000, elapsedMs: 0 }),
    ];
    const after = plan(rolls, { previous: before, since: TRAY_LINGER_MS });
    expect(after.layout).toBe('pair');
    expect(slotsOf(after)).toEqual({ b: 1, c: 0 });
  });

  it('Given 全部止まって TRAY_LINGER_MS も過ぎた / When 割る / Then 最新の 1 件が single', () => {
    const before = tp('pair', [{ rollId: 'a', slot: 0 }, { rollId: 'b', slot: 1 }], ['a', 'b']);
    const rolls = [roll('a', 'あや', { elapsedMs: 1000 }), roll('b', 'ゆう', { elapsedMs: 1000 })];
    const after = plan(rolls, { previous: before, since: TRAY_LINGER_MS });
    expect(after.layout).toBe('single');
    expect(after.placed).toEqual([{ rollId: 'b', slot: 0 }]);
  });

  it('Given 全部止まり、2 つは TRAY_LINGER_MS を過ぎて 1 つだけ未満 / When 割る / Then 閉じた盤を外し、残る 1 つを slot 0 に詰め直す', () => {
    const before = tp(
      'quad',
      [
        { rollId: 'a', slot: 0 },
        { rollId: 'b', slot: 1 },
        { rollId: 'c', slot: 3 },
      ],
      ['a', 'b', 'c'],
    );
    const rolls = [
      roll('a', 'あや', { durationMs: 1000, elapsedMs: 1000 }),
      roll('b', 'ゆう', { durationMs: 1000, elapsedMs: 1000 }),
      // c は止まって 1 秒（受け取った経過 5000ms ＋ 時計 4000ms − 8000ms）
      roll('c', 'しん', { durationMs: 8000, elapsedMs: 5000 }),
    ];
    const after = plan(rolls, { previous: before, since: TRAY_LINGER_MS });
    // a・b は閉じて、c だけが残る
    expect(after.layout).toBe('single');
    expect(slotsOf(after)).toEqual({ c: 0 });
  });

  it('Given narrow / When 2 つ転がっている / Then 新しい方の 1 件が single', () => {
    const p = plan([roll('a', 'あや'), roll('b', 'ゆう')], { narrow: true });
    expect(p.layout).toBe('single');
    expect(p.placed).toEqual([{ rollId: 'b', slot: 0 }]);
  });

  it('Given 同じ人の 2 つ目の振りが届いた / When 割る / Then その人の盤を同じ slot で置き換え、前の振りは盤から外れる', () => {
    const first = plan([roll('a', 'あや', { elapsedMs: 1000 })]);
    const next = plan([roll('a', 'あや', { elapsedMs: 1000 }), roll('a2', 'あや')], { previous: first });
    expect(next.placed).toEqual([{ rollId: 'a2', slot: 0 }]);
  });

  it('Given slot 0 の盤が閉じて slot 1 の盤が残っている / When slot 1 の人が振り直す / Then 空いている小さい slot 0 でなく、その人の slot 1 に入る', () => {
    const before = tp('pair', [{ rollId: 'a', slot: 0 }, { rollId: 'b', slot: 1 }], ['a', 'b']);
    const rolls = [
      // あやの盤は止まって TRAY_LINGER_MS を過ぎて閉じている。ゆうの盤は止まって 1 秒（まだ残っている）
      roll('a', 'あや', { durationMs: 1000, elapsedMs: 1000 }),
      roll('b', 'ゆう', { durationMs: 8000, elapsedMs: 5000 }),
      roll('b2', 'ゆう', { durationMs: 20000, elapsedMs: 0 }),
    ];
    const after = plan(rolls, { previous: before, since: TRAY_LINGER_MS });
    expect(slotsOf(after)).toEqual({ b2: 1 });
    expect(after.layout).toBe('pair');
  });

  it('Given 盤の割り当てがログの外の id を持つ / When 割る / Then ログに残る id だけを持つ', () => {
    const before = tp('pair', [{ rollId: 'gone', slot: 1 }], ['gone']);
    const next = plan([roll('a', 'あや')], { previous: before });
    expect(next.judged).toEqual(['a']);
    expect(idsOf(next)).toEqual(['a']);
  });

  it('Given 同じ入力 / When 2 回割る / Then 割り当ては変わらない（冪等）', () => {
    const rolls = [roll('a', 'あや'), roll('b', 'ゆう')];
    const once = plan(rolls);
    expect(plan(rolls, { previous: once })).toEqual(once);
  });
});

/**
 * @requirements #725 設計 §12.7（盤を閉じる時刻は、止まった時刻から数える。フレームが届いても戻らない。
 * 受けた時点で止まっていた振りは盤に入れない）。サーバーは経過を `durationMs` で頭打ちにして送る
 */
describe('planTrays（実際に届く順・盤を閉じる時刻）', () => {
  const people = ['あや', 'ゆう', 'しん', 'まい', 'れん'];

  it('Given 止まった 5 人分のログ / When 最初のフレームを受ける / Then 最新の 1 件だけが single で出る（古い 4 人は並ばない）', () => {
    const d = device();
    const started = people.map((owner, i) => ({ id: `r${i + 1}`, owner, startedAt: 0 }));
    const first = d.receive(10000, started);
    expect(idsOf(first)).toEqual(['r5']);
    expect(first.layout).toBe('single');
    expect(idsOf(d.run(10100, 20000))).toEqual(['r5']);
  });

  it('Given あやが止まって TRAY_LINGER_MS を過ぎた / When ゆうが振る / Then ゆうの盤だけが single で出る（あやは残らない）', () => {
    const d = device();
    d.receive(0, [{ id: 'a', owner: 'あや', startedAt: 0 }]);
    d.run(100, 30000);
    const after = d.receive(30000, [
      { id: 'a', owner: 'あや', startedAt: 0 },
      { id: 'b', owner: 'ゆう', startedAt: 30000 },
    ]);
    expect(idsOf(after)).toEqual(['b']);
    expect(after.layout).toBe('single');
  });

  it('Given あやが止まった後、時計が刻まれないまま 30 秒たった / When ゆうが振る / Then あやの盤は止まった時刻から数えて閉じている', () => {
    const d = device();
    d.receive(0, [{ id: 'a', owner: 'あや', startedAt: 0 }]);
    d.at(900); // あやはまだ転がっている（止まる時刻の見込みは 1000）
    const after = d.receive(30000, [
      { id: 'a', owner: 'あや', startedAt: 0 },
      { id: 'b', owner: 'ゆう', startedAt: 30000 },
    ]);
    expect(idsOf(after)).toEqual(['b']);
  });

  it('Given あやが止まった後、ゆう・しん・まいが 3 秒おきに振る / When 時計が進む / Then あやの盤は止まってから TRAY_LINGER_MS で閉じる', () => {
    const d = device();
    const log: Started[] = [{ id: 'a', owner: 'あや', startedAt: 0 }];
    const later = [{ id: 'b', owner: 'ゆう' }, { id: 'c', owner: 'しん' }, { id: 'd', owner: 'まい' }];
    const idsAt = new Map<number, string[]>();
    for (let t = 0; t <= 12000; t += 100) {
      const next = later[t / 3000 - 1];
      if (t % 3000 === 0 && next !== undefined) {
        log.push({ ...next, startedAt: t });
        idsAt.set(t, idsOf(d.receive(t, log)));
      } else if (t === 0) {
        idsAt.set(t, idsOf(d.receive(t, log)));
      } else {
        idsAt.set(t, idsOf(d.at(t)));
      }
    }
    // あやは 1000 に止まっている → 5000 に閉じる（後から振る人が来ても時間は戻らない）
    expect(idsAt.get(4900)).toContain('a');
    expect(idsAt.get(5000)).not.toContain('a');
    expect(idsAt.get(5000)).toContain('b');
  });

  it('Given あやの盤と転がり続けるゆうの盤 / When フレームを何度受け直しても / Then あやの盤は止まってから TRAY_LINGER_MS で閉じ、延びない', () => {
    const d = device();
    const log: Started[] = [
      { id: 'a', owner: 'あや', startedAt: 0 },
      { id: 'b', owner: 'ゆう', startedAt: 0, durationMs: 60000 },
    ];
    d.receive(0, log);
    d.run(100, 1400);
    for (const t of [1500, 2500, 3500]) {
      d.receive(t, log);
      d.run(t + 100, t + 900);
    }
    d.receive(4500, log);
    d.run(4600, 4800);
    expect(idsOf(d.at(4900))).toEqual(['a', 'b']);
    d.receive(4950, log); // さらにフレームを受け直す
    expect(idsOf(d.at(5000))).toEqual(['b']);
  });

  it('Given 5 人が転がっている最中に順に届く / When 割る / Then 届いた順の 4 つ（5 人目は入らない）', () => {
    const d = device();
    const log: Started[] = [];
    let last: TrayPlan = EMPTY_PLAN;
    for (const [i, owner] of people.entries()) {
      log.push({ id: `r${i + 1}`, owner, startedAt: i * 100, durationMs: 20000 });
      last = d.receive(i * 100, log);
    }
    expect(idsOf(last)).toEqual(['r1', 'r2', 'r3', 'r4']);
  });

  it('Given あやの盤が転がっている / When 止まって見ていない間に届いたゆうの止まった振り / Then ゆうの盤は入らない', () => {
    const d = device();
    d.receive(0, [{ id: 'a', owner: 'あや', startedAt: 0, durationMs: 20000 }]);
    const after = d.receive(500, [
      { id: 'a', owner: 'あや', startedAt: 0, durationMs: 20000 },
      { id: 'b', owner: 'ゆう', startedAt: -5000, durationMs: 1000 },
    ]);
    expect(idsOf(after)).toEqual(['a']);
  });

  it('Given 止まった盤の閉じる時刻が時計より先にある / When 時計が戻った後 / Then 戻った時刻から TRAY_LINGER_MS で閉じる（残り続けない）', () => {
    const before = tp('pair', [{ rollId: 'a', slot: 0 }, { rollId: 'b', slot: 1 }], ['a', 'b'], { a: 9000 });
    const rolls = [roll('a', 'あや', { elapsedMs: 1000 }), roll('b', 'ゆう', { durationMs: 60000, elapsedMs: 0 })];
    const regressed = plan(rolls, { previous: before, since: 0, now: 2000 });
    expect(idsOf(regressed)).toEqual(['a', 'b']);
    expect(regressed.endsAt['a']).toBe(2000);
    expect(idsOf(plan(rolls, { previous: regressed, since: TRAY_LINGER_MS, now: 2000 + TRAY_LINGER_MS }))).toEqual(['b']);
  });
});

describe('traysFromPlan', () => {
  it('Given 他人の伏せた未公開の振り（値が載っている） / When traysFromPlan / Then value は null', () => {
    const leaked = roll('x', 'ゆう', { secret: true, revealed: false, elapsedMs: 1000 });
    const view = diceView([leaked]);
    const trays = traysFromPlan(plan(view.rolls), view, 0, false);
    expect(trays[0]?.dice.map((d) => d.value)).toEqual([null, null]);
  });

  it('Given 合計の無い振りに値が載っている / When traysFromPlan / Then value は null', () => {
    // Given: サーバーが投影で落とした（合計が無い）振り
    const dropped = roll('x', 'ゆう', { total: undefined, elapsedMs: 1000 } as unknown as Partial<RollView>);
    const view = diceView([dropped]);

    // When
    const trays = traysFromPlan(plan(view.rolls), view, 0, false);

    // Then
    expect(trays[0]?.dice.map((d) => d.value)).toEqual([null, null]);
  });

  it('Given 他人の伏せた振りが公開された / When traysFromPlan / Then 盤の札に出目が出る', () => {
    // Given
    const revealed = roll('x', 'ゆう', { secret: true, revealed: true, elapsedMs: 1000 });
    const view = diceView([revealed]);

    // When
    const trays = traysFromPlan(plan(view.rolls), view, 0, false);

    // Then
    expect(trays[0]?.dice.map((d) => d.value)).toEqual([1, 2]);
  });

  it('Given 自分の伏せた振り / When traysFromPlan / Then 本人の盤には値が出る', () => {
    const own = roll('x', 'p1', { secret: true, revealed: false, elapsedMs: 1000 });
    const view = diceView([own]);
    expect(traysFromPlan(plan(view.rolls), view, 0, false)[0]?.dice.map((d) => d.value)).toEqual([1, 2]);
  });

  it('Given 転がっている盤 / When 時計が進む / Then elapsedMs は受け取った経過に時間を足した値で、durationMs で頭打ち', () => {
    const view = diceView([roll('a', 'あや', { elapsedMs: 300 })]);
    const p = plan(view.rolls);
    expect(traysFromPlan(p, view, 200, false)[0]?.elapsedMs).toBe(500);
    expect(traysFromPlan(p, view, 9999, false)[0]?.elapsedMs).toBe(1000);
  });

  it('Given 動きを減らす設定（settleAll） / When 転がっている盤 / Then elapsedMs は durationMs（区画は変えない）', () => {
    const view = diceView([roll('a', 'あや', { elapsedMs: 0 })]);
    const p = plan(view.rolls);
    const [tray] = traysFromPlan(p, view, 0, true);
    expect(tray?.elapsedMs).toBe(tray?.durationMs);
    expect(tray?.slot).toBe(0);
  });

  it('Given 盤の名前と鍵 / When traysFromPlan / Then 振りの id と振った人の名前を持つ', () => {
    const view = diceView([roll('a', 'あや', { elapsedMs: 1000 })]);
    const [tray] = traysFromPlan(plan(view.rolls), view, 0, false);
    expect(tray).toMatchObject({ key: 'a', owner: 'あや', durationMs: 1000 });
  });

  it('Given 割り当てにあるがログに無い振り / When traysFromPlan / Then 盤を作らない', () => {
    const view = diceView([]);
    const stale = tp('single', [{ rollId: 'ghost', slot: 0 }], ['ghost']);
    expect(traysFromPlan(stale, view, 0, false)).toEqual([]);
  });
});

// ── 不変条件（操作列の例示。fast-check は dice-web に無いので、固定の種の擬似乱数で 20 本並べる） ──

function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

interface Step {
  /** 時計を進める（ms） */
  readonly advance: number;
  /** この段で新しく振る人（番号）と、ダイスの数・転がる時間 */
  readonly roll: { readonly owner: number; readonly dice: number; readonly durationMs: number } | null;
}

function stepsFor(seed: number): Step[] {
  const next = lcg(seed);
  return Array.from({ length: 14 }, (): Step => {
    const rolls = next() < 0.7;
    return {
      advance: Math.floor(next() * 3000),
      roll: rolls ? { owner: Math.floor(next() * 7), dice: 1 + Math.floor(next() * 10), durationMs: 1000 + Math.floor(next() * 6000) } : null,
    };
  });
}

interface World {
  readonly startedAt: number;
  readonly roll: RollView;
}

function frameAt(world: readonly World[], now: number): RollView[] {
  return world.map(({ startedAt, roll: r }) => ({ ...r, elapsedMs: Math.min(r.durationMs, Math.max(0, now - startedAt)) }));
}

describe('planTrays の不変条件（操作列 20 本）', () => {
  it.each(Array.from({ length: 20 }, (_, i) => [i + 1]))('Given 操作列 %i / When 1 段ずつ割る / Then どの段でも契約を守る', (seed) => {
    let now = 0;
    let n = 0;
    const world: World[] = [];
    let previous = EMPTY_PLAN;
    /** 盤を持たないと決まった振り → 決まった時に転がっていたか */
    const unplaced = new Set<string>();
    let prevRollingSlots = new Map<string, number>();
    for (const step of stepsFor(seed)) {
      now += step.advance;
      if (step.roll !== null) {
        const r = step.roll;
        const owner = `o${r.owner}`;
        // 同じ人は転がっている間は振れない（サーバーが拒む）
        const busy = world.some((w) => w.roll.by.id === owner && now - w.startedAt < w.roll.durationMs);
        if (!busy) {
          n += 1;
          world.push({ startedAt: now, roll: roll(`r${n}`, owner, { dice: d6(r.dice), durationMs: r.durationMs }) });
        }
      }
      const rolls = frameAt(world, now);
      const p = planTrays({ rolls, sinceReceivedMs: 0, nowMs: now, previous, narrow: false });
      const byId = new Map(rolls.map((x) => [x.id, x]));
      // slot は重ならず、layout の位置の数未満
      const slots = p.placed.map((x) => x.slot);
      expect(new Set(slots).size).toBe(slots.length);
      for (const s of slots) expect(s).toBeLessThan(slotCountOf(p.layout));
      // ダイスの和は 10 以下
      const total = p.placed.reduce((sum, x) => sum + byId.get(x.rollId)!.dice.length, 0);
      expect(total).toBeLessThanOrEqual(MAX_STAGE_DICE);
      // 転がっていた盤は、止まるまで slot が同じ
      for (const [id, slot] of prevRollingSlots) {
        const still = byId.get(id);
        if (still !== undefined && still.elapsedMs < still.durationMs) expect(slotsOf(p)[id]).toBe(slot);
      }
      // 盤を持たないと決まった振りは、何かが転がっているあいだは後の段でも盤を持たない
      const anyRolling = rolls.some((x) => x.elapsedMs < x.durationMs);
      if (anyRolling) for (const id of unplaced) if (byId.has(id)) expect(idsOf(p)).not.toContain(id);
      for (const id of p.judged) if (!idsOf(p).includes(id)) unplaced.add(id);
      for (const id of idsOf(p)) unplaced.delete(id);
      prevRollingSlots = new Map(
        p.placed.filter((x) => byId.get(x.rollId)!.elapsedMs < byId.get(x.rollId)!.durationMs).map((x) => [x.rollId, x.slot]),
      );
      previous = p;
    }
  });
});
