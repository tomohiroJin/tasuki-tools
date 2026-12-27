/**
 * ダイスの状態を配る（#725）。
 *
 * **受け手ごとに中身が違う投影を、接続 1 本ずつへ送る。** 伏せた出目は「サーバーが送らない」ことで守る
 * （設計 §4.4・§6.2）ので、全員へ同じフレームを送る口は作らない（`ports/dice-server-msg.ts`）。
 * 宛先は**ダイスの接続だけ**で、呼び出し時点の名簿から決まる。**保管のあとに呼ぶ**。
 * **経過時間は送る時点で測る**（`toView` へ単調時計の現在値を渡す。単調時計の値そのものは載せない）。
 */
import type { Room } from "@tasuki/room-core";
import { INITIAL_DICE_STATE, toView } from "@tasuki/dice-core";
import type { DiceServerMsg } from "../ports/dice-server-msg.js";
import type { RoomStateStore } from "../ports/room-state-store.js";
import type { DiceState } from "@tasuki/dice-core";
import type { MonotonicClock } from "../ports/monotonic-clock.js";
import type { RoomStore } from "../ports/room-store.js";
import { TOOL_DICE } from "./tool-id.js";

export interface DiceBroadcasterDeps {
  store: Pick<RoomStore, "get">;
  dices: RoomStateStore<DiceState>;
  /** 単調時計。**振った時刻と同じ時計**（`dice-handlers.ts` の `monotonicClock`）を渡す */
  clock: MonotonicClock;
  send: (connId: string, msg: DiceServerMsg) => void;
}

export interface DiceBroadcaster {
  /** そのルームのダイスの接続 1 本ずつへ、その接続の参加者に向けた投影を送る */
  publish(roomCode: string): void;
  /** 参加・復帰した 1 本の接続へ、いまの状態を送る（無ければ既定の状態を置いてから送る） */
  sendCurrent(connId: string, roomCode: string): void;
}

/** 名簿の中で、その接続を持つ参加者 */
const ownerOf = (room: Room, connId: string) => room.participants.find((p) => p.connections.has(connId));

export function makeDiceBroadcaster(deps: DiceBroadcasterDeps): DiceBroadcaster {
  return {
    publish(roomCode) {
      const room = deps.store.get(roomCode);
      const state = deps.dices.get(roomCode);
      if (room === undefined || state === undefined) return; // ルームが消えた・まだ誰も開いていない
      const now = deps.clock.now();
      for (const p of room.participants) {
        for (const [connId, tool] of p.connections) {
          if (tool !== TOOL_DICE) continue;
          deps.send(connId, { type: "dice", state: toView(state, p.id, now) });
        }
      }
    },
    sendCurrent(connId, roomCode) {
      // ルームが消えていたら状態を置かない（破棄の後始末が済んだルームに状態だけが残る）。
      const room = deps.store.get(roomCode);
      if (room === undefined) return;
      const owner = ownerOf(room, connId);
      if (owner === undefined) return;
      let state = deps.dices.get(roomCode);
      if (state === undefined) {
        state = INITIAL_DICE_STATE;
        deps.dices.put(roomCode, state);
      }
      deps.send(connId, { type: "dice", state: toView(state, owner.id, deps.clock.now()) });
    },
  };
}
