/**
 * 振る・伏せた振りを公開する（#725）。
 *
 * 時計（`now`）と乱数（`randomInt`）は引数で受け、環境から読まない
 * （`scripts/audit-domain-side-effects.mjs`）。**乱数の権威はサーバー**で、出目はここで決まる。
 */
import { err, ok, type Result } from "neverthrow";
import type { DiceError } from "./errors.js";
import { LOG_LIMIT } from "./limits.js";
import { assignDiceColors, physicalCountOf, rollDurationMs, validateSpec } from "./spec.js";
import { DEFAULT_ROLL_POWER, type DiceColor, type DiceSides, type RollPower, type RollSpec } from "./types.js";

export interface RolledDie {
  readonly sides: DiceSides;
  readonly color: DiceColor;
  readonly value: number;
}

export interface Roll {
  /** `r${seq}`（状態の連番から作る） */
  readonly id: string;
  /** 名前は振った時点の写し */
  readonly by: { readonly id: string; readonly name: string };
  readonly spec: RollSpec;
  /** 振ったパターンの名前。振った時点の写し。無いときはキーごと持たない */
  readonly name?: string;
  /** 項の順に展開。D100 は `{ sides: 100, value: 1..100 }` の 1 件 */
  readonly dice: readonly RolledDie[];
  /** 出目の和 ＋ 修正値 */
  readonly total: number;
  readonly secret: boolean;
  readonly revealed: boolean;
  /** 転がりの強さ。見た目だけで、出目には効かない */
  readonly power: RollPower;
  /** 単調時計。wire に載せない */
  readonly startedAt: number;
}

export interface DiceState {
  readonly nextSeq: number;
  /** 古い順・`LOG_LIMIT` 件まで */
  readonly rolls: readonly Roll[];
}

export const INITIAL_DICE_STATE: DiceState = { nextSeq: 1, rolls: [] };

const fail = (code: DiceError["code"]): Result<DiceState, DiceError> => err({ code });

/** その振りの演出が終わる時刻までの長さ（ms） */
const durationOf = (r: Roll): number => rollDurationMs(physicalCountOf(r.spec));

/** 演出が終わっていない（境界は含めない: ちょうど長さが経てば終わり） */
const isRolling = (r: Roll, now: number): boolean => now - r.startedAt < durationOf(r);

/** wire 由来の余計なキーを持ち込まないよう、使うキーだけに詰め直す */
const normalize = (spec: RollSpec): RollSpec => ({
  terms: spec.terms.map((t) => ({ count: t.count, sides: t.sides, color: t.color })),
  modifier: spec.modifier,
});

/** 乱数源が契約（`[0, n)` の整数）を破ったら undefined */
const drawDie = (randomInt: (n: number) => number, sides: number): number | undefined => {
  const v = randomInt(sides);
  return Number.isInteger(v) && v >= 0 && v < sides ? v + 1 : undefined;
};

export function roll(
  s: DiceState,
  input: {
    by: { id: string; name: string };
    spec: RollSpec;
    secret: boolean;
    power?: RollPower | undefined;
    /** 整えた後の名前（長さと文字の扱いは呼ぶ側の境界が確かめる）。空は無しと同じ */
    name?: string | undefined;
    now: number;
    randomInt: (n: number) => number;
  },
): Result<DiceState, DiceError> {
  const valid = validateSpec(input.spec);
  if (valid.isErr()) return err(valid.error);
  const spec = normalize(valid.value);

  const previous = [...s.rolls].reverse().find((r) => r.by.id === input.by.id);
  if (previous !== undefined && isRolling(previous, input.now)) return fail("DICE_STILL_ROLLING");

  // おまかせの項は、振りの中の通し番号で 1 個ずつ具体的な色にする（配るダイスはいつも具体的な色を持つ）
  const colors = assignDiceColors(spec.terms);
  const dice: RolledDie[] = [];
  for (const t of spec.terms) {
    for (let i = 0; i < t.count; i++) {
      const value = drawDie(input.randomInt, t.sides);
      if (value === undefined) return fail("DICE_INVALID_RANDOM");
      dice.push({ sides: t.sides, color: colors[dice.length] ?? "ruby", value });
    }
  }

  const made: Roll = {
    id: `r${s.nextSeq}`,
    by: { id: input.by.id, name: input.by.name },
    spec,
    ...(input.name ? { name: input.name } : {}),
    dice,
    total: dice.reduce((sum, d) => sum + d.value, 0) + spec.modifier,
    secret: input.secret,
    revealed: false,
    power: input.power ?? DEFAULT_ROLL_POWER,
    startedAt: input.now,
  };
  return ok({ nextSeq: s.nextSeq + 1, rolls: [...s.rolls, made].slice(-LOG_LIMIT) });
}

/**
 * ログのリセット（#909）。止まった振りだけを消し、転がっている振りは残す（画面が行にする前の振りを消さない）。
 * `nextSeq` は巻き戻さない（消した振りと同じ id ができると、画面が取り違える）。
 * 消すものが無ければ同じ参照を返す（サーバーは全員へ配らない）。
 */
export function clear(s: DiceState, now: number): DiceState {
  const rolls = s.rolls.filter((r) => isRolling(r, now));
  return rolls.length === s.rolls.length ? s : { ...s, rolls };
}

export function reveal(
  s: DiceState,
  input: { rollId: string; by: string; now: number },
): Result<DiceState, DiceError> {
  const target = s.rolls.find((r) => r.id === input.rollId);
  if (target === undefined) return fail("ROLL_NOT_FOUND");
  if (target.by.id !== input.by) return fail("ROLL_NOT_YOURS");
  // 伏せていない・公開済みは何も変えない（転がっている最中でも拒まない）
  if (!target.secret || target.revealed) return ok(s);
  if (isRolling(target, input.now)) return fail("DICE_STILL_ROLLING");
  return ok({ ...s, rolls: s.rolls.map((r) => (r === target ? { ...r, revealed: true } : r)) });
}
