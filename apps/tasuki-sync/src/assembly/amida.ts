/**
 * あみだくじ（`?tool=amida`）の組み立て（#735）。
 */
import { toView } from "@tasuki/amida-core";
import { createTokenBucketLimiter } from "@tasuki/rate-limit";
import { InMemoryRoomStateStore } from "../adapters/in-memory-room-state-store.js";
import type { AmidaState } from "@tasuki/amida-core";
import { makeAmidaBroadcaster } from "../application/amida-broadcast.js";
import {
  AMIDA_DRAFT_CAPACITY,
  AMIDA_DRAFT_REFILL_INTERVAL_MS,
  AMIDA_START_CAPACITY,
  AMIDA_START_REFILL_INTERVAL_MS,
  makeAmidaHandlers,
  type AmidaHandlers,
} from "../application/amida-handlers.js";
import type { AmidaServerMsg } from "../ports/amida-server-msg.js";
import type { AssemblyBase, TimerSide, ToolPartBase } from "./context.js";

export interface AmidaPart extends ToolPartBase {
  /** WS アダプタへ渡すメッセージ層。 */
  readonly layer: AmidaHandlers;
  readonly states: InMemoryRoomStateStore<AmidaState>;
}

/**
 * あみだくじのメッセージ層と配信（#735）。
 *
 * **参加の守りはダイスと同じく `join-room.ts` を通し、レート制限のゲートも {@link TimerSide.rateLimitGate}
 * を渡す。新しく作らない**。配信は受け手ごとの投影で、接続 1 本ずつへ送る。
 * 開いた時刻と経過時間は、**共有の単調時計 1 つ**（{@link AssemblyBase.monotonicClock}）で測る。
 *
 * フレームに載せる「あみだを開いている参加者」は名簿から決まるので、名簿が配られるたびに
 * （{@link ToolPartBase.onRosterBroadcast}。参加・切断・退出・改名）配り直す（checkin と同じ契機）。
 * 猶予・予約が無いので `close` は無い。
 */
export function assembleAmida(base: AssemblyBase, timer: TimerSide): AmidaPart {
  const { store, timers, clock, codeGen, tokens, monotonicClock, random, ws } = base;
  const amidas = new InMemoryRoomStateStore<AmidaState>();
  const send = (connId: string, msg: AmidaServerMsg): void => ws.get().to.amida.send(connId, msg);
  const broadcaster = makeAmidaBroadcaster({ store, amidas, clock: monotonicClock, project: toView, send });
  const layer = makeAmidaHandlers({
    store,
    timerBroadcaster: base.timerBroadcaster,
    timers,
    clock,
    codeGen,
    tokenStore: tokens,
    rateLimitGate: timer.rateLimitGate,
    hub: base.hubBroadcaster,
    amidas,
    broadcaster,
    send,
    monotonicClock,
    random,
    // 始めるコマンドの枠。**あみだ専用の 1 本**（`base.rateLimiter`・ゲート・ダイスの振りの枠とは使い回さない）。
    // 鍵は ルームコード:参加者 ID。エントリは満タンに戻ると limiter が捨てる（件数しきい値で掃除）ので、
    // ルームの破棄・退出で消す口は持たない。
    startLimiter: createTokenBucketLimiter({
      capacity: AMIDA_START_CAPACITY,
      refillPerSec: 1000 / AMIDA_START_REFILL_INTERVAL_MS,
    }),
    // 用意の書き換えの枠。**始めるの枠とは別の 1 本**（食い合わない）。鍵は同じく ルームコード:参加者 ID
    draftLimiter: createTokenBucketLimiter({
      capacity: AMIDA_DRAFT_CAPACITY,
      refillPerSec: 1000 / AMIDA_DRAFT_REFILL_INTERVAL_MS,
    }),
  });
  return {
    layer,
    states: amidas,
    destroy: { stop: () => {}, remove: (roomCode) => amidas.remove(roomCode) },
    onRosterBroadcast: (roomCode) => broadcaster.publishAfterRoster(roomCode),
  };
}
