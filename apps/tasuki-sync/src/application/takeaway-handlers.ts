/**
 * 持ち帰り箱（#741・`docs/adr/0040`）の受け口と配信。
 *
 * - **入れる**（`takeaway.put`）は**道具の接続**のコマンドで、道具の core のスキーマには足さない（8 つの core を触らない）。
 *   接続層は本文を解析せず、アプリケーション層のここ（{@link TakeawayHandlers.claim}）を呼ぶだけ（`docs/adr/0004`）。
 * - **外す**（`takeaway.remove`）は**ハブの接続**（玄関）のコマンド。ハブのメッセージ層（`hub-handlers.ts`）が受けて
 *   {@link TakeawayHandlers.handleRemove} へ渡す。道具の接続からは `isHubCommand` の既定の拒否で届かない。
 * - 箱の中身は**ハブの接続すべて**へ配る。道具の画面は箱を見ない。入れた結果（`takeaway.receipt`）は**送った接続にだけ**返す。
 *
 * ## 道具の綴りは接続が決める
 *
 * コマンドに道具を書かせない。別の道具の枠を書き換える経路を作らないため（`room.passphrase.set`・`room.call` の
 * 「宛先は接続が決める」と同じ考え）。在席は {@link findRoomByToolConnection}（そのツールとして在席しているルーム）で引く。
 *
 * ## 入れた人を預からない
 *
 * 誰が入れた・外したかは、状態にもフレームにも載せない（`docs/adr/0038` 決定 2 と同じ・原則 XI）。歯止めの鍵に参加者 ID を使うが、
 * それは制限器の中の値で、箱にもフレームにも出ない。**このファイルはログを書かない**（`Logger` を受け取らない）。
 * 箱の中身は「個人に紐づく」値として扱う（`docs/adr/0011` の追記）。
 *
 * ## 歯止め
 *
 * 1 回の入れるで、ハブの全接続へ最大約 390KB 以下（制御文字だけの 64,000 字が JSON で 1 字 6 バイトに逃がされた最悪の形＝節 12・枠の綴り 24 字・道具の綴り 8 字。実測 385,112 バイト。`test/takeaway-handlers.test.ts` が守る）を配る（増幅）ので、ルームと参加者ごとのトークンバケツを掛ける。
 * 判定 → 処理 → 消費する。**入れる**は箱が変わったときだけ（invalid・too-large・full・not-in-room の拒みは小さな返事 1 通で、
 * 箱を配らないので枠を減らさない）。**外す**は箱が変わらない空振りでも消費する（返事は無いが、連打で判定と探す手間を稼がせない）。
 * 参加の総当たり用・ダイスの振りとは別のインスタンスを受け取る（意味が違い、枠を食い合う）。
 */
import * as v from "valibot";
import { errorMessageFor } from "@tasuki/timer-core";
import {
  TakeawayPutCommandSchema,
  TakeawaySlotSchema,
  findParticipantByConnId,
  putSection,
  removeSection,
  type HubCommand,
  type HubServerMsg,
  type Room,
  type TakeawayBox,
  type TakeawayFrame,
  type TakeawayReceiptFrame,
} from "@tasuki/room-core";
import type { RateLimiter } from "@tasuki/rate-limit";
import type { MonotonicClock } from "../ports/monotonic-clock.js";
import type { RoomStore } from "../ports/room-store.js";
import type { TakeawayStore } from "../ports/takeaway-store.js";
import type { WallClock } from "../ports/wall-clock.js";
import { CONNECTION_ERROR_TEXT } from "./connection-errors.js";
import { findRoomByToolConnection } from "./room-lookup.js";
import { TOOL_HUB, isKnownToolId } from "./tool-id.js";

/** 入れる・外すの枠の容量（瞬間に許す回数）。普通の使い方（数分に 1 回）には当たらない。 */
export const TAKEAWAY_PUT_CAPACITY = 10;
/** 枠が 1 回分戻る間隔（ms）。 */
export const TAKEAWAY_PUT_REFILL_INTERVAL_MS = 3_000;
/** 外すが連打に掛かったときのエラーコードと文言（ハブへ返す）。 */
export const TAKEAWAY_TOO_SOON_CODE = "TAKEAWAY_TOO_SOON";
export const TAKEAWAY_TOO_SOON_MESSAGE = "少し待ってから操作してください。";

/** 持ち帰りの処理が送るフレーム。実体は WS アダプタの `to.hub.broadcast`（宛先の接続 ID はハブに限らない）。 */
export type TakeawayOutFrame = TakeawayFrame | TakeawayReceiptFrame | HubServerMsg;

export interface TakeawayHandlerDeps {
  store: Pick<RoomStore, "list">;
  takeaways: TakeawayStore;
  /** 入れた時刻（`putAt`）を決める壁時計。 */
  clock: WallClock;
  /** 歯止めを測る単調時計（壁時計で測ると巻き戻しで枠が外れる）。 */
  monotonicClock: MonotonicClock;
  /** 入れる・外すの枠。**参加の総当たり用・ダイスの振りとは別のインスタンス**を渡す。 */
  limiter: Pick<RateLimiter, "shouldReject" | "consume">;
  send: (connIds: string[], frame: TakeawayOutFrame) => void;
  /** 本文の JSON 読み。省略時は `JSON.parse`（解析の回数を数える試験のために差し替えられる）。 */
  parseJson?: (text: string) => unknown;
}

export interface TakeawayHandlers {
  /**
   * 道具の接続から届いた本文が `takeaway.put` なら、ここで受けて真を返す（接続層は渡す先へ渡さない）。
   * そうでなければ偽を返し、何もしない（今までどおり道具の側が解析する）。
   *
   * 1. 本文に `"takeaway.put"` の字が無ければ、解析せずに偽
   * 2. 字があれば JSON として読み、`command` が `"takeaway.put"` のオブジェクトでなければ偽（**読めない JSON も偽**。既存の受け口が `INVALID_JSON` を返す）
   * 3. `takeaway.put` なら真。strict のスキーマで検め（`invalid`・長さなら `too-large`）→ そのツールとして在席しているルームを引き
   *    （`not-in-room`）→ 歯止め（`too-soon`）→ `putSection`（`full`）→ 保管・`stored` を本人へ・箱をハブへ
   *
   * @param tool 受け口が宣言する道具の綴り（接続の宣言と一致していなければ `not-in-room`）。
   */
  claim(connId: string, tool: string, text: string): boolean;
  /** ハブの接続からの `takeaway.remove`。節を外してハブの接続すべてへ箱を配る（無ければ何も返さない。空振りも枠を使う）。 */
  handleRemove(connId: string, cmd: Extract<HubCommand, { command: "takeaway.remove" }>): void;
  /** ハブの接続へ、いまの箱を 1 通送る（作成・参加の後。空なら空の並び）。 */
  sendCurrent(connId: string, roomCode: string): void;
  /** ルームの破棄で箱を捨てる（`destroy-room.ts`）。 */
  clearRoom(roomCode: string): void;
}

const PUT_COMMAND_NAME = "takeaway.put";

/** そのルームのハブの接続（ツールを宣言しない接続）。 */
function hubConnectionsOf(room: Room): string[] {
  return room.participants.flatMap((p) =>
    [...p.connections].filter(([, tool]) => tool === TOOL_HUB).map(([connId]) => connId),
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function makeTakeawayHandlers(deps: TakeawayHandlerDeps): TakeawayHandlers {
  const { store, takeaways, clock, monotonicClock, limiter, send } = deps;
  const parseJson = deps.parseJson ?? ((text: string): unknown => JSON.parse(text));

  /** 受け取りの返事。`slot` は形の正しい綴りのときだけ載せる（壊れた綴りを返さない）。 */
  function receipt(connId: string, result: string, slot?: string): void {
    send([connId], slot === undefined ? { type: "takeaway.receipt", result } : { type: "takeaway.receipt", slot, result });
  }

  function limitKey(room: Room, connId: string): string | undefined {
    const participant = findParticipantByConnId(room, connId);
    return participant === undefined ? undefined : `${room.code}:${participant.id}`;
  }

  function deliverBox(room: Room, box: TakeawayBox): void {
    send(hubConnectionsOf(room), { type: "takeaway", sections: box.map((s) => ({ ...s })) });
  }

  return {
    claim(connId, tool, text) {
      if (!text.includes(PUT_COMMAND_NAME)) return false;
      let raw: unknown;
      try {
        raw = parseJson(text);
      } catch {
        return false;
      }
      if (!isRecord(raw) || raw["command"] !== PUT_COMMAND_NAME) return false;

      const slotText = raw["slot"];
      const slot = typeof slotText === "string" && v.is(TakeawaySlotSchema, slotText) ? slotText : undefined;
      const parsed = v.safeParse(TakeawayPutCommandSchema, raw);
      if (!parsed.success) {
        receipt(connId, parsed.issues.some((issue) => issue.type === "max_length") ? "too-large" : "invalid", slot);
        return true;
      }
      const cmd = parsed.output;

      const room = findRoomByToolConnection(store, connId, tool);
      const key = room === undefined ? undefined : limitKey(room, connId);
      if (room === undefined || key === undefined) {
        receipt(connId, "not-in-room", cmd.slot);
        return true;
      }
      const now = monotonicClock.now();
      if (limiter.shouldReject(key, now)) {
        receipt(connId, "too-soon", cmd.slot);
        return true;
      }
      const next = putSection(takeaways.get(room.code), {
        tool,
        slot: cmd.slot,
        markdown: cmd.markdown,
        putAt: clock.now(),
      });
      if (next.isErr()) {
        receipt(connId, next.error, cmd.slot);
        return true;
      }
      takeaways.put(room.code, next.value);
      limiter.consume(key, now);
      receipt(connId, "stored", cmd.slot);
      deliverBox(room, next.value);
      return true;
    },

    handleRemove(connId, cmd) {
      const fail = (code: string, message: string): void => send([connId], { type: "error", code, message });
      const room = findRoomByToolConnection(store, connId, TOOL_HUB);
      const key = room === undefined ? undefined : limitKey(room, connId);
      if (room === undefined || key === undefined) {
        fail("NOT_IN_ROOM", errorMessageFor("NOT_IN_ROOM"));
        return;
      }
      // 道具の綴りの実在はここで見る（room-core は綴りを知らない）。
      if (!isKnownToolId(cmd.tool)) {
        fail("INVALID_COMMAND", CONNECTION_ERROR_TEXT.INVALID_COMMAND);
        return;
      }
      const now = monotonicClock.now();
      if (limiter.shouldReject(key, now)) {
        fail(TAKEAWAY_TOO_SOON_CODE, TAKEAWAY_TOO_SOON_MESSAGE);
        return;
      }
      const box = takeaways.get(room.code);
      const next = removeSection(box, cmd.tool, cmd.slot);
      if (next === box) {
        // 外す節が無い（すでに外れている）。箱は変わらず、玄関は外れた時点の配信で表示を直しているので、何も返さない。
        // 空振りも枠を 1 回ぶん使う（返さなくても、判定と探す手間を連打で稼がせない。#741 のレビュー）。
        limiter.consume(key, now);
        return;
      }
      takeaways.put(room.code, next);
      limiter.consume(key, now);
      deliverBox(room, next);
    },

    sendCurrent(connId, roomCode) {
      send([connId], { type: "takeaway", sections: takeaways.get(roomCode).map((s) => ({ ...s })) });
    },

    clearRoom(roomCode) {
      takeaways.remove(roomCode);
    },
  };
}
