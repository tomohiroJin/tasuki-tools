/**
 * ルームの「いまどこ」の一行メモ（#941）の規則と wire。
 */
import { describe, expect, it } from "vitest";
import * as v from "valibot";
import {
  MAX_ROOM_NOTE_LENGTH,
  RoomNoteFrameSchema,
  RoomNoteReceiptFrameSchema,
  RoomNoteSetCommandSchema,
  checkRoomNote,
} from "../src/index.js";

describe("Given メモの入力 / When 検める", () => {
  it("前後の空白を落とす", () => {
    expect(checkRoomNote("  テストを書いている  ")._unsafeUnwrap()).toBe("テストを書いている");
  });

  it("空白だけは空（消す）になる", () => {
    expect(checkRoomNote("   ")._unsafeUnwrap()).toBe("");
  });

  it("描画しても何も残らない字だけは空になる", () => {
    expect(checkRoomNote("\u200b\u200d")._unsafeUnwrap()).toBe("");
  });

  it("上限ちょうどは通り、1 字でも超えると too-long", () => {
    const max = "あ".repeat(MAX_ROOM_NOTE_LENGTH);
    expect(MAX_ROOM_NOTE_LENGTH).toBe(80);
    expect(checkRoomNote(` ${max} `)._unsafeUnwrap()).toBe(max);
    expect(checkRoomNote(`${max}あ`)._unsafeUnwrapErr()).toBe("too-long");
  });

  it.each(["a\nb", "a\rb", "a\tb", "a\u0000b", "a\u007fb", "a\u0085b", "a\u2028b", "a\u2029b"])(
    "改行と制御文字（%j）は control",
    (raw) => {
      expect(checkRoomNote(raw)._unsafeUnwrapErr()).toBe("control");
    },
  );
});

describe("Given wire / When 境界で検める", () => {
  const set = (value: unknown) => v.safeParse(RoomNoteSetCommandSchema, value).success;

  it("命令は strict で、余剰の項目を拒む", () => {
    expect(set({ command: "room.note.set", note: "" })).toBe(true);
    expect(set({ command: "room.note.set", note: "a", code: "x" })).toBe(false);
  });

  it("命令の長さは境界でも頭打ちにする（前後の空白のぶんの余りを持つ）", () => {
    expect(set({ command: "room.note.set", note: "a".repeat(200) })).toBe(true);
    expect(set({ command: "room.note.set", note: "a".repeat(201) })).toBe(false);
  });

  it("画面へのフレームは非 strict で受ける", () => {
    expect(v.safeParse(RoomNoteFrameSchema, { type: "room.note", note: "", later: 1 }).success).toBe(true);
    expect(v.safeParse(RoomNoteReceiptFrameSchema, { type: "room.note.receipt", result: "new-value" }).success).toBe(true);
  });
});
