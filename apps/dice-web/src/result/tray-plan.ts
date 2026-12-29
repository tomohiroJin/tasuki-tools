/**
 * 盤の区画の割り当て（#725・設計 §4.5・§12.7）。純粋判断で、**時計は読まない**（経過は引数で受ける）。
 *
 * どの振りをどの盤の位置（`slot`）に置くか、割り方（`layout`）をどうするかを決める。契約:
 * - **盤に入れるかは、その振りが届いた時点で 1 度だけ決める**（`judged`）。入れなかった振りは、後から区画や枠が
 *   空いても途中から盤に現れない。入る・入らないは古い順に決まる
 * - **届いた時点で既に止まっていた振り**（途中参加・再読み込み・狭い幅の間に届いた振り）は、いつ止まったか分からないので
 *   盤に入れない。盤が 1 つも無くなったときの「最新の 1 件」だけは別（下の規則）
 * - **転がっている盤の `slot` は止まるまで変えない**。誰かが振り直しても、他人の盤の `slot` は変わらない
 * - 同じ人の新しい振りは、その人の盤を同じ `slot` で置き換える
 * - 外せるのは、止まって `TRAY_LINGER_MS` を過ぎた盤だけ（転がっている盤・止まって間もない盤は外さない）。
 *   **止まった時刻は端末の時計で盤ごとに覚える**（`endsAt`）。サーバーの経過は `durationMs` で頭打ちなので、
 *   フレームが届くたびに数え直すと、閉じる時刻が延びてしまう。時計が戻っても、覚えた時刻を寄せるので残り続けない
 * - `layout` は転がっている間に大きくなりうる（single → pair → quad）。小さくするのは全部が止まってから
 * - 盤が 1 つも無く、全部が止まっているときは、最新の 1 件を single で置く（盤を空にしない）
 */
import { DEFAULT_ROLL_POWER, MAX_STAGE_DICE } from '@tasuki/dice-core';
import type { DiceView, RollView } from '@tasuki/dice-core';
import { elapsedNow, isHiddenOnStage, isSettled } from '../dice-view';
import { slotCountOf } from '../stage/types';
import type { StageDie, StageLayout, StageSlot, StageTray } from '../stage/types';

/** 止まってから盤を閉じられるようになるまで（ms。出発点。実画面で決める） */
export const TRAY_LINGER_MS = 4000;

interface PlacedTray {
  readonly rollId: string;
  readonly slot: StageSlot;
}

export interface TrayPlan {
  readonly layout: StageLayout;
  readonly placed: readonly PlacedTray[];
  /** 盤に入れるかを決め終えた振りの id（入れた・入れなかったの両方）。いまのログに残る id だけを持つ */
  readonly judged: readonly string[];
  /**
   * 盤に入っている振りが止まる（止まった）端末の時刻（`performance.now()`）。転がっている間は、フレームごとに見込みを
   * 置き直す。止まったら固定して動かさない（フレームが届いても戻さない）。既に閉じてよい盤は `-Infinity`
   */
  readonly endsAt: Readonly<Record<string, number>>;
}

export const EMPTY_PLAN: TrayPlan = { layout: 'single', placed: [], judged: [], endsAt: {} };

const LAYOUT_STEPS: readonly StageLayout[] = ['single', 'pair', 'quad'];
const MAX_TRAYS = slotCountOf('quad');

/** 盤が止まって、まだ閉じる時刻に届いていないか（画面の時計が描き直しを続ける間）。転がっている盤は含めない */
export function isTrayClosing(plan: TrayPlan, nowMs: number): boolean {
  return plan.placed.some((p) => {
    const endsAt = plan.endsAt[p.rollId];
    return endsAt !== undefined && endsAt <= nowMs && nowMs - endsAt < TRAY_LINGER_MS;
  });
}

/** 盤のダイスの数。D100 は 2 個と数える（`physicalCountOf` と同じ数え方） */
function stageDiceOf(roll: RollView): number {
  return roll.dice.reduce((sum, die) => sum + (die.sides === 100 ? 2 : 1), 0);
}

function layoutForCount(count: number): StageLayout {
  if (count <= 1) return 'single';
  return count === 2 ? 'pair' : 'quad';
}

/** 同じ割り当てか（描画の中で状態を更新するかの比べに使う） */
export function samePlan(a: TrayPlan, b: TrayPlan): boolean {
  return (
    a.layout === b.layout &&
    a.placed.length === b.placed.length &&
    a.placed.every((p, i) => p.rollId === b.placed[i]?.rollId && p.slot === b.placed[i]?.slot) &&
    a.judged.length === b.judged.length &&
    a.judged.every((id, i) => id === b.judged[i]) &&
    Object.keys(a.endsAt).length === Object.keys(b.endsAt).length &&
    Object.entries(a.endsAt).every(([id, t]) => b.endsAt[id] === t)
  );
}

export function planTrays(input: {
  rolls: readonly RollView[]; // 古い順（サーバーの並び）
  sinceReceivedMs: number; // 実際の時計（動きを減らす設定でも本物の時間を渡す）
  nowMs: number; // 端末の時計（`performance.now()`）。受け取った時刻 ＋ `sinceReceivedMs`
  previous: TrayPlan;
  narrow: boolean; // 40rem 未満
}): TrayPlan {
  const { rolls, sinceReceivedMs, nowMs, previous, narrow } = input;
  const since = Math.max(0, sinceReceivedMs);
  const latest = rolls[rolls.length - 1];
  if (latest === undefined) return EMPTY_PLAN;
  // 狭い幅は最新の 1 件だけ（新しい振りが来たら差し替える）。ほかの振りも「決め終えた」ことにする
  if (narrow) return { layout: 'single', placed: [{ rollId: latest.id, slot: 0 }], judged: rolls.map((r) => r.id), endsAt: {} };

  const byId = new Map(rolls.map((r) => [r.id, r]));
  const judged = new Set(previous.judged.filter((id) => byId.has(id)));
  const indexOf = new Map(rolls.map((r, i) => [r.id, i]));

  // 前の盤のうち、まだログにあって閉じていないもの（転がっている・止まって TRAY_LINGER_MS 未満）は同じ slot に残す。
  // 同じ人の新しい振りが同じ slot を引き継げるよう、閉じた盤の slot も持ち主ごとに覚える
  const ownerSlot = new Map<string, StageSlot>();
  const endsAt = new Map<string, number>();
  let live: PlacedTray[] = [];
  for (const placed of previous.placed) {
    const roll = byId.get(placed.rollId);
    if (roll === undefined) continue;
    ownerSlot.set(roll.by.id, placed.slot);
    const known = previous.endsAt[placed.rollId];
    let ends: number;
    if (!isSettled(roll, since)) {
      // 転がっている間は、受け取った経過から止まる時刻を見込み直す（フレームごと）
      ends = nowMs - since + roll.durationMs - roll.elapsedMs;
    } else if (known !== undefined) {
      // 止まったら固定する。時計が戻ったときは、いまの時刻へ寄せる（盤が残り続けない）
      ends = Math.min(known, nowMs);
    } else {
      ends = Math.min(nowMs, nowMs - since + roll.durationMs - roll.elapsedMs);
    }
    endsAt.set(placed.rollId, ends);
    if (nowMs - ends < TRAY_LINGER_MS) live.push(placed);
  }
  let layout: StageLayout = live.length === 0 ? 'single' : previous.layout;
  while (live.some((p) => p.slot >= slotCountOf(layout)) && layout !== 'quad') layout = LAYOUT_STEPS[LAYOUT_STEPS.indexOf(layout) + 1]!;

  // まだ決めていない振り（新しく届いた振り）を古い順に決める
  for (const roll of rolls) {
    if (judged.has(roll.id)) continue;
    judged.add(roll.id);
    // 届いた時点で既に止まっている振り（途中参加・再読み込み・狭い幅の間に届いた振り）は、いつ止まったか分からないので盤を持たない
    if (isSettled(roll, since)) continue;
    const owner = roll.by.id;
    const preferred = ownerSlot.get(owner);
    // 同じ人の前の盤は外れる
    live = live.filter((p) => byId.get(p.rollId)?.by.id !== owner);
    const used = live.reduce((sum, p) => sum + stageDiceOf(byId.get(p.rollId)!), 0);
    if (live.length >= MAX_TRAYS || used + stageDiceOf(roll) > MAX_STAGE_DICE) continue;
    const taken = new Set<number>(live.map((p) => p.slot));
    const freeIn = (l: StageLayout): StageSlot | undefined =>
      ([0, 1, 2, 3] as const).find((s) => s < slotCountOf(l) && !taken.has(s));
    let slot: StageSlot | undefined;
    if (preferred !== undefined && preferred < slotCountOf(layout) && !taken.has(preferred)) slot = preferred;
    else slot = freeIn(layout);
    while (slot === undefined && layout !== 'quad') {
      layout = LAYOUT_STEPS[LAYOUT_STEPS.indexOf(layout) + 1]!;
      slot = freeIn(layout);
    }
    if (slot === undefined) continue;
    live.push({ rollId: roll.id, slot });
    ownerSlot.set(owner, slot);
    endsAt.set(roll.id, nowMs - since + roll.durationMs - roll.elapsedMs);
  }

  live.sort((a, b) => indexOf.get(a.rollId)! - indexOf.get(b.rollId)!);
  const nothingRolling = rolls.every((r) => isSettled(r, since));
  let placed: readonly PlacedTray[] = live;
  if (nothingRolling) {
    if (live.length === 0) {
      // 盤を空にしない。最新の 1 件を single で置く
      layout = 'single';
      placed = [{ rollId: latest.id, slot: 0 }];
      // 閉じる時刻はもう過ぎている（時計を進め続けない）。覚えていれば、その時刻のまま
      if (!endsAt.has(latest.id)) endsAt.set(latest.id, Number.NEGATIVE_INFINITY);
    } else {
      // 全部が止まったら、slot を古い順に 0 から詰め直し、layout を数に合わせる
      layout = layoutForCount(live.length);
      placed = live.map((p, i) => ({ rollId: p.rollId, slot: i as StageSlot }));
    }
  } else if (live.length === 0) {
    layout = 'single';
  }

  const placedIds = new Set(placed.map((p) => p.rollId));
  return {
    layout,
    placed,
    judged: rolls.map((r) => r.id).filter((id) => judged.has(id)),
    endsAt: Object.fromEntries([...endsAt].filter(([id]) => placedIds.has(id))),
  };
}

/**
 * 置いた振りを舞台の盤にする。札の `value` は `isHiddenOnStage`（他人の伏せた振りは公開の後も `null`）。
 * `settleAll`（動きを減らす設定）は各盤の経過を `durationMs` にする（区画の決め方には使わない）。
 */
export function traysFromPlan(plan: TrayPlan, view: DiceView, sinceReceivedMs: number, settleAll: boolean): StageTray[] {
  const byId = new Map(view.rolls.map((r) => [r.id, r]));
  return plan.placed.flatMap((placed): StageTray[] => {
    const roll = byId.get(placed.rollId);
    if (roll === undefined) return [];
    const hidden = isHiddenOnStage(roll, view.you);
    return [
      {
        key: roll.id,
        owner: roll.by.name,
        dice: roll.dice.map((die): StageDie => ({ sides: die.sides, color: die.color, value: hidden ? null : (die.value ?? null) })),
        durationMs: roll.durationMs,
        power: roll.power ?? DEFAULT_ROLL_POWER,
        elapsedMs: settleAll ? roll.durationMs : elapsedNow(roll, sinceReceivedMs),
        slot: placed.slot,
      },
    ];
  });
}
