/**
 * 振る内容の検証・数え方・式の文字列化（#725）。
 */

import { err, ok, type Result } from "neverthrow";
import type { DiceError } from "./errors.js";
import { MAX_MODIFIER_ABS, MAX_PHYSICAL_DICE, MAX_TERMS } from "./limits.js";
import { AUTO_COLOR, DICE_COLORS, DICE_SIDES, TERM_COLORS, type DiceColor, type RollSpec, type Term } from "./types.js";

const fail = (code: DiceError["code"]): Result<RollSpec, DiceError> => err({ code });

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** D100 の 1 個は 10 の位と 1 の位の 2 個。 */
export function physicalCountOf(spec: RollSpec): number {
  return spec.terms.reduce((sum, t) => sum + t.count * (t.sides === 100 ? 2 : 1), 0);
}

/**
 * 振る内容を検証する。wire から来た値（型を信用できない）も守る。
 * 例外は投げない。
 */
export function validateSpec(spec: RollSpec): Result<RollSpec, DiceError> {
  const raw: unknown = spec;
  if (!isRecord(raw) || !Array.isArray(raw.terms) || raw.terms.length === 0) {
    return fail("DICE_EMPTY");
  }
  if (raw.terms.length > MAX_TERMS) return fail("DICE_TOO_MANY");

  for (const t of raw.terms as unknown[]) {
    if (!isRecord(t)) return fail("DICE_EMPTY");
    if (typeof t.count !== "number" || !Number.isInteger(t.count) || t.count < 1) {
      return fail("DICE_EMPTY");
    }
    if (!(DICE_SIDES as readonly unknown[]).includes(t.sides)) return fail("DICE_INVALID_SIDES");
    if (!(TERM_COLORS as readonly unknown[]).includes(t.color)) return fail("DICE_INVALID_COLOR");
  }

  if (physicalCountOf(spec) > MAX_PHYSICAL_DICE) return fail("DICE_TOO_MANY");

  const m = raw.modifier;
  if (typeof m !== "number" || !Number.isInteger(m) || Math.abs(m) > MAX_MODIFIER_ABS) {
    return fail("DICE_INVALID_MODIFIER");
  }
  return ok(spec);
}

/**
 * ダイス 1 個ずつの色（項の順に展開。D100 は 1 個）。**サーバーと画面が同じ割り振りを使う**。
 * 色を選んだ項のダイスはその色のまま。おまかせ（`auto`）の項のダイスは、振りの中の通し番号 i に `DICE_COLORS[i % 色の数]` を当てる。
 * 通し番号は選んだ色の項のダイスも数える（飛ばさない）ので、色を選び直しても、ほかの項の色は動かない。
 */
export function assignDiceColors(terms: readonly Pick<Term, "count" | "color">[]): DiceColor[] {
  const colors: DiceColor[] = [];
  for (const t of terms) {
    for (let i = 0; i < t.count; i++) {
      colors.push(t.color === AUTO_COLOR ? (DICE_COLORS[colors.length % DICE_COLORS.length] ?? "ruby") : t.color);
    }
  }
  return colors;
}

/** `2D6+1D4+2` の形に書く。修正値 0 は書かず、色は出さない。 */
export function formatExpr(spec: RollSpec): string {
  const body = spec.terms.map((t) => `${t.count}D${t.sides}`).join("+");
  if (spec.modifier > 0) return `${body}+${spec.modifier}`;
  if (spec.modifier < 0) return `${body}-${-spec.modifier}`;
  return body;
}

/** 転がる時間が個数に応じて伸びる個数の上限（これを超えても長くならない。D6 を多く振ると止まってから結果が出るまでに空白ができたため） */
const DURATION_COUNT_CAP = 8;

/**
 * 振りの演出の長さ（ms）。`1900 + 150 × min(個数, 8)`（2050〜3100ms）。個数が増えても短くならず、8 個で頭打ちになる（狭義の単調ではない）。
 * 3D の PR が実機で測って決めた式（ADR 0039 の追記（2026-12-06・#725 の 2）の決め 1。設計 §11 の見込みを改めた）。
 */
export function rollDurationMs(physicalCount: number): number {
  return 1900 + 150 * Math.min(physicalCount, DURATION_COUNT_CAP);
}
