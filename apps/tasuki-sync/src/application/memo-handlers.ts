/**
 * メモ（`?tool=memo`）のメッセージ層（#956・`docs/adr/0045`）。
 *
 * **メモへ書けるのはここだけである。** コマンドはハブ・他のツールのスキーマに含めず、この接続の境界
 * （`MemoCommandSchema`）にだけ置く。参加・復帰は `join-tool-room.ts` を通し、ルームは作らない。境界の検め・参加・
 * ハブの言葉の拒否の流れは、道具に共通の骨組み（`tool-message-handler.ts`）が持つ。
 *
 * - 書いた人は名簿から接続 ID で引く（wire から受けない）。**足した時点の表示名の写し**を持つ
 * - 時刻はサーバーの**壁時計**（`deps.clock`）。端末の時計は使わない
 * - **足すコマンドには、どの結果でも、送り主にだけ `memo.ack { seq, outcome }` を 1 つ返す**（足せた返事は、足した 1 件の
 *   `id` も持つ。断った理由も同じ形。
 *   画面は届いた中身から返事を推論しない・`docs/guides/architecture.md` の #784）。足せたときは、一覧を配ったあとに返す
 * - 連打の歯止めは、ルームと参加者ごとのトークンバケツ（設計 §2 の 12）。容量 {@link MEMO_ADD_CAPACITY}・補充
 *   {@link MEMO_ADD_REFILL_INTERVAL_MS} に 1 件。話しながら次々に足す使い方（2 秒に 1 件が続く）は、補充の半分の速さなので
 *   当たらない。止まっていた後の書きためは 10 件まで続けて送れる。掛かるのは足すコマンドだけで、判定 → 足す → **成功したときだけ消費**
 * - **ログを書かない。** キーワード・内容・表示名は利用者の入力で、ログへ出さない（`docs/adr/0012`）
 */
import { findParticipantByConnId } from "@tasuki/room-core";
import type { RateLimiter } from "@tasuki/rate-limit";
import {
  addMemo,
  INITIAL_MEMO_STATE,
  memoErrorMessageFor,
  MemoCommandSchema,
  type MemoCommand,
  type MemoErrorCode,
  type MemoRejectedOutcome,
  type MemoState,
} from "@tasuki/memo-core";
import type { MemoServerMsg } from "../ports/memo-server-msg.js";
import type { RoomStateStore } from "../ports/room-state-store.js";
import type { JoinRoomDeps } from "./join-room.js";
import type { SaveRosterDeps } from "./save-roster.js";
import type { MemoBroadcaster } from "./memo-broadcast.js";
import { findRoomByToolConnection } from "./room-lookup.js";
import { makeToolMessageHandler } from "./tool-message-handler.js";
import { TOOL_MEMO } from "./tool-id.js";

export const MEMO_ADD_CAPACITY = 10;
export const MEMO_ADD_REFILL_INTERVAL_MS = 1_000;

export interface MemoHandlerDeps extends JoinRoomDeps, SaveRosterDeps {
  memos: RoomStateStore<MemoState>;
  broadcaster: MemoBroadcaster;
  send: (connId: string, msg: MemoServerMsg) => void;
  /** 足すコマンドの枠。参加の総当たり用の `RateLimiter` とは別のインスタンスを渡す（枠を食い合わない） */
  addLimiter: Pick<RateLimiter, "shouldReject" | "consume">;
}

export interface MemoHandlers {
  /** メモの接続から届いた生テキストを捌く。**境界の検証はここで行う**（原則 IV）。 */
  handleMessage(connId: string, raw: string): Promise<void>;
}

export function makeMemoHandlers(deps: MemoHandlerDeps): MemoHandlers {
  const { memos, broadcaster, send, addLimiter, clock, monotonicClock } = deps;

  /** コマンドの外の失敗（境界・参加）。文言は memo-core の文言表から引く。 */
  function fail(connId: string, code: MemoErrorCode): void {
    send(connId, { type: "error", code, message: memoErrorMessageFor(code) });
  }

  function handleMemoCommand(connId: string, cmd: MemoCommand): void {
    const reject = (outcome: MemoRejectedOutcome): void => send(connId, { type: "memo.ack", seq: cmd.seq, outcome });

    // この接続が**メモとして**在席しているルームだけ（他のツールの接続は操作できない）。
    const room = findRoomByToolConnection(deps.store, connId, TOOL_MEMO);
    const me = room === undefined ? undefined : findParticipantByConnId(room, connId);
    if (room === undefined || me === undefined) {
      reject("NOT_IN_ROOM");
      return;
    }

    // 鍵は IP でなくルーム + 参加者（同じ事務所の人たちが 1 つの枠を食い合わない）
    const limitKey = `${room.code}:${me.id}`;
    const now = monotonicClock.now();
    if (addLimiter.shouldReject(limitKey, now)) {
      reject("RATE_LIMITED");
      return;
    }
    const result = addMemo(memos.get(room.code) ?? INITIAL_MEMO_STATE, {
      keyword: cmd.keyword,
      body: cmd.body,
      at: clock.now(),
      by: me.displayName,
    });
    if (result.isErr()) {
      reject(result.error.code);
      return;
    }
    addLimiter.consume(limitKey, now);
    // 保管してから配る。**保管と配信は必ず対にする。**
    memos.put(room.code, result.value);
    broadcaster.publish(room.code);
    // 足した 1 件は末尾にある（`addMemo` は末尾に足す）
    send(connId, { type: "memo.ack", seq: cmd.seq, outcome: "added", id: result.value.items.at(-1)!.id });
  }

  return {
    handleMessage: makeToolMessageHandler(deps, {
      tool: TOOL_MEMO,
      commandSchema: MemoCommandSchema,
      reply: send,
      // 参加の後に、いまの一覧を本人へ 1 通。状態が無ければここで空の状態を置く。
      sendCurrent: (connId, roomCode) => broadcaster.sendCurrent(connId, roomCode),
      fail,
      handleCommand: handleMemoCommand,
    }),
  };
}
