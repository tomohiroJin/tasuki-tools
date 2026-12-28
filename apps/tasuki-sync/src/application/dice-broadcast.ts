/**
 * ダイスの状態を配る（#725）。
 *
 * 配り方の決まりは `tool-broadcast.ts` の**受け手ごと**の骨組みが持つ。伏せた出目は
 * 「サーバーが送らない」ことで守る（設計 §4.4・§6.2・`ports/dice-server-msg.ts`）。
 * **経過時間は送る時点で測る**（`toView` へ単調時計の現在値を渡す。単調時計の値そのものは載せない）。
 */
import { INITIAL_DICE_STATE, toView } from "@tasuki/dice-core";
import type { DiceServerMsg } from "../ports/dice-server-msg.js";
import type { RoomStateStore } from "../ports/room-state-store.js";
import type { DiceState } from "@tasuki/dice-core";
import type { MonotonicClock } from "../ports/monotonic-clock.js";
import type { RoomStore } from "../ports/room-store.js";
import { makeViewerBroadcaster, type ToolBroadcaster } from "./tool-broadcast.js";
import { TOOL_DICE } from "./tool-id.js";

export interface DiceBroadcasterDeps {
  store: Pick<RoomStore, "get">;
  dices: RoomStateStore<DiceState>;
  /** 単調時計。**振った時刻と同じ時計**（`dice-handlers.ts` の `monotonicClock`）を渡す */
  clock: MonotonicClock;
  send: (connId: string, msg: DiceServerMsg) => void;
}

export type DiceBroadcaster = ToolBroadcaster;

export function makeDiceBroadcaster(deps: DiceBroadcasterDeps): DiceBroadcaster {
  return makeViewerBroadcaster({
    tool: TOOL_DICE,
    store: deps.store,
    states: deps.dices,
    initial: () => INITIAL_DICE_STATE,
    prepare: () => deps.clock.now(),
    frameFor: (state, viewerId, now): DiceServerMsg => ({ type: "dice", state: toView(state, viewerId, now) }),
    send: deps.send,
  });
}
