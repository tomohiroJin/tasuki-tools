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

function plan(rolls: RollView[], over: Partial<{ since: number; previous: TrayPlan; narrow: boolean }> = {}): TrayPlan {
  return planTrays({ rolls, sinceReceivedMs: over.since ?? 0, previous: over.previous ?? EMPTY_PLAN, narrow: over.narrow ?? false });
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
    const rolls = [roll('a', 'あや', { elapsedMs: 1000 }), roll('b', 'ゆう', { elapsedMs: 1000 })];
    const before = plan(rolls);
    expect(slotsOf(before)).toEqual({ a: 0, b: 1 });
    const after = plan([...rolls, roll('a2', 'あや')], { previous: before, since: 100 });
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
    // 5 人目のフレームを受けた時点で、a は止まって 4 秒たっている（フレームの elapsedMs は受け取った時点の経過）
    const after = plan(
      [
        roll('a', 'あや', { durationMs: 1000, elapsedMs: 1000 }),
        roll('b', 'ゆう', { durationMs: 20000, elapsedMs: 5000 }),
        roll('c', 'しん', { durationMs: 20000, elapsedMs: 5000 }),
        roll('d', 'まい', { durationMs: 20000, elapsedMs: 5000 }),
        roll('e', 'れん', { durationMs: 20000, elapsedMs: 0 }),
      ],
      { previous: before, since: 0 },
    );
    // a は elapsedMs が durationMs で頭打ち（止まってからの時間は since でしか進まない）ので、時計を進めて確かめる
    const later = plan(
      [
        roll('a', 'あや', { durationMs: 1000, elapsedMs: 1000 }),
        roll('b', 'ゆう', { durationMs: 20000, elapsedMs: 5000 }),
        roll('c', 'しん', { durationMs: 20000, elapsedMs: 5000 }),
        roll('d', 'まい', { durationMs: 20000, elapsedMs: 5000 }),
        roll('e', 'れん', { durationMs: 20000, elapsedMs: 0 }),
      ],
      { previous: before, since: TRAY_LINGER_MS },
    );
    expect(slotsOf(after)).toEqual({ a: 0, b: 1, c: 2, d: 3 });
    expect(slotsOf(later)).toEqual({ b: 1, c: 2, d: 3, e: 0 });
  });

  it('Given 8 個と 8 個が転がっている / When 6 個の振りが来る / Then 盤を持たない（22 個になる）', () => {
    const base = [roll('a', 'あや', { dice: d6(8) }), roll('b', 'ゆう', { dice: d6(8) })];
    const before = plan(base);
    const after = plan([...base, roll('c', 'しん', { dice: d6(6) })], { previous: before });
    expect(idsOf(after)).toEqual(['a', 'b']);
  });

  it('Given 8 個と 8 個が転がっている / When 4 個の振りが来る / Then 入る（20 個ちょうど）', () => {
    const base = [roll('a', 'あや', { dice: d6(8) }), roll('b', 'ゆう', { dice: d6(8) })];
    const before = plan(base);
    const after = plan([...base, roll('c', 'しん', { dice: d6(4) })], { previous: before });
    expect(idsOf(after)).toEqual(['a', 'b', 'c']);
  });

  it('Given D100 を 4 個（物理 8 個）と 10D6 / When 3 個の振りが来る / Then 盤を持たない（21 個）', () => {
    const d100s: DieView[] = Array.from({ length: 4 }, () => ({ sides: 100, color: 'ruby', value: 50 }));
    const base = [roll('a', 'あや', { dice: d100s }), roll('b', 'ゆう', { dice: d6(10) })];
    const before = plan(base);
    expect(idsOf(before)).toEqual(['a', 'b']);
    const after = plan([...base, roll('c', 'しん', { dice: d6(3) })], { previous: before });
    expect(idsOf(after)).toEqual(['a', 'b']);
  });

  it('Given pair で slot 0 が止まって TRAY_LINGER_MS を過ぎた・slot 1 が転がっている / When 新しい振り / Then 新しい振りは slot 0 に入り、slot 1 は動かない', () => {
    const before: TrayPlan = { layout: 'pair', placed: [{ rollId: 'a', slot: 0 }, { rollId: 'b', slot: 1 }], judged: ['a', 'b'] };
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
    const before: TrayPlan = { layout: 'pair', placed: [{ rollId: 'a', slot: 0 }, { rollId: 'b', slot: 1 }], judged: ['a', 'b'] };
    const rolls = [roll('a', 'あや', { elapsedMs: 1000 }), roll('b', 'ゆう', { elapsedMs: 1000 })];
    const after = plan(rolls, { previous: before, since: TRAY_LINGER_MS });
    expect(after.layout).toBe('single');
    expect(after.placed).toEqual([{ rollId: 'b', slot: 0 }]);
  });

  it('Given 全部止まり、2 つは TRAY_LINGER_MS を過ぎて 1 つだけ未満 / When 割る / Then 閉じた盤を外し、残る 1 つを slot 0 に詰め直す', () => {
    const before: TrayPlan = {
      layout: 'quad',
      placed: [
        { rollId: 'a', slot: 0 },
        { rollId: 'b', slot: 1 },
        { rollId: 'c', slot: 3 },
      ],
      judged: ['a', 'b', 'c'],
    };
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
    const before: TrayPlan = { layout: 'pair', placed: [{ rollId: 'a', slot: 0 }, { rollId: 'b', slot: 1 }], judged: ['a', 'b'] };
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
    const before: TrayPlan = { layout: 'pair', placed: [{ rollId: 'gone', slot: 1 }], judged: ['gone'] };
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

describe('traysFromPlan', () => {
  it('Given 他人の伏せた未公開の振り（値が載っている） / When traysFromPlan / Then value は null', () => {
    const leaked = roll('x', 'ゆう', { secret: true, revealed: false, elapsedMs: 1000 });
    const view = diceView([leaked]);
    const trays = traysFromPlan(plan(view.rolls), view, 0, false);
    expect(trays[0]?.dice.map((d) => d.value)).toEqual([null, null]);
  });

  it('Given 他人の伏せた振りが公開された / When traysFromPlan / Then 盤の札は value null のまま', () => {
    const revealed = roll('x', 'ゆう', { secret: true, revealed: true, elapsedMs: 1000 });
    const view = diceView([revealed]);
    expect(traysFromPlan(plan(view.rolls), view, 0, false)[0]?.dice.map((d) => d.value)).toEqual([null, null]);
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
    const stale: TrayPlan = { layout: 'single', placed: [{ rollId: 'ghost', slot: 0 }], judged: ['ghost'] };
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
      const p = planTrays({ rolls, sinceReceivedMs: 0, previous, narrow: false });
      const byId = new Map(rolls.map((x) => [x.id, x]));
      // slot は重ならず、layout の位置の数未満
      const slots = p.placed.map((x) => x.slot);
      expect(new Set(slots).size).toBe(slots.length);
      for (const s of slots) expect(s).toBeLessThan(slotCountOf(p.layout));
      // ダイスの和は 20 以下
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
