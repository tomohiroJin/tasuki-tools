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
 * - 連打の歯止めは 2 段。転がっている間はドメインの `DICE_STILL_ROLLING`（自分の振りが転がっている間は振れない）、
 *   転がり終えた後の連打は**振るコマンドだけ**に掛ける参加者ごとのトークンバケツ（設計 §4.8。容量
 *   {@link DICE_ROLL_CAPACITY}・補充 {@link DICE_ROLL_REFILL_INTERVAL_MS} に 1 回。鍵は `ルームコード:参加者 ID`）。
 *   道具の接続に共通のコマンド単位の制限は無い（ルーレット等には掛かっていない。掛かるのは参加の総当たりだけ）ので、
 *   ダイス専用の枠を `assembly/dice.ts` が作って渡す。参加の総当たり用の `RateLimiter` とは別のインスタンス
 *   （意味が違い、枠を食い合う）。判定 → 振る → **成功したときだけ**消費（`DICE_STILL_ROLLING` で拒まれた振りは枠を減らさない）。
 *   `dice.reveal`・`dice.clear` には掛けない。バケツの上限・掃除は limiter 自身（満タンに戻ったエントリを件数しきい値で捨てる）に任せる
 * - `dice.clear`（ログのリセット・#909）は参加者の誰でも送れる（名簿に居ることだけを見る）。止まった振りを消し、
 *   消すものが無ければ全員へは配らない
 * - 振りの名前（保存したパターンの名前・#919）は表示名と同じ規則で整え、整えて何も見えなければ無しにする。
 *   上限（コードポイント）を超えたら `INVALID_COMMAND` で拒む（枠は減らさず、乱数も引かない）
 * - **ログを書かない。** 表示名と振りの名前は利用者の入力で、ログへ出さない
 */
import { findParticipantByConnId } from "@tasuki/room-core";
import type { RateLimiter } from "@tasuki/rate-limit";
import {
  clear,
  diceErrorMessageFor,
  DiceCommandSchema,
  INITIAL_DICE_STATE,
  MAX_ROLL_NAME,
  reveal,
  roll,
  type DiceCommand,
  type DiceDomainErrorCode,
  type DiceErrorCode,
} from "@tasuki/dice-core";
import type { DiceServerMsg } from "../ports/dice-server-msg.js";
import type { RoomStateStore } from "../ports/room-state-store.js";
import type { DiceState } from "@tasuki/dice-core";
import type { MonotonicClock } from "../ports/monotonic-clock.js";
import type { RandomSource } from "../ports/random-source.js";
import type { DiceBroadcaster } from "./dice-broadcast.js";
import type { JoinRoomDeps } from "./join-room.js";
import type { SaveRosterDeps } from "./save-roster.js";
import { findRoomByToolConnection } from "./room-lookup.js";
import { makeToolMessageHandler } from "./tool-message-handler.js";
import { TOOL_DICE } from "./tool-id.js";
import { applyNameRule } from "./display-name-rule.js";

/**
 * 振るコマンドの枠（設計 §4.8）。参加者ごとのトークンバケツで、容量 10・補充は 4 秒に 1 回。
 * 転がっている間の連打は `DICE_STILL_ROLLING` が止めるので、これは転がり終えた後の連打（最短 1.85 秒に 1 回）を抑える。
 * 環境変数は増やさず定数にする（`room-call.ts` の `CALL_INTERVAL_MS` と同じ置き方）。
 */
export const DICE_ROLL_CAPACITY = 10;
export const DICE_ROLL_REFILL_INTERVAL_MS = 4_000;

/** 振るコマンドの枠。参加の総当たり用の `RateLimiter` とは別のインスタンスを渡す（枠を食い合わない） */
export type DiceRollLimiter = Pick<RateLimiter, "shouldReject" | "consume">;

export interface DiceHandlerDeps extends JoinRoomDeps, SaveRosterDeps {
  rollLimiter: DiceRollLimiter;
  dices: RoomStateStore<DiceState>;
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

/** 振りの名前を整える。`undefined` は名前なし、`null` は受け付けない（長すぎる） */
function rollNameOf(raw: string | undefined): string | undefined | null {
  if (raw === undefined) return undefined;
  const applied = applyNameRule(raw, MAX_ROLL_NAME, (s) => [...s].length);
  if (applied.isOk()) return applied.value;
  return applied.error === "TooLong" ? null : undefined;
}

export function makeDiceHandlers(deps: DiceHandlerDeps): DiceHandlers {
  const { dices, broadcaster, send, monotonicClock, random, rollLimiter } = deps;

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

    // 振るコマンドだけに枠を掛ける（`dice.reveal`・`dice.clear` には掛けない）。鍵は IP でなくルーム + 参加者
    // （同じ事務所の人たちが 1 つの枠を食い合わない）。**判定 → 振る → 成功したときだけ消費**の順
    // （`DICE_STILL_ROLLING` などで拒まれた振りは枠を減らさない）。
    const limitKey = `${room.code}:${me.id}`;
    if (cmd.command === "dice.roll" && rollLimiter.shouldReject(limitKey, now)) {
      fail(connId, "RATE_LIMITED");
      return;
    }
    const name = cmd.command === "dice.roll" ? rollNameOf(cmd.name) : undefined;
    if (name === null) {
      fail(connId, "INVALID_COMMAND");
      return;
    }
    let next: DiceState;
    if (cmd.command === "dice.clear") {
      next = clear(base, now);
    } else {
      const result =
        cmd.command === "dice.roll"
          ? roll(base, {
              by: { id: me.id, name: me.displayName },
              spec: { terms: cmd.terms, modifier: cmd.modifier },
              secret: cmd.secret,
              power: cmd.power,
              name,
              now,
              randomInt: random.randomInt,
            })
          : reveal(base, { rollId: cmd.rollId, by: me.id, now });
      if (result.isErr()) {
        failDomain(connId, result.error.code);
        return;
      }
      next = result.value;
    }
    if (cmd.command === "dice.roll") rollLimiter.consume(limitKey, now);
    // 変わらなければ（保管している状態と同じ参照なら）全員へは配らず、送り主にだけ今の状態を返す。
    if (next === base) {
      broadcaster.sendCurrent(connId, room.code);
      return;
    }
    // 保管してから配る。**保管と配信は必ず対にする。**
    dices.put(room.code, next);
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
