/**
 * 進行タイマーの状態を配る（#429）。
 *
 * 配り方の決まりは `tool-broadcast.ts` の**全員に同じもの**の骨組みが持つ。
 * **経過は送る時点で計る**（`toView` に単調時計の現在値を渡す。単調時計の値そのものは載せない）。
 */
import { INITIAL_AGENDA_STATE, toView, type AgendaState } from "@tasuki/agenda-core";
import type { AgendaServerMsg } from "../ports/agenda-server-msg.js";
import type { RoomStateStore } from "../ports/room-state-store.js";
import type { MonotonicClock } from "../ports/monotonic-clock.js";
import type { RoomStore } from "../ports/room-store.js";
import { makeSharedBroadcaster, type ToolBroadcaster } from "./tool-broadcast.js";
import { TOOL_AGENDA } from "./tool-id.js";

export interface AgendaBroadcasterDeps {
  store: Pick<RoomStore, "get">;
  agendas: RoomStateStore<AgendaState>;
  clock: MonotonicClock;
  send: (connIds: string[], msg: AgendaServerMsg) => void;
}

export type AgendaBroadcaster = ToolBroadcaster;

export function makeAgendaBroadcaster(deps: AgendaBroadcasterDeps): AgendaBroadcaster {
  /** 送る時点の経過で写しを作る。`AgendaView.steps` は readonly、wire の型は可変なので配列だけ複製する。 */
  const frameOf = (state: AgendaState): AgendaServerMsg => {
    const view = toView(state, deps.clock.now());
    return { type: "agenda", state: { ...view, steps: [...view.steps], parking: [...view.parking] } };
  };

  return makeSharedBroadcaster({
    tool: TOOL_AGENDA,
    store: deps.store,
    states: deps.agendas,
    initial: () => INITIAL_AGENDA_STATE,
    frameOf,
    send: deps.send,
  });
}
