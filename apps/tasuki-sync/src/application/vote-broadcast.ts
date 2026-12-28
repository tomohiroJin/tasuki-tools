/**
 * 投票の状態を配る（#573）。
 *
 * 配り方の決まりは `tool-broadcast.ts` の**受け手ごと**の骨組みが持つ。締め切る前の他人の票は
 * 「サーバーが送らない」ことで守る（設計 §4.3・`docs/adr/0041`・`ports/vote-server-msg.ts`）。
 */
import { isPresentIn, type Room } from "@tasuki/room-core";
import { INITIAL_VOTE_STATE, toView, type SeatInput } from "@tasuki/vote-core";
import type { VoteServerMsg } from "../ports/vote-server-msg.js";
import type { RoomStateStore } from "../ports/room-state-store.js";
import type { VoteState } from "@tasuki/vote-core";
import type { RoomStore } from "../ports/room-store.js";
import { makeViewerBroadcaster, type ToolBroadcaster } from "./tool-broadcast.js";
import { TOOL_VOTE } from "./tool-id.js";

export interface VoteBroadcasterDeps {
  store: Pick<RoomStore, "get">;
  votes: RoomStateStore<VoteState>;
  send: (connId: string, msg: VoteServerMsg) => void;
}

export type VoteBroadcaster = ToolBroadcaster;

/**
 * 席の入力。名簿の並びのまま、名前は**いまの表示名**。`present` は**この道具に**在席しているか
 * （ハブだけに居る人は数えない）。締め切り（`closePoll`）と投影（`toView`）の両方がこれを使う。
 */
export function seatsOf(room: Room): SeatInput[] {
  return room.participants.map((p) => ({ id: p.id, name: p.displayName, present: isPresentIn(p, TOOL_VOTE) }));
}

export function makeVoteBroadcaster(deps: VoteBroadcasterDeps): VoteBroadcaster {
  return makeViewerBroadcaster({
    tool: TOOL_VOTE,
    store: deps.store,
    states: deps.votes,
    initial: () => INITIAL_VOTE_STATE,
    prepare: seatsOf,
    frameFor: (state, viewerId, seats): VoteServerMsg => ({ type: "vote", state: toView(state, viewerId, seats) }),
    send: deps.send,
  });
}
