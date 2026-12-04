/**
 * ダイス（`?tool=dice`）のメッセージ層（#725）。
 *
 * **ダイスを振れるのはここだけである。** コマンドはハブ・他のツールのスキーマに含めず、この接続の境界
 * （`DiceCommandSchema`）にだけ置く。参加・復帰は `join-tool-room.ts` を通す（`checkin-handlers.ts` と同じ骨）。
 * ルームは作らない（`room.create` は拒む）。境界の検め・参加・ハブの言葉の拒否の流れは、道具に共通の骨組み
 * （`tool-message-handler.ts`）が持つ。
 *
 * - 参加者 ID・表示名は名簿から接続 ID で引く（wire から受けない）。振りの名前は**振った時点の表示名の写し**
 * - **乱数の権威はサーバー**。出目はここで `deps.random` から引く
 * - 振る・公開する時刻と、配るときの経過時間は**同じ単調時計**から取る（`dice-broadcast.ts` も同じ時計を受ける）
 * - 連打の歯止めはドメインの `DICE_STILL_ROLLING`（自分の振りが転がっている間は振れない）。
 *   接続ごとのレート制限は、ルーレットを含め道具の接続には掛けていない（掛かるのは参加の総当たりだけ）ので足さない
 * - **ログを書かない。** 表示名は利用者の入力で、ログへ出さない
 */
import { findParticipantByConnId } from "@tasuki/room-core";
import {
  diceErrorMessageFor,
  DiceCommandSchema,
  INITIAL_DICE_STATE,
  reveal,
  roll,
  type DiceCommand,
  type DiceDomainErrorCode,
  type DiceErrorCode,
} from "@tasuki/dice-core";
import type { DiceServerMsg } from "../ports/dice-server-msg.js";
import type { DiceStore } from "../ports/dice-store.js";
import type { MonotonicClock } from "../ports/monotonic-clock.js";
import type { RandomSource } from "../ports/random-source.js";
import type { DiceBroadcaster } from "./dice-broadcast.js";
import type { JoinRoomDeps } from "./join-room.js";
import type { SaveRosterDeps } from "./save-roster.js";
import { findRoomByToolConnection } from "./room-lookup.js";
import { makeToolMessageHandler } from "./tool-message-handler.js";
import { TOOL_DICE } from "./tool-id.js";

export interface DiceHandlerDeps extends JoinRoomDeps, SaveRosterDeps {
  dices: DiceStore;
  broadcaster: DiceBroadcaster;
  send: (connId: string, msg: DiceServerMsg) => void;
  /** 単調時計。**`JoinRoomDeps.clock`（壁時計）とは別物**。配信側（`DiceBroadcaster`）と同じものを渡す */
  monotonicClock: MonotonicClock;
  random: Pick<RandomSource, "randomInt">;
}

export interface DiceHandlers {
  /** ダイスの接続から届いた生テキストを捌く。**境界の検証はここで行う**（原則 IV）。 */
  handleMessage(connId: string, raw: string): Promise<void>;
}

export function makeDiceHandlers(deps: DiceHandlerDeps): DiceHandlers {
  const { dices, broadcaster, send, monotonicClock, random } = deps;

  /** コマンドの失敗。文言は dice-core の文言表から引く。 */
  function fail(connId: string, code: DiceErrorCode): void {
    send(connId, { type: "error", code, message: diceErrorMessageFor(code) });
  }

  function failDomain(connId: string, code: DiceDomainErrorCode): void {
    // 乱数源の契約違反は利用者の操作では起きない。内部の誤りとして返す（乱数の故障の語は見せない）。
    fail(connId, code === "DICE_INVALID_RANDOM" ? "INTERNAL_ERROR" : code);
  }

  function handleDiceCommand(connId: string, cmd: DiceCommand): void {
    // この接続が**ダイスとして**在席しているルームだけ（他のツールの接続は操作できない）。
    const room = findRoomByToolConnection(deps.store, connId, TOOL_DICE);
    const me = room === undefined ? undefined : findParticipantByConnId(room, connId);
    if (room === undefined || me === undefined) {
      fail(connId, "NOT_IN_ROOM");
      return;
    }
    const stored = dices.get(room.code);
    const base = stored ?? INITIAL_DICE_STATE;
    const now = monotonicClock.now();

    const result =
      cmd.command === "dice.roll"
        ? roll(base, {
            by: { id: me.id, name: me.displayName },
            spec: { terms: cmd.terms, modifier: cmd.modifier },
            secret: cmd.secret,
            now,
            randomInt: random.randomInt,
          })
        : reveal(base, { rollId: cmd.rollId, by: me.id, now });
    if (result.isErr()) {
      failDomain(connId, result.error.code);
      return;
    }
    // 変わらなければ（保管している状態と同じ参照なら）全員へは配らず、送り主にだけ今の状態を返す。
    if (result.value === base) {
      broadcaster.sendCurrent(connId, room.code);
      return;
    }
    // 保管してから配る。**保管と配信は必ず対にする。**
    dices.put(room.code, result.value);
    broadcaster.publish(room.code);
  }

  return {
    // 境界の検め・`room.join`・ほかのハブの言葉の拒否は、道具に共通の骨組みが持つ（`tool-message-handler.ts`）。
    handleMessage: makeToolMessageHandler(deps, {
      tool: TOOL_DICE,
      commandSchema: DiceCommandSchema,
      reply: send,
      // 参加の後に、いまの状態を本人へ 1 通。状態が無ければここで既定の状態を置く。
      sendCurrent: (connId, roomCode) => broadcaster.sendCurrent(connId, roomCode),
      fail,
      handleCommand: handleDiceCommand,
    }),
  };
}
