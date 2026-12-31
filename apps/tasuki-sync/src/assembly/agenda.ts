/**
 * 進行タイマー（`?tool=agenda`）の組み立て（#429。#591 で `create-sync-server.ts` から分けた。中身は変えていない）。
 */
import { InMemoryRoomStateStore } from "../adapters/in-memory-room-state-store.js";
import type { AgendaState } from "@tasuki/agenda-core";
import { makeAgendaBroadcaster } from "../application/agenda-broadcast.js";
import { makeAgendaDeadlines } from"../application/agenda-deadlines.js";
import { makeAgendaHandlers, type AgendaHandlers } from "../application/agenda-handlers.js";
import type { TopicBroadcaster } from "../application/topic-broadcast.js";
import type { AssemblyBase, TimerSide, ToolPartBase } from "./context.js";

export interface AgendaPart extends ToolPartBase {
  /** WS アダプタへ渡すメッセージ層。 */
  readonly layer: AgendaHandlers;
  readonly states: InMemoryRoomStateStore<AgendaState>;
}

/**
 * 進行タイマーのメッセージ層と配信（#429）。
 *
 * **参加の守りはルーレットと同じく `join-room.ts` を通し、レート制限のゲートも {@link TimerSide.rateLimitGate}
 * を渡す。新しく作らない**。期限の予約（timer の `scheduler` とは別のインスタンス）は**単調時計**で測り、
 * ハンドラも同じ単調時計を共有する。
 */
export function assembleAgenda(
  base: AssemblyBase,
  timer: TimerSide,
  topicBroadcaster: Pick<TopicBroadcaster, "sendCurrent">,
): AgendaPart {
  const { store, timers, clock, codeGen, tokens, monotonicClock, ws } = base;
  const agendas = new InMemoryRoomStateStore<AgendaState>();
  const agendaDeadlines = makeAgendaDeadlines({
    clock: monotonicClock,
    timer: { set: (fn, ms) => setTimeout(fn, ms), clear: (h) => clearTimeout(h) },
  });
  const broadcaster = makeAgendaBroadcaster({
    store,
    agendas,
    clock: monotonicClock,
    send: (connIds, msg) => ws.get().to.agenda.broadcast(connIds, msg),
  });
  const layer = makeAgendaHandlers({
    store,
    timerBroadcaster: base.timerBroadcaster,
    timers,
    clock,
    codeGen,
    tokenStore: tokens,
    rateLimitGate: timer.rateLimitGate,
    hub: base.hubBroadcaster,
    agendas,
    broadcaster,
    send: (connId, msg) => ws.get().to.agenda.send(connId, msg),
    monotonicClock,
    deadlines: agendaDeadlines,
    topicBroadcaster,
  });
  return {
    layer,
    states: agendas,
    destroy: {
      stop: (roomCode) => agendaDeadlines.clear(roomCode),
      remove: (roomCode) => agendas.remove(roomCode),
    },
    close: () => agendaDeadlines.clearAll(),
  };
}
