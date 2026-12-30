/**
 * 受け手ごとの投影（#725）。**伏せた出目が本人以外へ届かないことの要**。
 *
 * 他人の伏せた未公開の振りは、各ダイスの `value` と `RollView` の `total`・`name` を
 * **キーごと作らない**（`undefined` も代入しない）。名前は中身を推し量れるので、出目と同じく伏せる。式・修正値・面・色は全員に出す（設計 §4.4）。
 */
import type { DiceState, Roll } from "./dice.js";
import { formatExpr, physicalCountOf, rollDurationMs } from "./spec.js";
import type { DiceColor, DiceSides, RollPower } from "./types.js";

export interface DieView {
  sides: DiceSides;
  color: DiceColor;
  value?: number;
}

export interface RollView {
  id: string;
  by: { id: string; name: string };
  expr: string;
  /** 振ったパターンの名前。名前の無い振りと、他人の伏せた未公開の振りには無い。古いサーバーの枠にも無い */
  name?: string | undefined;
  dice: DieView[];
  modifier: number;
  total?: number;
  secret: boolean;
  revealed: boolean;
  /** 転がりの強さ。このサーバーは必ず配る。任意なのは、古いサーバーの枠に無いから */
  power?: RollPower | undefined;
  durationMs: number;
  elapsedMs: number;
}

export interface DiceView {
  you: string;
  rolls: RollView[];
}

const isHiddenFrom = (r: Roll, viewerId: string): boolean => r.secret && !r.revealed && r.by.id !== viewerId;

function viewOf(r: Roll, viewerId: string, now: number): RollView {
  const durationMs = rollDurationMs(physicalCountOf(r.spec));
  const hidden = isHiddenFrom(r, viewerId);
  const base: RollView = {
    id: r.id,
    by: { id: r.by.id, name: r.by.name },
    expr: formatExpr(r.spec),
    dice: r.dice.map((d): DieView => (hidden ? { sides: d.sides, color: d.color } : { sides: d.sides, color: d.color, value: d.value })),
    modifier: r.spec.modifier,
    secret: r.secret,
    revealed: r.revealed,
    power: r.power,
    durationMs,
    elapsedMs: Math.min(durationMs, Math.max(0, Math.floor(now - r.startedAt))),
  };
  return hidden ? base : { ...base, ...(r.name === undefined ? {} : { name: r.name }), total: r.total };
}

export function toView(s: DiceState, viewerId: string, now: number): DiceView {
  return { you: viewerId, rolls: s.rolls.map((r) => viewOf(r, viewerId, now)) };
}
