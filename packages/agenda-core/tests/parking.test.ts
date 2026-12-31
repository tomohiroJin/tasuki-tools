/**
 * 「あとで話す」置き場の規則（#942）。どの段でも足せて消せる・上限・理由つきの断り・入れ替え／やり直しで残る。
 */
import * as v from "valibot";
import { describe, expect, it } from "vitest";
import {
  AgendaCommandSchema,
  AgendaFrameSchema,
  INITIAL_AGENDA_STATE,
  MAX_PARKING_ITEMS,
  MAX_PARKING_TEXT,
  checkParkingText,
  goBack,
  next,
  park,
  replaceScenario,
  reset,
  start,
  toView,
  undoAdvance,
  unpark,
  type AgendaState,
} from "../src/index.js";

const scenario = { title: "会", steps: [{ name: "a", durationSec: 60, onTimeout: "wait" as const }, { name: "b", durationSec: 60, onTimeout: "wait" as const }] };
const parked = (s: AgendaState, text: string): AgendaState => park(s, text)._unsafeUnwrap();
const texts = (s: AgendaState): string[] => s.parking.items.map((i) => i.text);
const codeOf = (s: AgendaState, text: string): string | null => {
  const r = park(s, text);
  return r.isErr() ? r.error.code : null;
};
const fullState = (): AgendaState =>
  Array.from({ length: MAX_PARKING_ITEMS }, (_, i) => `t${i}`).reduce(parked, INITIAL_AGENDA_STATE);

describe("置き場へ足す", () => {
  it("Given 始まる前 / When 足す / Then 前後の空白を落として末尾に入る", () => {
    expect(texts(parked(parked(INITIAL_AGENDA_STATE, "  採用の話 "), "予算"))).toEqual(["採用の話", "予算"]);
  });
  it("Given 同じ字がある / When もう一度足す / Then 重ねて入り、id は別になる", () => {
    const s = parked(parked(INITIAL_AGENDA_STATE, "a"), "a");
    expect(texts(s)).toEqual(["a", "a"]);
    expect(new Set(s.parking.items.map((i) => i.id)).size).toBe(2);
  });
  it.each([
    ["空", "", "PARKING_BLANK"],
    ["空白だけ", "  　 ", "PARKING_BLANK"],
    ["改行", "a\nb", "PARKING_CONTROL"],
    ["タブ", "a\tb", "PARKING_CONTROL"],
    ["81 字", "x".repeat(MAX_PARKING_TEXT + 1), "PARKING_TOO_LONG"],
  ])("Given %s / When 足す / Then 理由つきで断る", (_n, text, code) => {
    expect(codeOf(INITIAL_AGENDA_STATE, text)).toBe(code);
  });
  it("Given 80 字 / When 足す / Then 入る", () => {
    expect(MAX_PARKING_TEXT).toBe(80);
    expect(codeOf(INITIAL_AGENDA_STATE, "x".repeat(80))).toBeNull();
  });
  it("Given 30 件 / When 足す / Then PARKING_FULL で断る（29 件なら入る）", () => {
    expect(MAX_PARKING_ITEMS).toBe(30);
    expect(fullState().parking.items).toHaveLength(30);
    expect(codeOf(fullState(), "もう 1 件")).toBe("PARKING_FULL");
  });
  it("Given 画面の事前の確かめ / When 件数と字を渡す / Then ドメインと同じ理由", () => {
    expect(checkParkingText(MAX_PARKING_ITEMS, "a")._unsafeUnwrapErr()).toBe("PARKING_FULL");
    expect(checkParkingText(0, " a ")._unsafeUnwrap()).toBe("a");
  });
});

describe("置き場から消す", () => {
  it("Given 2 件 / When 1 件を消す / Then その 1 件だけ消え、id は使い回さない", () => {
    const s = parked(parked(INITIAL_AGENDA_STATE, "a"), "b");
    const gone = s.parking.items[1]!.id;
    const removed = unpark(s, gone)._unsafeUnwrap();
    expect(texts(removed)).toEqual(["a"]);
    expect(parked(removed, "c").parking.items[1]!.id).not.toBe(gone);
  });
  it("Given 無い id / When 消す / Then 同じ参照", () => {
    const s = parked(INITIAL_AGENDA_STATE, "a");
    expect(unpark(s, "p-99")._unsafeUnwrap()).toBe(s);
  });
});

describe("置き場は会の操作をまたいで残る", () => {
  const ready = parked(replaceScenario(INITIAL_AGENDA_STATE, scenario)._unsafeUnwrap(), "a");
  const running = start(ready, 0)._unsafeUnwrap();
  const moved = next(running, { stepId: "s-1", now: 1000 })._unsafeUnwrap();

  it("Given 置いてある / When シナリオを入れ替える / Then 残る（番号も続きから）", () => {
    const replaced = replaceScenario(ready, scenario)._unsafeUnwrap();
    expect(texts(replaced)).toEqual(["a"]);
    expect(replaced.parking.nextId).toBe(ready.parking.nextId);
  });
  it("Given 進行中に置いた / When 次へ・取り消し・戻る・最初から / Then 残る", () => {
    const later = parked(moved, "b");
    expect(texts(undoAdvance(later, { toId: "s-2", seq: 1, now: 2000 })._unsafeUnwrap())).toEqual(["a", "b"]);
    expect(texts(goBack(later, { toId: "s-1", seq: 1, now: 2000 })._unsafeUnwrap())).toEqual(["a", "b"]);
    const again = reset(later)._unsafeUnwrap();
    expect(texts(again)).toEqual(["a", "b"]);
    expect(again.parking.nextId).toBe(later.parking.nextId);
  });
  it("Given 置いてある / When 写しを作る / Then 中身が載る", () => {
    expect(toView(running, 0).parking).toEqual(running.parking.items);
  });
});

describe("置き場の境界のスキーマ", () => {
  const ok = (x: unknown): boolean => v.safeParse(AgendaCommandSchema, x).success;
  it("Given コマンド / When 検める / Then 余計な項目と長すぎる生の字は拒む", () => {
    expect(ok({ command: "agenda.parking.add", text: "a" })).toBe(true);
    expect(ok({ command: "agenda.parking.add", text: "x".repeat(81) })).toBe(true);
    expect(ok({ command: "agenda.parking.add", text: "x".repeat(401) })).toBe(false);
    expect(ok({ command: "agenda.parking.add", text: "a", by: "x" })).toBe(false);
    expect(ok({ command: "agenda.parking.remove", id: "p-1" })).toBe(true);
    expect(ok({ command: "agenda.parking.remove", id: "" })).toBe(false);
  });
  it("Given 置き場の無い古いサーバーのフレーム / When 読む / Then 空として読む", () => {
    const { parking: _drop, ...old } = toView(INITIAL_AGENDA_STATE, 0);
    const r = v.parse(AgendaFrameSchema, { type: "agenda", state: old });
    expect(r.state.parking).toEqual([]);
  });
});
