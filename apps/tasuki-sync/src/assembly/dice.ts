/**
 * ダイス（`?tool=dice`）の組み立て（#725）。
 */
import { InMemoryRoomStateStore } from "../adapters/in-memory-room-state-store.js";
import type { DiceState } from "@tasuki/dice-core";
import { makeDiceBroadcaster } from "../application/dice-broadcast.js";
import {
  DICE_ROLL_CAPACITY,
  DICE_ROLL_REFILL_INTERVAL_MS,
  makeDiceHandlers,
  type DiceHandlers,
} from "../application/dice-handlers.js";
import { createTokenBucketLimiter } from "@tasuki/rate-limit";
import type { DiceServerMsg } from "../ports/dice-server-msg.js";
import type { AssemblyBase, TimerSide, ToolPartBase } from "./context.js";

export interface DicePart extends ToolPartBase {
  /** WS アダプタへ渡すメッセージ層。 */
  readonly layer: DiceHandlers;
  readonly states: InMemoryRoomStateStore<DiceState>;
}

/**
 * ダイスのメッセージ層と配信（#725）。
 *
 * **参加の守りはルーレットと同じく `join-room.ts` を通し、レート制限のゲートも {@link TimerSide.rateLimitGate}
 * を渡す。新しく作らない**。配信は受け手ごとに中身が違う投影で、接続 1 本ずつへ送る。
 * 振った時刻と経過時間は、**共有の単調時計 1 つ**（{@link AssemblyBase.monotonicClock}）で測る。
 *
 * 名簿が変わっても配り直さない（投影は名簿に依らず、名前は振りに写してある）ので、
 * {@link ToolPartBase.onRosterBroadcast} は持たない（ルーレット・お題と同じ）。猶予・予約が無いので `close` も無い。
 */
export function assembleDice(base: AssemblyBase, timer: TimerSide): DicePart {
  const { store, timers, clock, codeGen, tokens, monotonicClock, random, ws } = base;
  const dices = new InMemoryRoomStateStore<DiceState>();
  const send = (connId: string, msg: DiceServerMsg): void => ws.get().to.dice.send(connId, msg);
  const broadcaster = makeDiceBroadcaster({ store, dices, clock: monotonicClock, send });
  const layer = makeDiceHandlers({
    store,
    timerBroadcaster: base.timerBroadcaster,
    timers,
    clock,
    codeGen,
    tokenStore: tokens,
    rateLimitGate: timer.rateLimitGate,
    hub: base.hubBroadcaster,
    dices,
    broadcaster,
    send,
    monotonicClock,
    random,
    // 振るコマンドの枠。**ダイス専用の 1 本**（`base.rateLimiter`・ゲートは参加の総当たり用で、使い回さない）。
    // 鍵は ルームコード:参加者 ID。エントリは満タンに戻ると limiter が捨てる（件数しきい値で掃除）ので、
    // ルームの破棄・退出で消す口は持たない。
    rollLimiter: createTokenBucketLimiter({
      capacity: DICE_ROLL_CAPACITY,
      refillPerSec: 1000 / DICE_ROLL_REFILL_INTERVAL_MS,
    }),
  });
  return { layer, states: dices, destroy: { stop: () => {}, remove: (roomCode) => dices.remove(roomCode) } };
}
