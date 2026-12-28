/**
 * ルーレットの状態を配る（#94 spec §5.2）。
 *
 * 配り方の決まりは `tool-broadcast.ts` の**全員に同じもの**の骨組みが持つ。
 *
 * **`elapsedMs` は送る時点で計る**（spec R5）。`toView` に単調時計の現在値を渡す。
 */
import { INITIAL_ROULETTE_STATE, toView, type RouletteState } from "@tasuki/roulette-core";
import type { MonotonicClock } from "../ports/monotonic-clock.js";
import type { RoomStore } from "../ports/room-store.js";
import type { RouletteServerMsg } from "../ports/roulette-server-msg.js";
import type { RoomStateStore } from "../ports/room-state-store.js";
import { makeSharedBroadcaster, type ToolBroadcaster } from "./tool-broadcast.js";
import { TOOL_ROULETTE } from "./tool-id.js";

export interface RouletteBroadcasterDeps {
  store: Pick<RoomStore, "get">;
  roulettes: RoomStateStore<RouletteState>;
  clock: MonotonicClock;
  send: (connIds: string[], msg: RouletteServerMsg) => void;
}

export type RouletteBroadcaster = ToolBroadcaster;

export function makeRouletteBroadcaster(deps: RouletteBroadcasterDeps): RouletteBroadcaster {
  return makeSharedBroadcaster({
    tool: TOOL_ROULETTE,
    store: deps.store,
    states: deps.roulettes,
    initial: () => INITIAL_ROULETTE_STATE,
    frameOf: (state): RouletteServerMsg => ({ type: "roulette", state: toView(state, deps.clock.now()) }),
    send: deps.send,
  });
}
