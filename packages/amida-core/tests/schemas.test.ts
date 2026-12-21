import * as v from "valibot";
import { describe, expect, it } from "vitest";
import {
  AMIDA_DOMAIN_ERROR_CODES,
  AMIDA_ERROR_CODES,
  AmidaAckFrameSchema,
  AmidaCommandSchema,
  AmidaErrorFrameSchema,
  AmidaFrameSchema,
  INITIAL_AMIDA_STATE,
  MAX_DESTINATION_LENGTH,
  MAX_GUESTS,
  MAX_GUEST_NAME_LENGTH,
  MAX_LINES,
  MAX_DRAFT_ROWS,
  MAX_MEMBER_ID_LENGTH,
  MAX_DRAFT_SEQ,
  MAX_EXCLUDED,
  MAX_ROW_COUNT,
  fill,
  toView,
} from "../src/index.js";
import { alice, bob, startWith, zero } from "./support.js";

const startCmd = { command: "amida.start", rev: 3, members: ["p-a"] };
const draftCmd = {
  command: "amida.draft",
  seq: 1,
  rows: [{ id: "a1", name: "朝会", count: 1 }],
  excluded: ["p-a"],
  guests: [],
  hidden: true,
};
const ok = (x: unknown): boolean => v.safeParse(AmidaCommandSchema, x).success;

describe("AmidaCommandSchema", () => {
  it("7 つのコマンドを受ける", () => {
    expect(ok(startCmd)).toBe(true);
    expect(ok(draftCmd)).toBe(true);
    expect(ok({ command: "amida.claim", line: 0 })).toBe(true);
    expect(ok({ command: "amida.unclaim", line: MAX_LINES - 1 })).toBe(true);
    expect(ok({ command: "amida.fill" })).toBe(true);
    expect(ok({ command: "amida.swap", a: 0, b: 1 })).toBe(true);
    expect(ok({ command: "amida.reset" })).toBe(true);
  });

  it("余計なキーは拒む", () => {
    expect(ok({ ...startCmd, extra: 1 })).toBe(false);
    expect(ok({ ...draftCmd, extra: 1 })).toBe(false);
    expect(ok({ ...draftCmd, rows: [{ id: "a1", name: "x", count: 1, extra: 1 }] })).toBe(false);
    expect(ok({ command: "amida.claim", line: 0, by: "p-a" })).toBe(false);
    expect(ok({ command: "amida.fill", random: 1 })).toBe(false);
    expect(ok({ command: "amida.reset", seq: 1 })).toBe(false);
  });

  it("知らないコマンド・他の道具のコマンドは拒む", () => {
    expect(ok({ command: "dice.roll" })).toBe(false);
    expect(ok({ command: "amida.reveal" })).toBe(false);
    expect(ok(null)).toBe(false);
  });

  it("縦線と行き先の番号は 0〜MAX_LINES-1 の整数", () => {
    for (const line of [-1, MAX_LINES, 0.5, "1", Number.NaN]) {
      expect(ok({ command: "amida.claim", line }), String(line)).toBe(false);
      expect(ok({ command: "amida.unclaim", line }), String(line)).toBe(false);
      expect(ok({ command: "amida.swap", a: line, b: 0 }), String(line)).toBe(false);
      expect(ok({ command: "amida.swap", a: 0, b: line }), String(line)).toBe(false);
    }
  });

  it("始めるは版（rev）だけを運ぶ。古い形（行き先・割り振る人・伏せる）は拒む", () => {
    expect(ok({ command: "amida.start", rev: 0, members: [] })).toBe(true);
    expect(ok({ command: "amida.start" })).toBe(false);
    for (const rev of [-1, 1.5, "1", Number.NaN, null]) expect(ok({ command: "amida.start", rev, members: [] }), String(rev)).toBe(false);
    expect(ok({ command: "amida.start", destinations: ["朝会", "レビュー"], memberIds: ["p-a"], hidden: true })).toBe(false);
    expect(ok({ ...startCmd, hidden: true })).toBe(false);
    expect(ok({ ...startCmd, memberIds: ["p-a"] })).toBe(false);
  });

  it("始めるは、画面に出ていた割り振る人（members）を必ず運ぶ。長さ・各 ID の長さを境界で落とす", () => {
    expect(ok({ command: "amida.start", rev: 0 })).toBe(false);
    expect(ok({ ...startCmd, members: Array.from({ length: MAX_EXCLUDED }, (_, i) => `p${i}`) })).toBe(true);
    expect(ok({ ...startCmd, members: Array.from({ length: MAX_EXCLUDED + 1 }, (_, i) => `p${i}`) })).toBe(false);
    expect(ok({ ...startCmd, members: [""] })).toBe(false);
    expect(ok({ ...startCmd, members: ["x".repeat(MAX_MEMBER_ID_LENGTH + 1)] })).toBe(false);
    expect(ok({ ...startCmd, members: [1] })).toBe(false);
  });

  it("用意の書き換えは通し番号（seq。0〜MAX_DRAFT_SEQ の整数）を必ず運ぶ", () => {
    const { seq: _omit, ...withoutSeq } = draftCmd;
    expect(ok(withoutSeq)).toBe(false);
    expect(ok({ ...draftCmd, seq: 0 })).toBe(true);
    expect(ok({ ...draftCmd, seq: MAX_DRAFT_SEQ })).toBe(true);
    for (const seq of [-1, 1.5, MAX_DRAFT_SEQ + 1, "1", null, Number.NaN]) expect(ok({ ...draftCmd, seq }), String(seq)).toBe(false);
  });

  it("書き換えへの返事（amida.ack）は、通し番号と結果（applied・unchanged・rejected）を持つ", () => {
    const parse = (x: unknown): boolean => v.safeParse(AmidaAckFrameSchema, x).success;
    for (const outcome of ["applied", "unchanged", "rejected"]) expect(parse({ type: "amida.ack", seq: 3, outcome })).toBe(true);
    expect(parse({ type: "amida.ack", seq: 3, outcome: "other" })).toBe(false);
    expect(parse({ type: "amida.ack", outcome: "applied" })).toBe(false);
  });

  it("用意の書き換え: 行は 0〜MAX_DRAFT_ROWS 件・名前は MAX_DESTINATION_LENGTH 字まで・回数は 1〜MAX_ROW_COUNT の整数", () => {
    const rowOf = (i: number) => ({ id: `r${i}`, name: "a", count: 1 });
    expect(ok({ ...draftCmd, rows: [] })).toBe(true);
    expect(ok({ ...draftCmd, rows: Array.from({ length: MAX_DRAFT_ROWS }, (_, i) => rowOf(i)) })).toBe(true);
    expect(ok({ ...draftCmd, rows: Array.from({ length: MAX_DRAFT_ROWS + 1 }, (_, i) => rowOf(i)) })).toBe(false);
    expect(ok({ ...draftCmd, rows: [{ id: "a", name: "", count: 1 }] })).toBe(true);
    expect(ok({ ...draftCmd, rows: [{ id: "a", name: "x".repeat(MAX_DESTINATION_LENGTH), count: 1 }] })).toBe(true);
    expect(ok({ ...draftCmd, rows: [{ id: "a", name: "x".repeat(MAX_DESTINATION_LENGTH + 1), count: 1 }] })).toBe(false);
    for (const count of [0, MAX_ROW_COUNT + 1, 1.5, "1", Number.NaN, -1]) {
      expect(ok({ ...draftCmd, rows: [{ id: "a", name: "x", count }] }), String(count)).toBe(false);
    }
    expect(ok({ ...draftCmd, rows: [{ id: "a", name: "x", count: MAX_ROW_COUNT }] })).toBe(true);
    expect(ok({ ...draftCmd, rows: [{ id: "a", name: 1, count: 1 }] })).toBe(false);
    expect(ok({ ...draftCmd, rows: [{ id: "a", count: 1 }] })).toBe(false);
  });

  it("用意の書き換え: 行の id は ^[A-Za-z0-9_-]{1,16}$ で、重なりを拒む", () => {
    const withId = (id: unknown) => ok({ ...draftCmd, rows: [{ id, name: "x", count: 1 }] });
    expect(withId("a")).toBe(true);
    expect(withId("A_z-9")).toBe(true);
    expect(withId("x".repeat(16))).toBe(true);
    expect(withId("x".repeat(17))).toBe(false);
    for (const bad of ["", "a b", "あ", "a.b", "a/b", 1, null]) expect(withId(bad), String(bad)).toBe(false);
    expect(ok({ ...draftCmd, rows: [{ id: "a", name: "x", count: 1 }, { id: "b", name: "y", count: 1 }] })).toBe(true);
    expect(ok({ ...draftCmd, rows: [{ id: "a", name: "x", count: 1 }, { id: "a", name: "y", count: 1 }] })).toBe(false);
  });

  it("用意の書き換え: 外した人は MAX_EXCLUDED 件まで（1 回の人数の上限ではない）・各 1〜MAX_MEMBER_ID_LENGTH 字・伏せるは真偽値", () => {
    expect(ok({ ...draftCmd, excluded: [] })).toBe(true);
    expect(ok({ ...draftCmd, excluded: Array.from({ length: MAX_EXCLUDED }, (_, i) => `p${i}`) })).toBe(true);
    expect(ok({ ...draftCmd, excluded: Array.from({ length: MAX_EXCLUDED + 1 }, (_, i) => `p${i}`) })).toBe(false);
    expect(ok({ ...draftCmd, excluded: [""] })).toBe(false);
    expect(ok({ ...draftCmd, excluded: ["x".repeat(MAX_MEMBER_ID_LENGTH)] })).toBe(true);
    expect(ok({ ...draftCmd, excluded: ["x".repeat(MAX_MEMBER_ID_LENGTH + 1)] })).toBe(false);
    expect(ok({ ...draftCmd, excluded: [1] })).toBe(false);
    expect(ok({ ...draftCmd, hidden: "true" })).toBe(false);
    expect(ok({ command: "amida.draft", rows: [], excluded: [] })).toBe(false);
  });

  it("巨大な配列は要素を調べる前に長さで落とす", () => {
    const huge = Array.from({ length: 100_000 }, () => 1);
    for (const key of ["rows", "excluded", "guests"]) {
      const r = v.safeParse(AmidaCommandSchema, { ...draftCmd, [key]: huge });
      expect(r.success).toBe(false);
      expect(r.issues).toHaveLength(1);
      expect(r.issues![0]!.type).toBe("max_length");
    }
  });
});

describe("AmidaFrameSchema", () => {
  const present = [alice, bob];
  const picking = startWith(["a", "b"], { memberIds: [alice.id, bob.id], present })._unsafeUnwrap();

  it("回が無い・選ぶ段・開いた後の写しを受ける", () => {
    const opened = fill(picking, { random: zero, nowMs: 0 })._unsafeUnwrap();
    for (const s of [INITIAL_AMIDA_STATE, picking, opened]) {
      const frame = { type: "amida", round: toView(s, alice.id, 10), present };
      expect(v.safeParse(AmidaFrameSchema, frame).success).toBe(true);
    }
  });

  it("用意の段のフレームは draft を持てる。持たなくてもよい（回があるとき）", () => {
    const draft = { rows: [{ id: "a", name: "朝会", count: 2 }], excluded: [alice.id], guests: [{ id: "g-a", name: "ゲスト" }], hidden: false, rev: 4, editedBy: alice };
    expect(v.safeParse(AmidaFrameSchema, { type: "amida", round: null, present, draft }).success).toBe(true);
    expect(v.safeParse(AmidaFrameSchema, { type: "amida", round: null, present, draft: { ...draft, editedBy: null } }).success).toBe(true);
    expect(v.safeParse(AmidaFrameSchema, { type: "amida", round: null, present }).success).toBe(true);
    for (const bad of [{ ...draft, rev: "4" }, { ...draft, rows: [{ id: "a" }] }, { ...draft, excluded: [1] }, { ...draft, hidden: 1 }, { ...draft, editedBy: {} }]) {
      expect(v.safeParse(AmidaFrameSchema, { type: "amida", round: null, present, draft: bad }).success).toBe(false);
    }
  });

  it("選ぶ段の写しは destinations を持ち、slots は伏せない回にだけある", () => {
    const open = startWith(["a", "b"], { memberIds: [alice.id, bob.id], present, hidden: false })._unsafeUnwrap();
    const frame = (round: unknown) => v.safeParse(AmidaFrameSchema, { type: "amida", round, present });
    const withSlots = frame(toView(open, alice.id, 0));
    expect(withSlots.success).toBe(true);
    expect(withSlots.success && withSlots.output.round?.slots).toEqual([...open.round!.slots!]);
    const hiddenView = { ...toView(picking, alice.id, 0)! };
    expect(frame(hiddenView).success).toBe(true);
    expect(frame({ ...hiddenView, destinations: undefined }).success).toBe(false);
    expect(frame({ ...hiddenView, slots: ["x"] }).success).toBe(false);
  });

  it("フレームは非 strict（サーバーが項目を足しても受ける）", () => {
    const frame = { type: "amida", round: { ...toView(picking, alice.id, 0), extra: 1 }, present, extra: 1 };
    expect(v.safeParse(AmidaFrameSchema, frame).success).toBe(true);
  });

  it("形の崩れたフレームは拒む", () => {
    expect(v.safeParse(AmidaFrameSchema, { type: "amida", round: null }).success).toBe(false);
    expect(v.safeParse(AmidaFrameSchema, { type: "dice", round: null, present }).success).toBe(false);
    expect(v.safeParse(AmidaFrameSchema, { type: "amida", round: { seq: 1 }, present }).success).toBe(false);
    expect(
      v.safeParse(AmidaFrameSchema, { type: "amida", round: { ...toView(picking, alice.id, 0), phase: "done" }, present }).success,
    ).toBe(false);
  });
});

describe("AmidaErrorFrameSchema", () => {
  it("ドメインのコードと接続層の共通のコードを受ける", () => {
    expect(AMIDA_ERROR_CODES).toEqual(expect.arrayContaining([...AMIDA_DOMAIN_ERROR_CODES, "INVALID_COMMAND", "RATE_LIMITED", "AMIDA_DRAFT_RATE_LIMITED"]));
    for (const code of AMIDA_ERROR_CODES) {
      expect(v.safeParse(AmidaErrorFrameSchema, { type: "error", code, message: "x" }).success).toBe(true);
    }
    expect(v.safeParse(AmidaErrorFrameSchema, { type: "error", code: "DICE_EMPTY", message: "x" }).success).toBe(false);
  });
});

describe("用意のゲスト（#786）", () => {
  const guest = (id: unknown, name: unknown) => ({ id, name });

  it("ゲストは必ず運ぶ（無ければ拒む）。0〜MAX_GUESTS 件、各 id は g- で始まる形・名前は 1〜MAX_GUEST_NAME_LENGTH 字", () => {
    const { guests: _omitted, ...withoutGuests } = draftCmd;
    expect(ok(withoutGuests)).toBe(false);
    expect(ok({ ...draftCmd, guests: [] })).toBe(true);
    expect(ok({ ...draftCmd, guests: Array.from({ length: MAX_GUESTS }, (_, i) => guest(`g-${i}`, `ゲスト${i}`)) })).toBe(true);
    expect(ok({ ...draftCmd, guests: Array.from({ length: MAX_GUESTS + 1 }, (_, i) => guest(`g-${i}`, `ゲスト${i}`)) })).toBe(false);
    expect(ok({ ...draftCmd, guests: [guest("g-a", "あ".repeat(MAX_GUEST_NAME_LENGTH))] })).toBe(true);
    expect(ok({ ...draftCmd, guests: [guest("g-a", "あ".repeat(MAX_GUEST_NAME_LENGTH + 1))] })).toBe(false);
    expect(ok({ ...draftCmd, guests: [guest("g-a", "")] })).toBe(false);
    expect(ok({ ...draftCmd, guests: [guest("g-a", 1)] })).toBe(false);
  });

  it("ゲストの id は ^g-[A-Za-z0-9_-]{1,16}$。参加者の ID の形（g- の無いもの）・重なりを拒む", () => {
    expect(ok({ ...draftCmd, guests: [guest("g-A_z-9", "x")] })).toBe(true);
    expect(ok({ ...draftCmd, guests: [guest(`g-${"x".repeat(16)}`, "x")] })).toBe(true);
    for (const bad of ["", "g-", "x-abc", "p_abc", "g-a b", "g-あ", `g-${"x".repeat(17)}`, 1, null]) {
      expect(ok({ ...draftCmd, guests: [guest(bad, "x")] }), String(bad)).toBe(false);
    }
    expect(ok({ ...draftCmd, guests: [guest("g-a", "x"), guest("g-a", "y")] })).toBe(false);
    expect(ok({ ...draftCmd, guests: [guest("g-a", "x"), guest("g-b", "x")] })).toBe(true);
  });

  it("ゲストに余計なキーがあれば拒む（strict）", () => {
    expect(ok({ ...draftCmd, guests: [{ id: "g-a", name: "x", present: true }] })).toBe(false);
  });

  it("配る用意（フレームの draft）はゲストを必ず運ぶ", () => {
    const present = [alice, bob];
    const draft = { rows: [], excluded: [], guests: [{ id: "g-a", name: "ゲスト" }], hidden: true, rev: 1, editedBy: null };
    expect(v.safeParse(AmidaFrameSchema, { type: "amida", round: null, present, draft }).success).toBe(true);
    const { guests: _omitted, ...without } = draft;
    expect(v.safeParse(AmidaFrameSchema, { type: "amida", round: null, present, draft: without }).success).toBe(false);
    expect(v.safeParse(AmidaFrameSchema, { type: "amida", round: null, present, draft: { ...draft, guests: [{ id: "g-a" }] } }).success).toBe(false);
  });
});
