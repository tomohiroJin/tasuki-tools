/**
 * 道具（チェックイン・投票・ダイス・あみだ・進行タイマー・ルーレット・うちわけ）の状態を配る骨組み（#856）。
 * `tool-message-handler.ts`（#723）と同じ考えで、道具の数だけ写していた決まりをここ 1 つに置く。
 *
 * ## 骨組みは 2 つ。選び方は「受け手で中身が違う・違いうるか」
 *
 * - 違う・違いうる → {@link makeViewerBroadcaster}（**受け手ごと**。接続 1 本ずつへ、その接続の参加者に向けた投影を送る）
 * - 全員に同じもの → {@link makeSharedBroadcaster}
 *
 * **2 つを 1 つの関数の設定で切り替える形にしない。受け手ごとの側に、全員へ同じフレームを送る口を作らない。**
 * 締め切る前の他人の票・匿名の札・伏せた出目・開く前の行き先は「サーバーが送らない」ことで守っている。
 * 設定の 1 語を書き違えるだけで全員へ同じ投影が届く形を、作らないためである。
 *
 * ## どちらにも通じる決まり
 *
 * - `publish` の**宛先はその道具の接続だけ**（ほかの道具・ハブには読む画面が無い）。宛先は**呼び出し時点の名簿**から決まるので、
 *   **保管のあとに呼ぶ**（先に呼ぶと 1 つ前の名簿に送る）
 * - `sendCurrent` は渡された接続の**道具を確かめない**（呼び手が自分の道具の接続を渡す前提）。全員に同じものの側は、
 *   その接続が名簿に居るかも確かめない（受け手ごとの側は、投影を決めるために持ち主を引く）
 * - `publish` は、ルームか状態が無ければ何もしない（ルームが消えた・まだ誰も開いていない）
 * - `sendCurrent` は、**ルームが消えていたら状態を置かない**（置くと、破棄の後始末が済んだルームに状態だけが残る）。
 *   状態が無ければ初期状態を置いてから送る
 *
 * お題（`topic-broadcast.ts`）はここを通らない。宛先がルームの全接続で、`publish` の条件の見方も違う。
 */
import { connectionsIn, findParticipantByConnId, type Room, type ToolId } from "@tasuki/room-core";
import type { RoomStateStore } from "../ports/room-state-store.js";
import type { RoomStore } from "../ports/room-store.js";

export interface ToolBroadcaster {
  /** そのルームのその道具の接続すべてへ、いまの状態を 1 通ずつ送る */
  publish(roomCode: string): void;
  /** 参加・復帰した 1 本の接続へ、いまの状態を送る（無ければ初期状態を置いてから送る） */
  sendCurrent(connId: string, roomCode: string): void;
}

/** どちらの骨組みにも渡すもの。 */
interface ToolStateSource<S> {
  /** 宛先になる接続が宣言している道具（`tool-id.ts` の定数） */
  tool: ToolId;
  store: Pick<RoomStore, "get">;
  states: RoomStateStore<S>;
  /** 状態が無いときに置く値を作る。置くときにだけ呼ぶ */
  initial: () => S;
}

export interface ViewerBroadcasterSpec<S, TPrepared, TMsg> extends ToolStateSource<S> {
  /** 名簿から決まる値（席・在席）と時刻。**1 回の配信で 1 度だけ**呼び、受け手すべてに同じ値を使う */
  prepare: (room: Room) => TPrepared;
  /** `viewerId` の参加者に向けたフレーム。**他人に伏せる値はここで落とす** */
  frameFor: (state: S, viewerId: string, prepared: TPrepared) => TMsg;
  send: (connId: string, msg: TMsg) => void;
}

export interface SharedBroadcasterSpec<S, TMsg> extends ToolStateSource<S> {
  /** 全員に同じフレーム。経過などは呼んだ時点で測る */
  frameOf: (state: S) => TMsg;
  send: (connIds: string[], msg: TMsg) => void;
}

/** いまの状態を読む。**無ければ初期状態を置いてから返す**。 */
function stateOrInitial<S>({ states, initial }: ToolStateSource<S>, roomCode: string): S {
  const current = states.get(roomCode);
  if (current !== undefined) return current;
  const created = initial();
  states.put(roomCode, created);
  return created;
}

/** 受け手ごとに中身が違う（違いうる）道具の配信。 */
export function makeViewerBroadcaster<S, TPrepared, TMsg>(
  spec: ViewerBroadcasterSpec<S, TPrepared, TMsg>,
): ToolBroadcaster {
  return {
    publish(roomCode) {
      const room = spec.store.get(roomCode);
      const state = spec.states.get(roomCode);
      if (room === undefined || state === undefined) return; // ルームが消えた・まだ誰も開いていない
      const prepared = spec.prepare(room);
      for (const p of room.participants) {
        for (const [connId, tool] of p.connections) {
          if (tool !== spec.tool) continue;
          spec.send(connId, spec.frameFor(state, p.id, prepared));
        }
      }
    },
    sendCurrent(connId, roomCode) {
      const room = spec.store.get(roomCode);
      if (room === undefined) return;
      // 名簿に居ない接続へは送らない（誰に向けた投影かが決まらない）。状態も置かない
      const owner = findParticipantByConnId(room, connId);
      if (owner === undefined) return;
      const state = stateOrInitial(spec, roomCode);
      spec.send(connId, spec.frameFor(state, owner.id, spec.prepare(room)));
    },
  };
}

/** 全員に同じものを配る道具の配信。 */
export function makeSharedBroadcaster<S, TMsg>(spec: SharedBroadcasterSpec<S, TMsg>): ToolBroadcaster {
  return {
    publish(roomCode) {
      const room = spec.store.get(roomCode);
      const state = spec.states.get(roomCode);
      if (room === undefined || state === undefined) return; // ルームが消えた・まだ誰も開いていない
      spec.send(connectionsIn(room, spec.tool), spec.frameOf(state));
    },
    sendCurrent(connId, roomCode) {
      if (spec.store.get(roomCode) === undefined) return;
      spec.send([connId], spec.frameOf(stateOrInitial(spec, roomCode)));
    },
  };
}
