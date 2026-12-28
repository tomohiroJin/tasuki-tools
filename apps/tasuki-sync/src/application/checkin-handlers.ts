/**
 * チェックイン（`?tool=checkin`）のメッセージ層（#406）。
 *
 * **札を操作できるのはここだけである。** コマンドはハブ・他のツールのスキーマに含めず、この接続の境界
 * （`CheckinCommandSchema`）にだけ置く。参加・復帰は `join-tool-room.ts` を通す（`roulette-handlers.ts` と同じ骨）。
 * ルームは作らない（`room.create` は拒む）。境界の検め・参加・ハブの言葉の拒否の流れは、道具に共通の骨組み
 * （`tool-message-handler.ts`）が持つ。
 *
 * - 参加者 ID は名簿から接続 ID で引く（wire から受けない）
 * - **見学者も操作できる**（判断 4）。拒むのは見学者の `checkin.card.play` だけ（ドメインが判定する）
 * - **ログを書かない。** 表示名・札は利用者の入力で、ログへ出さない
 */
import { findParticipantByConnId, type Room } from "@tasuki/room-core";
import {
  chooseMethod,
  checkinErrorMessageFor,
  CheckinCommandSchema,
  drawMethod,
  drawMethodInGroup,
  INITIAL_CHECKIN_STATE,
  playAgain,
  playCard,
  prune,
  reveal,
  setSpectator,
  setVisibility,
  type CheckinCommand,
  type CheckinDomainErrorCode,
  type CheckinErrorCode,
  type CheckinState,
} from "@tasuki/checkin-core";
import { ok, type Result } from "neverthrow";
import type { RandomSource } from "../ports/random-source.js";
import type { CheckinServerMsg } from "../ports/checkin-server-msg.js";
import type { RoomStateStore } from "../ports/room-state-store.js";
import type { JoinRoomDeps } from "./join-room.js";
import type { SaveRosterDeps } from "./save-roster.js";
import type { CheckinBroadcaster } from "./checkin-broadcast.js";
import { idsOf, makeCheckinRevealGrace } from "./checkin-reveal-grace.js";
import { findRoomByToolConnection } from "./room-lookup.js";
import { makeToolMessageHandler } from "./tool-message-handler.js";
import { TOOL_CHECKIN } from "./tool-id.js";
import type { TimerPort } from "../ports/timer-port.js";

export interface CheckinHandlerDeps<H = unknown> extends JoinRoomDeps, SaveRosterDeps {
  checkins: RoomStateStore<CheckinState>;
  broadcaster: CheckinBroadcaster;
  send: (connId: string, msg: CheckinServerMsg) => void;
  random: Pick<RandomSource, "randomInt">;
  /** 猶予のタイマー。既定は setTimeout。試験は偽物を渡して時間を手で進める */
  graceTimer?: TimerPort<H> | undefined;
  /** 猶予の長さ。既定は `checkin-reveal-grace.ts` の `CHECKIN_DISCONNECT_REVEAL_GRACE_MS`。実 WS の試験が設定で縮める */
  disconnectRevealGraceMs?: number | undefined;
}

export interface CheckinHandlers {
  /** チェックインの接続から届いた生テキストを捌く。**境界の検証はここで行う**（原則 IV）。 */
  handleMessage(connId: string, raw: string): Promise<void>;
  /** 名簿が変わった（参加・切断・退出・ハブへの移動）。状態が無ければ何もしない */
  rosterChanged(roomCode: string): void;
  /** ルームの破棄で、そのルームの猶予のタイマーと記録を解放する（`destroy-room.ts`） */
  clearRoom(roomCode: string): void;
  /** シャットダウンで全ルームの猶予のタイマーを解放する */
  clearAll(): void;
}

export function makeCheckinHandlers<H = unknown>(deps: CheckinHandlerDeps<H>): CheckinHandlers {
  const { checkins, broadcaster, send } = deps;

  /** コマンドの失敗。文言は checkin-core の文言表から引く。 */
  function fail(connId: string, code: CheckinErrorCode): void {
    send(connId, { type: "error", code, message: checkinErrorMessageFor(code) });
  }

  function failDomain(connId: string, code: CheckinDomainErrorCode): void {
    // 乱数源の契約違反は利用者の操作では起きない。内部の誤りとして返す。
    fail(connId, code === "CHECKIN_INVALID_RANDOM" ? "INTERNAL_ERROR" : code);
  }

  /** この接続が**チェックインとして**在席しているルーム（他のツールの接続は操作できない）。 */
  function roomOf(connId: string): Room | undefined {
    return findRoomByToolConnection(deps.store, connId, TOOL_CHECKIN);
  }


  // 開く遷移と猶予は `checkin-reveal-grace.ts` が持つ。コマンドの後と名簿の変化の後は、同じ `finish` を通す
  const { finish, clearRoom, clearAll } = makeCheckinRevealGrace<H>({
    store: deps.store,
    checkins,
    broadcaster,
    timer: deps.graceTimer,
    graceMs: deps.disconnectRevealGraceMs,
  });

  function handleCheckinCommand(connId: string, cmd: CheckinCommand): void {
    const room = roomOf(connId);
    const me = room === undefined ? undefined : findParticipantByConnId(room, connId);
    if (room === undefined || me === undefined) {
      fail(connId, "NOT_IN_ROOM");
      return;
    }
    const base = checkins.get(room.code) ?? INITIAL_CHECKIN_STATE;
    const state = prune(base, idsOf(room));

    let result: Result<CheckinState, { code: CheckinDomainErrorCode }>;
    switch (cmd.command) {
      case "checkin.method.choose":
        result = ok(chooseMethod(state, { seq: cmd.seq, method: cmd.method }));
        break;
      case "checkin.method.draw-side":
        result = drawMethod(state, { seq: cmd.seq, side: cmd.side }, deps.random.randomInt);
        break;
      case "checkin.method.draw-group":
        result = drawMethodInGroup(state, { seq: cmd.seq, group: cmd.group }, deps.random.randomInt);
        break;
      case "checkin.card.play":
        result = playCard(state, { participantId: me.id, seq: cmd.seq, card: cmd.card });
        break;
      case "checkin.visibility.set":
        result = setVisibility(state, { seq: cmd.seq, visibility: cmd.visibility });
        break;
      case "checkin.reveal":
        result = reveal(state, { seq: cmd.seq });
        break;
      case "checkin.again":
        result = playAgain(state, { seq: cmd.seq });
        break;
      case "checkin.spectator.set":
        result = ok(setSpectator(state, me.id, cmd.spectator));
        break;
    }
    if (result.isErr()) {
      failDomain(connId, result.error.code);
      return;
    }
    const next = finish(room, result.value, false);
    // 変わらなければ（保管している状態と同じ参照なら）全員へは配らず、送り主にだけ今の状態を返す。
    if (next === base) {
      broadcaster.sendCurrent(connId, room.code);
      return;
    }
    checkins.put(room.code, next);
    broadcaster.publish(room.code);
  }

  return {
    // 境界の検め・`room.join`・ほかのハブの言葉の拒否は、道具に共通の骨組みが持つ（`tool-message-handler.ts`）。
    handleMessage: makeToolMessageHandler(deps, {
      tool: TOOL_CHECKIN,
      commandSchema: CheckinCommandSchema,
      reply: send,
      sendCurrent: (connId, roomCode) => broadcaster.sendCurrent(connId, roomCode),
      fail,
      handleCommand: handleCheckinCommand,
    }),

    clearRoom,
    clearAll,

    rosterChanged(roomCode: string): void {
      const room = deps.store.get(roomCode);
      const state = checkins.get(roomCode);
      if (room === undefined || state === undefined) return;
      // 名簿から消えた人の記録を落とし（開いた回の札は残る）、全員が出していれば開く
      const next = finish(room, prune(state, idsOf(room)), true);
      if (next !== state) checkins.put(roomCode, next);
      // 席は名簿から導くので、状態が同じでも画面は変わる
      broadcaster.publish(roomCode);
    },
  };
}
