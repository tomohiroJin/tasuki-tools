/**
 * 組む画面の下書き（#429 spec §4.2）。**下書きは画面の状態**で、「ルームに読み込む」を押したときだけ
 * ルームのシナリオを置き換える。ここは下書きの形・ルームとの比べ方・検証の理由を持つ純粋関数だけを置く。
 *
 * 画面の分は文字のまま持つ（打ちかけの「」や「1」を壊さない）。送るときに秒（×60）へ直す。
 */
import {
  MAX_ITEMS,
  MAX_SCENARIO_TITLE,
  MAX_STEP_NAME,
  MAX_PLANNED_STEPS,
  MAX_ROUNDS,
  MAX_TOTAL_SEC,
  MIN_ROUNDS,
  STEP_SEC_MAX,
  STEP_SEC_MIN,
  ScenarioInputSchema,
  definitionOf,
  expand,
  hasControlChars,
  type AgendaView,
  type ScenarioInput,
  type StepInput,
  type TimeoutBehavior,
  roundsOf,
  totalPlannedSec,
} from '@tasuki/agenda-core';
import * as v from 'valibot';
import {
  NEED_STEP_TEXT,
  TITLE_CONTROL_TEXT,
  stepMinutesRangeText,
  stepNameBlankText,
  plannedStepsTooManyText,
  roundsRangeText,
  stepNameControlText,
  totalTooLongText,
} from './copy';
import type { SampleRepeat } from './sample-scenarios';

export interface DraftStep {
  /** React の key（並べ替えで行の入力が入れ替わらないように）。送らない */
  readonly key: number;
  readonly name: string;
  readonly minutes: string;
  readonly onTimeout: TimeoutBehavior;
}

export interface Draft {
  readonly title: string;
  readonly steps: readonly DraftStep[];
  /** くりかえしの回数。分の欄と同じく文字のまま持つ（新しい下書きは '1'） */
  readonly rounds: string;
  /** 同梱サンプルを選んだ下書きだけが持つ。保存や送信には含めない。 */
  readonly sampleRepeat?: SampleRepeat | undefined;
}

export const MIN_MINUTES = STEP_SEC_MIN / 60;
export const MAX_MINUTES = STEP_SEC_MAX / 60;
/** 行を足したときの分 */
const NEW_STEP_MINUTES = 5;

let keySeq = 0;
const nextKey = (): number => ++keySeq;
const draftStepFromInput = (step: StepInput): DraftStep =>
  ({ key: nextKey(), name: step.name, minutes: String(step.durationSec / 60), onTimeout: step.onTimeout });

/** 入力の上限で切る（`maxLength` は貼り付けや支援技術の入力を止めきらない） */
export const clipStepName = (s: string): string => s.slice(0, MAX_STEP_NAME);
export const clipTitle = (s: string): string => s.slice(0, MAX_SCENARIO_TITLE);

/** 回数の欄が既定の '1' でないなら、利用者が触ったので空と見なさない */
export const isEmptyDraft = (d: Draft): boolean => d.title === '' && d.steps.length === 0 && d.rounds === '1';

/** 空の下書き（会の名前・行・サンプルのくりかえしが無く、回数は既定の '1'）。`isEmptyDraft` が真になる */
export const clearedDraft = (): Draft => ({ title: '', steps: [], rounds: '1' });

/** 「下書きを空にする」を押せるか。空（`isEmptyDraft`）で、サンプルのくりかえしも無いなら、戻す先が無い */
export const canClearDraft = (d: Draft): boolean => !isEmptyDraft(d) || d.sampleRepeat !== undefined;

export function draftFromInput(input: ScenarioInput): Draft {
  return {
    title: input.title,
    steps: input.steps.map(draftStepFromInput),
    rounds: String(roundsOf(input)),
  };
}

/** ルームのシナリオ（開始前の写し）を入力の形へ戻す。展開済みの全部ではなく 1 回目と回数から組み直す */
export function inputFromView(view: AgendaView): ScenarioInput {
  return definitionOf(view);
}

/** 分の欄を整数として読む。数でなければ null（範囲は見ない） */
export function minutesOf(step: DraftStep): number | null {
  const t = step.minutes.trim();
  if (!/^\d+$/.test(t)) return null;
  return Number(t);
}

/** 回数の欄を整数として読む。数でなければ null（範囲は見ない） */
export function roundsOfDraft(d: Draft): number | null {
  const t = d.rounds.trim();
  if (!/^\d+$/.test(t)) return null;
  return Number(t);
}

export const roundsInRange = (n: number | null): n is number => n !== null && n >= MIN_ROUNDS && n <= MAX_ROUNDS;

/** −／＋ で回数を 1 つ動かす。読めない欄は下限から数え直す */
export function bumpRounds(d: Draft, delta: -1 | 1): string {
  const cur = roundsOfDraft(d);
  const base = cur === null ? MIN_ROUNDS : cur + delta;
  return String(Math.min(MAX_ROUNDS, Math.max(MIN_ROUNDS, base)));
}

const inRange = (m: number | null): m is number => m !== null && m >= MIN_MINUTES && m <= MAX_MINUTES;

/**
 * 下書きを送る形にする（検証はしない）。分が読めない行は 0 秒として残す（検証で落ちる）。
 * 回数が 1（または読めない）なら `rounds` キーを持たない。0・31 などは載せて、検証で落とす。
 */
export function inputFromDraft(d: Draft): ScenarioInput {
  const steps = d.steps.map((s) => ({ name: s.name, durationSec: (minutesOf(s) ?? 0) * 60, onTimeout: s.onTimeout }));
  const rounds = roundsOfDraft(d);
  return rounds === null || rounds === 1 ? { title: d.title, steps } : { title: d.title, steps, rounds };
}

/** 比べるための鍵（名前・秒・振る舞いの並びと会の名前と回数） */
export function scenarioKey(input: ScenarioInput): string {
  return JSON.stringify([input.title, roundsOf(input), input.steps.map((s) => [s.name, s.durationSec, s.onTimeout])]);
}

export type DraftCheck = { readonly ok: true; readonly input: ScenarioInput } | { readonly ok: false; readonly reason: string };

/** 最初に見つかった理由を 1 つ返す。理由の順は画面の上から（会の名前 → 行 → 回数 → 区切りの数 → 合計） */
function firstReason(d: Draft): string | null {
  if (d.steps.length === 0) return NEED_STEP_TEXT;
  if (hasControlChars(d.title)) return TITLE_CONTROL_TEXT;
  for (const [i, s] of d.steps.entries()) {
    if (s.name.trim() === '') return stepNameBlankText(i + 1);
    if (hasControlChars(s.name)) return stepNameControlText(i + 1);
    if (!inRange(minutesOf(s))) return stepMinutesRangeText(i + 1);
  }
  const rounds = roundsOfDraft(d);
  if (!roundsInRange(rounds)) return roundsRangeText();
  const planned = d.steps.length * rounds;
  if (planned > MAX_PLANNED_STEPS) return plannedStepsTooManyText(planned);
  const total = totalMinutes(d);
  if (total * 60 > MAX_TOTAL_SEC) return totalTooLongText(total);
  return null;
}

/**
 * 下書きを検証する。**合否は `ScenarioInputSchema` が決める**（サーバーと同じ境界）。ただし回数の欄が読めないときだけはスキーマの前で止める
 * （`inputFromDraft` が読めない回数を落とすので、そのままではスキーマを通ってしまうため）。理由の文はここで組む。
 * スキーマが落としたのに理由が見つからないときも、押させない（理由は汎用の一文）。
 */
export function checkDraft(d: Draft, fallbackReason: string): DraftCheck {
  const input = inputFromDraft(d);
  // 読めない回数は入力から落ちる（1 回扱い）ので、スキーマの前に止める
  if (roundsOfDraft(d) === null) return { ok: false, reason: firstReason(d) ?? roundsRangeText() };
  if (v.safeParse(ScenarioInputSchema, input).success) return { ok: true, input };
  return { ok: false, reason: firstReason(d) ?? fallbackReason };
}

/** 1 回あたりの分（読める行だけ） */
export function perRoundMinutes(d: Draft): number {
  return d.steps.reduce((sum, s) => sum + (minutesOf(s) ?? 0), 0);
}

/** 全部の分（1 回あたり × 回数。回数が読めなければ 1 回として数える） */
export function totalMinutes(d: Draft): number {
  return perRoundMinutes(d) * (roundsOfDraft(d) ?? 1);
}

/**
 * プレビューの盤に渡す開始前の写し。分が範囲内の行だけで組む（打ちかけの行で盤が崩れないように）。
 * 描ける行が無ければ null。
 */
export function previewView(d: Draft): AgendaView | null {
  const steps = d.steps
    .filter((s) => inRange(minutesOf(s)))
    .map((s) => ({ name: s.name, durationSec: (minutesOf(s) ?? 0) * 60, onTimeout: s.onTimeout }));
  if (steps.length === 0) return null;
  // 回数が読めない・範囲外のときは 1 回として展開する
  const parsed = roundsOfDraft(d);
  const rounds = roundsInRange(parsed) ? parsed : 1;
  return {
    phase: 'idle',
    title: d.title,
    rounds,
    steps: expand({ title: d.title, steps, ...(rounds === 1 ? {} : { rounds }) }),
    currentId: null,
    runElapsedMs: 0,
    stepTimerMs: 0,
    stepSpentMs: 0,
    undo: null,
    advanceSeq: 0,
    parking: [],
  };
}

// 行の編集（新しい下書きを返す）

/** 足したあとの「ステップ × 回数」が上限を超えるなら足せない。回数が読めない・範囲外のときは 1 回として数える */
export const canAddStep = (d: Draft): boolean => d.steps.length < MAX_ITEMS && (d.steps.length + 1) * effectiveRounds(d) <= MAX_PLANNED_STEPS;

/** 数える回数。読めない・範囲外（`MIN_ROUNDS`〜`MAX_ROUNDS` の外）は別の理由の欄が示すので 1 回として数える */
const effectiveRounds = (d: Draft): number => {
  const r = roundsOfDraft(d);
  return roundsInRange(r) ? r : 1;
};

/** 足せない理由が定義の数の上限（`MAX_ITEMS`）か（そうでなければ展開後の上限） */
export const addBlockedByItems = (d: Draft): boolean => d.steps.length >= MAX_ITEMS;

export function addStep(d: Draft): Draft {
  if (!canAddStep(d)) return d;
  return { ...d, steps: [...d.steps, { key: nextKey(), name: '', minutes: String(NEW_STEP_MINUTES), onTimeout: 'wait' }] };
}

/** まとめて足せない理由。区切りの数（定義）→ 展開後の数 → 合計の順に見る */
export type ImportBlock = 'items' | 'planned' | 'total';

export function importBlock(d: Draft, count: number, minutes: number): ImportBlock | null {
  const items = d.steps.length + count;
  if (items > MAX_ITEMS) return 'items';
  const rounds = effectiveRounds(d);
  if (items * rounds > MAX_PLANNED_STEPS) return 'planned';
  if ((perRoundMinutes(d) + count * minutes) * rounds * 60 > MAX_TOTAL_SEC) return 'total';
  return null;
}

/**
 * まだ足していない話題。足してあるかは状態に持たず、ステップの名前で決める（足す時と同じ字に切って比べる）。
 * 二重に足さないために、件数・上限の判定はこれだけで数える
 */
export function topicsToAdd<T extends { readonly title: string }>(d: Draft, items: readonly T[]): T[] {
  const names = new Set(d.steps.map((s) => s.name.trim()));
  return items.filter((item) => !names.has(clipStepName(item.title)));
}

/** `keys` の行のうち残っているものを消す（無ければ同じ参照）。くりかえしの組の扱いは 1 行ずつ消すのと同じ */
export function removeStepsByKey(d: Draft, keys: ReadonlySet<number>): Draft {
  return d.steps.reduceRight((next, step, i) => (keys.has(step.key) ? removeStep(next, i) : next), d);
}

/** 題を順に末尾へ足す。一部だけは足さない（足せない・題が無いなら同じ参照） */
export function addTopicSteps(d: Draft, titles: readonly string[], minutes: number): Draft {
  if (titles.length === 0 || importBlock(d, titles.length, minutes) !== null) return d;
  const added = titles.map((title): DraftStep => ({ key: nextKey(), name: clipStepName(title), minutes: String(minutes), onTimeout: 'wait' }));
  return { ...d, steps: [...d.steps, ...added] };
}

export function updateStep(d: Draft, index: number, patch: Partial<Omit<DraftStep, 'key'>>): Draft {
  return { ...d, steps: d.steps.map((s, i) => (i === index ? { ...s, ...patch } : s)) };
}

export function maxSampleRepeats(d: Draft, repeat: SampleRepeat): number {
  const rounds = effectiveRounds(d);
  const otherSteps = d.steps.length - repeat.count * repeat.steps.length;
  const stepLimit = Math.min(MAX_ITEMS, Math.floor(MAX_PLANNED_STEPS / rounds));
  const countBySteps = Math.floor((stepLimit - otherSteps) / repeat.steps.length);
  const remainingSec = MAX_TOTAL_SEC / rounds - perRoundMinutes(d) * 60;
  const countByTime = repeat.count + Math.floor(remainingSec / totalPlannedSec(repeat.steps));
  // 他の欄を編集して上限を超えた場合も、現在値を表示し、回数を減らせるようにする。
  return Math.max(repeat.count, Math.min(countBySteps, countByTime));
}

/** 増やすときは元のサンプルから新しい組を足し、減らすときは末尾の組から取り除く。 */
export function changeSampleRepeats(d: Draft, count: number): Draft {
  const repeat = d.sampleRepeat;
  if (repeat === undefined || !Number.isInteger(count) || count < 1 || count > maxSampleRepeats(d, repeat) || count === repeat.count) return d;

  const kept = d.steps.slice(0, repeat.start + Math.min(count, repeat.count) * repeat.steps.length);
  const added = Array.from({ length: Math.max(0, count - repeat.count) }, () => repeat.steps.map(draftStepFromInput)).flat();
  const tail = d.steps.slice(repeat.start + repeat.count * repeat.steps.length);
  return { ...d, steps: [...kept, ...added, ...tail], sampleRepeat: { ...repeat, count } };
}

export function removeStep(d: Draft, index: number): Draft {
  const steps = d.steps.filter((_, i) => i !== index);
  const repeat = d.sampleRepeat;
  if (repeat === undefined || index < 0 || index >= repeat.start + repeat.count * repeat.steps.length) return { ...d, steps };
  // 組の途中を削除したら、残りは利用者が独立に編集する区切りとして扱う。
  const sampleRepeat = index < repeat.start ? { ...repeat, start: repeat.start - 1 } : undefined;
  return { ...d, steps, sampleRepeat };
}

/** 隣と入れ替える（delta は −1 か +1）。端を越えるなら変えない */
export function moveStep(d: Draft, index: number, delta: -1 | 1): Draft {
  const to = index + delta;
  if (to < 0 || to >= d.steps.length) return d;
  const steps = [...d.steps];
  const [moved] = steps.splice(index, 1);
  if (moved === undefined) return d;
  steps.splice(to, 0, moved);
  const repeat = d.sampleRepeat;
  const touchesRepeat = repeat !== undefined
    && Math.max(index, to) >= repeat.start
    && Math.min(index, to) < repeat.start + repeat.count * repeat.steps.length;
  return touchesRepeat ? { ...d, steps, sampleRepeat: undefined } : { ...d, steps };
}

/** −／＋ で分を 1 つ動かす。読めない欄は下限から数え直す */
export function bumpMinutes(step: DraftStep, delta: -1 | 1): string {
  const cur = minutesOf(step);
  const base = cur === null ? MIN_MINUTES : cur + delta;
  return String(Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, base)));
}
