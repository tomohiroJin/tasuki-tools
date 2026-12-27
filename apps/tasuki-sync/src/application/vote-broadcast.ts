/**
 * 投票の状態を配る（#573）。
 *
 * **受け手ごとに中身が違う投影を、接続 1 本ずつへ送る。** 締め切る前の他人の票は「サーバーが送らない」ことで守る
 * （設計 §4.3・`docs/adr/0041`）ので、全員へ同じフレームを送る口は作らない（`ports/vote-server-msg.ts`）。
 * 宛先は**投票の接続だけ**で、呼び出し時点の名簿から決まる。**保管のあとに呼ぶ**。
 */
import { isPresentIn, type Room } from "@tasuki/room-core";
import { INITIAL_VOTE_STATE, toView, type SeatInput } from "@tasuki/vote-core";
import type { VoteServerMsg } from "../ports/vote-server-msg.js";
import type { RoomStateStore } from "../ports/room-state-store.js";
import type { VoteState } from "@tasuki/vote-core";
import type { RoomStore } from "../ports/room-store.js";
import { TOOL_VOTE } from "./tool-id.js";

export interface VoteBroadcasterDeps {
  store: Pick<RoomStore, "get">;
  votes: RoomStateStore<VoteState>;
  send: (connId: string, msg: VoteServerMsg) => void;
}

export interface VoteBroadcaster {
  /** そのルームの投票の接続 1 本ずつへ、その接続の参加者に向けた投影を送る */
  publish(roomCode: string): void;
  /** 参加・復帰した 1 本の接続へ、いまの状態を送る（無ければ既定の状態を置いてから送る） */
  sendCurrent(connId: string, roomCode: string): void;
}

/**
 * 席の入力。名簿の並びのまま、名前は**いまの表示名**。`present` は**この道具に**在席しているか
 * （ハブだけに居る人は数えない）。締め切り（`closePoll`）と投影（`toView`）の両方がこれを使う。
 */
export function seatsOf(room: Room): SeatInput[] {
  return room.participants.map((p) => ({ id: p.id, name: p.displayName, present: isPresentIn(p, TOOL_VOTE) }));
}

export function makeVoteBroadcaster(deps: VoteBroadcasterDeps): VoteBroadcaster {
  return {
    publish(roomCode) {
      const room = deps.store.get(roomCode);
      const state = deps.votes.get(roomCode);
      if (room === undefined || state === undefined) return; // ルームが消えた・まだ誰も開いていない
      const seats = seatsOf(room);
      for (const p of room.participants) {
        for (const [connId, tool] of p.connections) {
          if (tool !== TOOL_VOTE) continue;
          deps.send(connId, { type: "vote", state: toView(state, p.id, seats) });
        }
      }
    },
    sendCurrent(connId, roomCode) {
      // ルームが消えていたら状態を置かない（破棄の後始末が済んだルームに状態だけが残る）。
      const room = deps.store.get(roomCode);
      if (room === undefined) return;
      const owner = room.participants.find((p) => p.connections.has(connId));
      if (owner === undefined) return;
      let state = deps.votes.get(roomCode);
      if (state === undefined) {
        state = INITIAL_VOTE_STATE;
        deps.votes.put(roomCode, state);
      }
      deps.send(connId, { type: "vote", state: toView(state, owner.id, seatsOf(room)) });
    },
  };
}
