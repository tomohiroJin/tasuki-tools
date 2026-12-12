/**
 * あみだくじ（`?tool=amida`）のメッセージ層（#735）。
 *
 * **あみだを動かせるのはここだけである。** コマンドはハブ・他のツールのスキーマに含めず、この接続の境界
 * （`AmidaCommandSchema`）にだけ置く。参加・復帰は `join-tool-room.ts` を通す（`dice-handlers.ts` と同じ骨）。
 * ルームは作らない（`room.create` は拒む）。境界の検め・参加・ハブの言葉の拒否の流れは、道具に共通の骨組み
 * （`tool-message-handler.ts`）が持つ。
 *
 * - 参加者 ID・表示名は**名簿から接続 ID で引く**（wire から受けない）。始めた人・割り振る人の名前は始めた時点の表示名の写し
 * - 割り振る人に選べるのは「そのルームで、あみだの接続を 1 本以上持つ参加者」（`amida-broadcast.ts` の `presentOf`。配る一覧と同じもの）
 * - **乱数の権威はサーバー**。横線（始める時）・下の位置と行き先の対応（全部の縦線が埋まった時）・ランダムに当てはめるの乱数はここで `deps.random` から引く
 * - 開く・入れ替える時刻と、配るときの経過は**同じ単調時計**から取る（`amida-broadcast.ts` も同じ時計を受ける）。
 *   ここで読む時刻は**整数の ms に切り捨てる**（開いた時刻を整数で持つ。配る経過も投影が整数へ切り捨てる）
 * - 連打の歯止めは**始めるコマンドだけ**に掛けるルームと参加者ごとのトークンバケツ（設計 §4.8。容量
 *   {@link AMIDA_START_CAPACITY}・補充 {@link AMIDA_START_REFILL_INTERVAL_MS} に 1 回。鍵は `ルームコード:参加者 ID`）。
 *   選ぶ・外す・入れ替えるは 1 回で 1 本しか動かないので、状態の検めで足りる。dice の振るコマンドの枠と同じ形で、
 *   別のインスタンスを `assembly/amida.ts` が作って渡す。判定 → 始める → **成功したときだけ**消費
 *   （`AMIDA_ALREADY_PICKING` などで拒まれた始めるは枠を減らさない）
 * - **ログを書かない。** 表示名・行き先の名前は利用者の入力で、ログへ出さない
 */
import { findParticipantByConnId } from "@tasuki/room-core";
import type { RateLimiter } from "@tasuki/rate-limit";
import {
  amidaErrorMessageFor,
  AmidaCommandSchema,
  claim,
  fill,
  INITIAL_AMIDA_STATE,
  reset,
  start,
  swap,
  unclaim,
  type AmidaCommand,
  type AmidaDomainErrorCode,
  type AmidaErrorCode,
  type AmidaState,
  type DrawContext,
  type Person,
} from "@tasuki/amida-core";
import type { AmidaServerMsg } from "../ports/amida-server-msg.js";
import type { AmidaStore } from "../ports/amida-store.js";
import type { MonotonicClock } from "../ports/monotonic-clock.js";
import type { RandomSource } from "../ports/random-source.js";
import { presentOf, type AmidaBroadcaster } from "./amida-broadcast.js";
import type { JoinRoomDeps } from "./join-room.js";
import type { SaveRosterDeps } from "./save-roster.js";
import { findRoomByToolConnection } from "./room-lookup.js";
import { makeToolMessageHandler } from "./tool-message-handler.js";
import { TOOL_AMIDA } from "./tool-id.js";

/**
 * 始めるコマンドの枠（設計 §4.8）。ルームと参加者ごとのトークンバケツで、容量 5・補充は 10 秒に 1 回。
 * 始めるのは会の中で数回の操作なので、続けて 5 回（やり直しを挟む）までは止めず、それを超える連打を抑える。
 * 環境変数は増やさず定数にする（`dice-handlers.ts` の `DICE_ROLL_*` と同じ置き方）。
 */
export const AMIDA_START_CAPACITY = 5;
export const AMIDA_START_REFILL_INTERVAL_MS = 10_000;

/** 始めるコマンドの枠。参加の総当たり用・ダイスの振りの `RateLimiter` とは別のインスタンスを渡す（枠を食い合わない） */
export type AmidaStartLimiter = Pick<RateLimiter, "shouldReject" | "consume">;

export interface AmidaHandlerDeps extends JoinRoomDeps, SaveRosterDeps {
  startLimiter: AmidaStartLimiter;
  amidas: AmidaStore;
  broadcaster: AmidaBroadcaster;
  send: (connId: string, msg: AmidaServerMsg) => void;
  /** 単調時計。**`JoinRoomDeps.clock`（壁時計）とは別物**。配信側（`AmidaBroadcaster`）と同じものを渡す */
  monotonicClock: MonotonicClock;
  random: Pick<RandomSource, "randomInt">;
}

export interface AmidaHandlers {
  /** あみだの接続から届いた生テキストを捌く。**境界の検証はここで行う**（原則 IV）。 */
  handleMessage(connId: string, raw: string): Promise<void>;
}

export function makeAmidaHandlers(deps: AmidaHandlerDeps): AmidaHandlers {
  const { amidas, broadcaster, send, monotonicClock, random, startLimiter } = deps;

  /** コマンドの失敗。文言は amida-core の文言表から引く。 */
  function fail(connId: string, code: AmidaErrorCode): void {
    send(connId, { type: "error", code, message: amidaErrorMessageFor(code) });
  }

  function failDomain(connId: string, code: AmidaDomainErrorCode): void {
    // 乱数源の契約違反は利用者の操作では起きない。内部の誤りとして返す（乱数の故障の語は見せない。dice・checkin と同じ）。
    fail(connId, code === "AMIDA_INVALID_RANDOM" ? "INTERNAL_ERROR" : code);
  }

  /** コマンドを状態へ当てる。`me` は名簿から接続 ID で引いた送り主 */
  function apply(base: AmidaState, cmd: AmidaCommand, me: Person, present: readonly Person[], nowMs: number) {
    const draw: DrawContext = { random: { randomInt: (n) => random.randomInt(n) }, nowMs };
    switch (cmd.command) {
      case "amida.start":
        return start(base, { destinations: cmd.destinations, memberIds: cmd.memberIds, hidden: cmd.hidden }, { by: me, present, random: draw.random });
      case "amida.claim":
        return claim(base, cmd.line, me.id, draw);
      case "amida.unclaim":
        return unclaim(base, cmd.line, me.id);
      case "amida.fill":
        return fill(base, draw);
      case "amida.swap":
        return swap(base, cmd.a, cmd.b, nowMs);
      case "amida.reset":
        return reset(base);
    }
  }

  function handleAmidaCommand(connId: string, cmd: AmidaCommand): void {
    // この接続が**あみだとして**在席しているルームだけ（他のツールの接続は操作できない）。
    const room = findRoomByToolConnection(deps.store, connId, TOOL_AMIDA);
    const participant = room === undefined ? undefined : findParticipantByConnId(room, connId);
    if (room === undefined || participant === undefined) {
      fail(connId, "NOT_IN_ROOM");
      return;
    }
    const me: Person = { id: participant.id, name: participant.displayName };
    const base = amidas.get(room.code) ?? INITIAL_AMIDA_STATE;
    const nowMs = Math.floor(monotonicClock.now());

    // 始めるコマンドだけに枠を掛ける。鍵は IP でなくルーム + 参加者（同じ事務所の人たちが 1 つの枠を食い合わない）。
    // **判定 → 始める → 成功したときだけ消費**の順。
    const limitKey = `${room.code}:${me.id}`;
    if (cmd.command === "amida.start" && startLimiter.shouldReject(limitKey, nowMs)) {
      fail(connId, "RATE_LIMITED");
      return;
    }
    const result = apply(base, cmd, me, presentOf(room), nowMs);
    if (result.isErr()) {
      failDomain(connId, result.error.code);
      return;
    }
    if (cmd.command === "amida.start") startLimiter.consume(limitKey, nowMs);
    // 保管してから配る。**保管と配信は必ず対にする。**
    amidas.put(room.code, result.value);
    broadcaster.publish(room.code);
  }

  return {
    // 境界の検め・`room.join`・ほかのハブの言葉の拒否は、道具に共通の骨組みが持つ（`tool-message-handler.ts`）。
    handleMessage: makeToolMessageHandler(deps, {
      tool: TOOL_AMIDA,
      commandSchema: AmidaCommandSchema,
      reply: send,
      // 参加の後に、いまの状態を本人へ 1 通。状態が無ければここで既定の状態を置く。
      sendCurrent: (connId, roomCode) => broadcaster.sendCurrent(connId, roomCode),
      fail,
      handleCommand: handleAmidaCommand,
    }),
  };
}
