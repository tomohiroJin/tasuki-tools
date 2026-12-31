/**
 * 「あとで話す」置き場（#942）。会の脱線した話を置いて先へ進むための、ルームの全員で同じ一覧。
 *
 * - **会の段（開始前・進行中・終了）に関わらず足せて消せる。** シナリオの置き換え・最初からのやり直しでも残る
 *   （`replaceScenario`・`reset` が引き継ぐ。ルームが消えれば一緒に消える）
 * - **置いた人は持たない**（原則 XI）。済みの印も持たず、消すだけ。同じ字を重ねて置いてよい
 * - 状態が変わらない操作は**同じ参照を返す**（`agenda.ts` と同じ決まり）
 */
import { err, ok, type Result } from "neverthrow";
import type { AgendaError } from "./errors.js";
import { MAX_PARKING_ITEMS, MAX_PARKING_TEXT } from "./limits.js";
import { hasControlChars } from "./text.js";
import type { AgendaState } from "./types.js";

export type ParkingErrorCode = "PARKING_BLANK" | "PARKING_TOO_LONG" | "PARKING_CONTROL" | "PARKING_FULL";

/**
 * 置ける字かを見て、置く形（前後の空白を落とした字）を返す。画面も送る前に同じ関数で確かめる。
 * `count` はいま置いてある件数。
 */
export function checkParkingText(count: number, raw: string): Result<string, ParkingErrorCode> {
  const text = raw.trim();
  if (text === "") return err("PARKING_BLANK");
  if (hasControlChars(text)) return err("PARKING_CONTROL");
  if (text.length > MAX_PARKING_TEXT) return err("PARKING_TOO_LONG");
  if (count >= MAX_PARKING_ITEMS) return err("PARKING_FULL");
  return ok(text);
}

/** 末尾に 1 件置く。 */
export function park(s: AgendaState, raw: string): Result<AgendaState, AgendaError<ParkingErrorCode>> {
  const { items, nextId } = s.parking;
  return checkParkingText(items.length, raw)
    .map((text) => ({ ...s, parking: { items: [...items, { id: `p-${nextId}`, text }], nextId: nextId + 1 } }))
    .mapErr((code) => ({ code }));
}

/** 1 件消す。無い `id`（古い画面・2 人目の押下）は何もしない。番号は使い回さない。 */
export function unpark(s: AgendaState, id: string): Result<AgendaState, never> {
  const items = s.parking.items.filter((i) => i.id !== id);
  return ok(items.length === s.parking.items.length ? s : { ...s, parking: { ...s.parking, items } });
}
