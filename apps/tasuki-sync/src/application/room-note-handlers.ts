/**
 * ルームの「いまどこ」の一行メモ（#941）の受け口と配信。
 *
 * - **書き換える**（`room.note.set`）は**ハブと timer の接続**が送る。持ち帰り（`takeaway-handlers.ts`）と同じく、
 *   接続層は本文を解析せず、ここ（{@link RoomNoteHandlers.claim}）を呼ぶだけ（`docs/adr/0004`）。ハブと道具の言葉の
 *   スキーマには足さない（どの core も触らない）。ほかの道具の接続には前段を付けないので、そこから届いた命令は
 *   道具の言葉の検めが拒む
 * - 配る先も**ハブと timer の接続だけ**。知らせを知らない道具の画面へ届かない
 * - 返事（`room.note.receipt`）は送った接続にだけ返す。配るフレーム（`room.note`）は、書いた人の接続に `mine` を付ける
 *   （画面が自分の変更を読み上げないため）。誰が書いたかは保管もせず、フレームにも載せない
 * - 中身は「個人に紐づく」値なので、**このファイルはログを書かない**（`Logger` を受け取らない）
 *
 * ## 歯止め
 *
 * ルームと参加者ごとのトークンバケツ。判定 → 処理 → 消費で、**受け付けた命令**（中身が同じ空振りも含む）が 1 回分を使う。
 * 拒んだ命令（制御文字・長すぎ・在席していない）は配らないので枠を減らさない。
 */
import * as v from "valibot";
import {
  RoomNoteSaveIdSchema,
  RoomNoteSetCommandSchema,
  checkRoomNote,
  findParticipantByConnId,
  type Room,
  type RoomNoteFrame,
  type RoomNoteReceiptFrame,
} from "@tasuki/room-core";
import type { RateLimiter } from "@tasuki/rate-limit";
import type { MonotonicClock } from "../ports/monotonic-clock.js";
import type { RoomNoteStore } from "../ports/room-note-store.js";
import type { RoomStore } from "../ports/room-store.js";
import { findRoomByToolConnection } from "./room-lookup.js";
import { TOOL_HUB, TOOL_TIMER } from "./tool-id.js";

/** 書き換えの枠の容量（瞬間に許す回数）。 */
export const ROOM_NOTE_CAPACITY = 10;
/** 枠が 1 回分戻る間隔（ms）。 */
export const ROOM_NOTE_REFILL_INTERVAL_MS = 3_000;

export type RoomNoteOutFrame = RoomNoteFrame | RoomNoteReceiptFrame;

export interface RoomNoteHandlerDeps {
  store: Pick<RoomStore, "list">;
  notes: RoomNoteStore;
  /** 歯止めを測る単調時計。 */
  monotonicClock: MonotonicClock;
  /** 書き換え専用の枠（ほかの歯止めと食い合わせない）。 */
  limiter: Pick<RateLimiter, "shouldReject" | "consume">;
  send: (connIds: string[], frame: RoomNoteOutFrame) => void;
}

export interface RoomNoteHandlers {
  /**
   * 本文が `room.note.set` なら、ここで受けて真を返す（接続層は渡す先へ渡さない）。そうでなければ偽を返し何もしない。
   *
   * @param tool 受け口の道具の綴り（ハブは {@link TOOL_HUB}）。接続の宣言と一致していなければ `not-in-room`。
   */
  claim(connId: string, tool: string | null, text: string): boolean;
  /** いまのメモを 1 通送る（作成・参加の後。無ければ空文字）。 */
  sendCurrent(connId: string, roomCode: string): void;
  /** ルームの破棄でメモを捨てる（`destroy-room.ts`）。 */
  clearRoom(roomCode: string): void;
}

const COMMAND_NAME = "room.note.set";

/** 配る先。そのルームのハブの接続と timer の接続を、書いた人の分とほかに分ける。 */
function recipientsOf(room: Room, authorId: string): { mine: string[]; others: string[] } {
  const mine: string[] = [];
  const others: string[] = [];
  for (const participant of room.participants) {
    for (const [connId, tool] of participant.connections) {
      if (tool !== TOOL_HUB && tool !== TOOL_TIMER) continue;
      (participant.id === authorId ? mine : others).push(connId);
    }
  }
  return { mine, others };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function makeRoomNoteHandlers(deps: RoomNoteHandlerDeps): RoomNoteHandlers {
  const { store, notes, monotonicClock, limiter, send } = deps;


  return {
    claim(connId, tool, text) {
      if (!text.includes(COMMAND_NAME)) return false;
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch {
        return false;
      }
      if (!isRecord(raw) || raw["command"] !== COMMAND_NAME) return false;

      // 番号は覚えず、返事にそのまま返す（読めなければ付けない）
      const id = v.safeParse(RoomNoteSaveIdSchema, raw["id"]);
      const receipt = (to: string, result: string): void =>
        send([to], { type: "room.note.receipt", result, ...(id.success ? { id: id.output } : {}) });

      const parsed = v.safeParse(RoomNoteSetCommandSchema, raw);
      if (!parsed.success) {
        receipt(connId, parsed.issues.some((issue) => issue.type === "max_length") ? "too-long" : "invalid");
        return true;
      }
      const checked = checkRoomNote(parsed.output.note);
      if (checked.isErr()) {
        receipt(connId, checked.error);
        return true;
      }

      const room = findRoomByToolConnection(store, connId, tool);
      const author = room === undefined ? undefined : findParticipantByConnId(room, connId);
      if (room === undefined || author === undefined) {
        receipt(connId, "not-in-room");
        return true;
      }
      const key = `${room.code}:${author.id}`;
      const now = monotonicClock.now();
      if (limiter.shouldReject(key, now)) {
        receipt(connId, "too-soon");
        return true;
      }
      limiter.consume(key, now);
      const note = checked.value;
      const changed = notes.get(room.code) !== note;
      if (changed) notes.put(room.code, note);
      // 本人への知らせは返事より先に送る（画面は返事で欄を閉じ、そのとき本文の行が要る）
      const { mine, others } = recipientsOf(room, author.id);
      if (changed) send(mine, { type: "room.note", note, mine: true });
      receipt(connId, "stored");
      if (changed) send(others, { type: "room.note", note });
      return true;
    },

    sendCurrent(connId, roomCode) {
      send([connId], { type: "room.note", note: notes.get(roomCode) });
    },

    clearRoom(roomCode) {
      notes.remove(roomCode);
    },
  };
}
