/**
 * ルームの「いまどこ」の一行メモの受け口（`room.note.set`・#941）の振る舞い。
 *
 * ハブと timer の接続から書き換え、返事は送った接続へ、いまのメモはルームの**ハブと timer の接続だけ**へ配る。
 * 配る口・保管・歯止めは偽物を差し、何がどこへ送られたかを見る。
 */
import { describe, expect, it } from "bun:test";
import { createTokenBucketLimiter } from "@tasuki/rate-limit";
import type { Participant } from "@tasuki/room-core";
import { InMemoryRoomStore } from "../src/adapters/in-memory-room-store.js";
import { InMemoryRoomNoteStore } from "../src/adapters/in-memory-room-note-store.js";
import {
  ROOM_NOTE_CAPACITY,
  ROOM_NOTE_REFILL_INTERVAL_MS,
  makeRoomNoteHandlers,
} from "../src/application/room-note-handlers.js";

const ROOM = "ROOM-A";

function person(id: string, displayName: string, conns: Record<string, string | null>): Participant {
  return { id, displayName, connections: new Map(Object.entries(conns)), joinedAt: 0 };
}

const set = (note: unknown, extra: Record<string, unknown> = {}): string =>
  JSON.stringify({ command: "room.note.set", note, id: 7, ...extra });

/** アリス（ハブ・timer・poker）・ボブ（ハブ・timer・お題）の部屋と、別の部屋。 */
function setup() {
  const store = new InMemoryRoomStore();
  store.put({
    code: ROOM,
    createdAt: 0,
    participants: [
      person("alice", "アリス", { "a-hub": null, "a-timer": "timer", "a-poker": "poker" }),
      person("bob", "ボブ", { "b-hub": null, "b-timer": "timer", "b-topic": "topic" }),
    ],
  });
  store.put({ code: "ROOM-B", createdAt: 0, participants: [person("x", "X", { "x-hub": null })] });
  const notes = new InMemoryRoomNoteStore();
  const sent: { connIds: string[]; frame: unknown }[] = [];
  let mono = 1_000;
  const handlers = makeRoomNoteHandlers({
    store,
    notes,
    monotonicClock: { now: () => mono },
    limiter: createTokenBucketLimiter({
      capacity: ROOM_NOTE_CAPACITY,
      refillPerSec: 1000 / ROOM_NOTE_REFILL_INTERVAL_MS,
    }),
    send: (connIds, frame) => sent.push({ connIds, frame }),
  });
  const receipts = (connId: string): string[] =>
    sent
      .filter((s) => s.connIds.length === 1 && s.connIds[0] === connId && (s.frame as { type: string }).type === "room.note.receipt")
      .map((s) => (s.frame as { result: string }).result);
  const notesTo = (connId: string): unknown[] =>
    sent.filter((s) => s.connIds.includes(connId) && (s.frame as { type: string }).type === "room.note").map((s) => s.frame);
  return { handlers, store, notes, sent, receipts, notesTo, advance: (ms: number) => (mono += ms) };
}

describe("room.note.set を受ける", () => {
  it("Given timer の接続 / When 書き換える / Then 保管して本人へ stored を返し、ハブと timer の接続だけへ配る", () => {
    const h = setup();

    expect(h.handlers.claim("b-timer", "timer", set("  テストを書いている  "))).toBe(true);

    expect(h.notes.get(ROOM)).toBe("テストを書いている");
    expect(h.receipts("b-timer")).toEqual(["stored"]);
    const recipients = h.sent.filter((s) => (s.frame as { type: string }).type === "room.note").flatMap((s) => s.connIds);
    expect(recipients.sort()).toEqual(["a-hub", "a-timer", "b-hub", "b-timer"]);
  });

  it("Given ハブの接続 / When 書き換える / Then 同じく保管して配る", () => {
    const h = setup();
    h.handlers.claim("a-hub", null, set("文言"));
    expect(h.notes.get(ROOM)).toBe("文言");
    expect(h.receipts("a-hub")).toEqual(["stored"]);
  });

  it("Given 書き換えた / When 配るフレームを見る / Then 本人の接続には mine が付き、ほかの人には付かない", () => {
    const h = setup();
    h.handlers.claim("a-hub", null, set("文言"));

    expect(h.notesTo("a-timer")).toEqual([{ type: "room.note", note: "文言", mine: true }]);
    expect(h.notesTo("b-timer")).toEqual([{ type: "room.note", note: "文言" }]);
  });

  it("Given 書き換えた / When フレームを全部見る / Then 書いた人の名前も接続 ID も載らない", () => {
    const h = setup();
    h.handlers.claim("a-hub", null, set("文言"));
    const text = JSON.stringify(h.sent.map((s) => s.frame));
    expect(text).not.toContain("alice");
    expect(text).not.toContain("アリス");
    expect(text).not.toContain("a-hub");
  });

  it("Given メモがある / When 空にする / Then 消えて、空の知らせが配られる", () => {
    const h = setup();
    h.handlers.claim("a-hub", null, set("文言"));
    h.handlers.claim("b-timer", "timer", set("  "));
    expect(h.notes.get(ROOM)).toBe("");
    expect(h.notesTo("a-hub").at(-1)).toEqual({ type: "room.note", note: "" });
  });

  it("Given 書き換える / When 返す順を見る / Then 本人への知らせが返事より先", () => {
    const h = setup();
    h.handlers.claim("a-hub", null, set("文言"));
    const toAuthor = h.sent.filter((s) => s.connIds.includes("a-hub")).map((s) => (s.frame as { type: string }).type);
    expect(toAuthor).toEqual(["room.note", "room.note.receipt"]);
  });

  it.each([
    ["受け付けた", "文言", "stored"],
    ["拒んだ", "a\nb", "control"],
    ["境界で落とした", "a".repeat(201), "too-long"],
  ])("Given %s命令 / When 返事を見る / Then 命令の番号をそのまま返す", (_label, note, result) => {
    const h = setup();
    h.handlers.claim("a-hub", null, set(note, { id: 42 }));
    expect(h.sent.map((s) => s.frame)).toContainEqual({ type: "room.note.receipt", result, id: 42 });
  });

  it("Given 番号が読めない命令 / When 返事を見る / Then invalid で、番号を付けない", () => {
    const h = setup();
    h.handlers.claim("a-hub", null, set("x", { id: "1" }));
    expect(h.sent.map((s) => s.frame)).toEqual([{ type: "room.note.receipt", result: "invalid" }]);
  });

  it("Given 中身が同じ / When 書き換える / Then stored だけを返して配らない", () => {
    const h = setup();
    h.handlers.claim("a-hub", null, set("文言"));
    const before = h.notesTo("b-hub").length;
    h.handlers.claim("b-timer", "timer", set("文言"));
    expect(h.receipts("b-timer")).toEqual(["stored"]);
    expect(h.notesTo("b-hub").length).toBe(before);
  });

  it.each([
    ["a\nb", "control"],
    ["あ".repeat(81), "too-long"],
    ["a".repeat(201), "too-long"],
  ])("Given 拒む中身 %# / When 書き換える / Then 理由を返して何も変えない", (note, reason) => {
    const h = setup();
    h.handlers.claim("a-hub", null, set(note));
    expect(h.receipts("a-hub")).toEqual([reason]);
    expect(h.notes.get(ROOM)).toBe("");
    expect(h.notesTo("b-hub")).toEqual([]);
  });

  it("Given 余剰の項目つき / When 書き換える / Then invalid", () => {
    const h = setup();
    h.handlers.claim("a-hub", null, set("x", { code: ROOM }));
    expect(h.receipts("a-hub")).toEqual(["invalid"]);
    expect(h.notes.get(ROOM)).toBe("");
  });

  it("Given 在席していない接続 / When 書き換える / Then not-in-room", () => {
    const h = setup();
    h.handlers.claim("nobody", "timer", set("x"));
    expect(h.receipts("nobody")).toEqual(["not-in-room"]);
    expect(h.notes.get(ROOM)).toBe("");
  });

  it("Given 接続の道具が宣言と違う / When 書き換える / Then not-in-room", () => {
    const h = setup();
    h.handlers.claim("a-hub", "timer", set("x"));
    expect(h.receipts("a-hub")).toEqual(["not-in-room"]);
  });

  it("Given 枠を使い切った / When 続けて書き換える / Then too-soon で変わらず、時間がたてば通る", () => {
    const h = setup();
    for (let i = 0; i < ROOM_NOTE_CAPACITY; i += 1) h.handlers.claim("a-hub", null, set(`v${i}`));
    h.handlers.claim("a-hub", null, set("超過"));
    expect(h.receipts("a-hub").at(-1)).toBe("too-soon");
    expect(h.notes.get(ROOM)).toBe(`v${ROOM_NOTE_CAPACITY - 1}`);
    h.advance(ROOM_NOTE_REFILL_INTERVAL_MS);
    h.handlers.claim("a-hub", null, set("あと"));
    expect(h.notes.get(ROOM)).toBe("あと");
  });

  it("Given 同じ中身の書き換え / When 連打する / Then 枠を使う", () => {
    const h = setup();
    for (let i = 0; i < ROOM_NOTE_CAPACITY; i += 1) h.handlers.claim("a-hub", null, set(""));
    h.handlers.claim("a-hub", null, set("x"));
    expect(h.receipts("a-hub").at(-1)).toBe("too-soon");
  });

  it.each([
    "これは room.note.set の話",
    JSON.stringify({ command: "room.call", tool: "room.note.set" }),
    '{"command":"room.note.set"',
  ])("Given room.note.set ではない本文 %# / When claim / Then 偽を返して何もしない", (text) => {
    const h = setup();
    expect(h.handlers.claim("a-hub", null, text)).toBe(false);
    expect(h.sent).toEqual([]);
  });
});

describe("いまのメモを本人へ送る・破棄する", () => {
  it("Given メモがある / When sendCurrent / Then その接続にだけ mine なしで届く", () => {
    const h = setup();
    h.handlers.claim("a-hub", null, set("文言"));
    h.sent.length = 0;
    h.handlers.sendCurrent("b-hub", ROOM);
    expect(h.sent).toEqual([{ connIds: ["b-hub"], frame: { type: "room.note", note: "文言" } }]);
  });

  it("Given メモが無い / When sendCurrent / Then 空を送る", () => {
    const h = setup();
    h.handlers.sendCurrent("a-hub", ROOM);
    expect(h.sent).toEqual([{ connIds: ["a-hub"], frame: { type: "room.note", note: "" } }]);
  });

  it("Given メモがある / When ルームを破棄する / Then 消える", () => {
    const h = setup();
    h.handlers.claim("a-hub", null, set("文言"));
    h.handlers.clearRoom(ROOM);
    expect(h.notes.get(ROOM)).toBe("");
  });
});
