/**
 * チェックインの状態を配る（#406）。
 *
 * 配り方の決まりは `tool-broadcast.ts` の**受け手ごと**の骨組みが持つ。匿名は
 * 「サーバーが送らない」ことで守る（設計 §6・`ports/checkin-server-msg.ts`）。
 */
import { isPresentIn, type Room } from "@tasuki/room-core";
import { INITIAL_CHECKIN_STATE, toView, type SeatInput } from "@tasuki/checkin-core";
import type { CheckinServerMsg } from "../ports/checkin-server-msg.js";
import type { RoomStateStore } from "../ports/room-state-store.js";
import type { CheckinState } from "@tasuki/checkin-core";
import type { RoomStore } from "../ports/room-store.js";
import { makeViewerBroadcaster, type ToolBroadcaster } from "./tool-broadcast.js";
import { TOOL_CHECKIN } from "./tool-id.js";

export interface CheckinBroadcasterDeps {
  store: Pick<RoomStore, "get">;
  checkins: RoomStateStore<CheckinState>;
  send: (connId: string, msg: CheckinServerMsg) => void;
}

export type CheckinBroadcaster = ToolBroadcaster;

/** 席の入力。名簿の並びのまま。`present` は**この道具に**在席しているか（ハブだけに居る人は数えない・判断 10） */
export function seatsOf(room: Room): SeatInput[] {
  return room.participants.map((p) => ({ id: p.id, name: p.displayName, present: isPresentIn(p, TOOL_CHECKIN) }));
}

export function makeCheckinBroadcaster(deps: CheckinBroadcasterDeps): CheckinBroadcaster {
  return makeViewerBroadcaster({
    tool: TOOL_CHECKIN,
    store: deps.store,
    states: deps.checkins,
    initial: () => INITIAL_CHECKIN_STATE,
    prepare: seatsOf,
    frameFor: (state, viewerId, seats): CheckinServerMsg => ({ type: "checkin", state: toView(state, viewerId, seats) }),
    send: deps.send,
  });
}
