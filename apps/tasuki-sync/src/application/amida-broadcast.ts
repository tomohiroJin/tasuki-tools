/**
 * あみだくじの状態を配る（#735）。
 *
 * **接続 1 本ずつへ、その接続の参加者に向けた投影を送る。** 伏せた行き先は「開く前は送らない」ことで守る
 * （設計 §4.2・§6.2）。いまの投影（`toView`）は受け手で変わらないが、全員へ同じフレームを送る口は作らない
 * （後で受け手ごとの差が入っても壊れない形。dice・checkin と同じ。`ports/amida-server-msg.ts`）。
 * 宛先は**あみだの接続だけ**で、呼び出し時点の名簿から決まる。**保管のあとに呼ぶ**。
 *
 * フレームには「あみだを開いている参加者」（{@link presentOf}）を載せる。名簿が変わると変わるので、
 * 組み立て（`assembly/amida.ts`）が名簿の配信のたびに {@link AmidaBroadcaster.publish} を呼ぶ。
 * **経過時間は送る時点で測る**（投影へ単調時計の現在値を渡す。単調時計の値そのものは載せない。
 * 経過を整数へ切り捨てるのは投影の側）。
 */
import type { Room } from "@tasuki/room-core";
import { INITIAL_AMIDA_STATE, pruneDraft, toDraftView, type AmidaState, type RoundView } from "@tasuki/amida-core";
import type { AmidaPresentPerson, AmidaServerMsg } from "../ports/amida-server-msg.js";
import type { RoomStateStore } from "../ports/room-state-store.js";
import type { MonotonicClock } from "../ports/monotonic-clock.js";
import type { RoomStore } from "../ports/room-store.js";
import { TOOL_AMIDA } from "./tool-id.js";

/** 受け手ごとの投影（本番は `@tasuki/amida-core` の `toView`） */
export type AmidaProjection = (state: AmidaState, viewerId: string, nowMs: number) => RoundView | null;

export interface AmidaBroadcasterDeps {
  store: Pick<RoomStore, "get">;
  amidas: RoomStateStore<AmidaState>;
  /** 単調時計。**開いた時刻と同じ時計**（`amida-handlers.ts` の `monotonicClock`）を渡す */
  clock: MonotonicClock;
  /** 受け手ごとの投影。組み立てが `toView` を渡す（試験は受け手を写す偽物で、受け手ごとに投影していることを見る） */
  project: AmidaProjection;
  send: (connId: string, msg: AmidaServerMsg) => void;
}

export interface AmidaBroadcaster {
  /** そのルームのあみだの接続 1 本ずつへ、その接続の参加者に向けた投影を送る */
  publish(roomCode: string): void;
  /** 参加・復帰した 1 本の接続へ、いまの状態を送る（無ければ既定の状態を置いてから送る） */
  sendCurrent(connId: string, roomCode: string): void;
  /**
   * 名簿が配られたとき（参加・切断・退出・改名）に呼ぶ。**名簿から去った人を、用意の「外した人」から落としてから**配る（#784・設計 §6.3）。
   * 落とすのは人の操作ではないので、用意の版・送り主は変えない
   */
  publishAfterRoster(roomCode: string): void;
}

/**
 * あみだを開いている参加者（**あみだの接続を 1 本以上持つ人**）。名簿の順で、名前は名簿の表示名。
 * 始める画面で割り振る人を選ぶ一覧で、`amida.start` の検め（`StartContext.present`）にも同じものを渡す。
 */
export function presentOf(room: Room): AmidaPresentPerson[] {
  return room.participants.flatMap((p) =>
    [...p.connections.values()].some((tool) => tool === TOOL_AMIDA) ? [{ id: p.id, name: p.displayName }] : [],
  );
}

/** 名簿の中で、その接続を持つ参加者 */
const ownerOf = (room: Room, connId: string) => room.participants.find((p) => p.connections.has(connId));

export function makeAmidaBroadcaster(deps: AmidaBroadcasterDeps): AmidaBroadcaster {
  const frameFor = (state: AmidaState, viewerId: string, present: AmidaPresentPerson[], nowMs: number): AmidaServerMsg => {
    // 用意は用意の段（回が無いとき）だけ載せる。回があれば `draft` のキーごと作らない
    const draft = toDraftView(state);
    return {
      type: "amida",
      round: deps.project(state, viewerId, nowMs),
      present,
      ...(draft === undefined ? {} : { draft }),
    };
  };

  const broadcaster: AmidaBroadcaster = {
    publish(roomCode) {
      const room = deps.store.get(roomCode);
      const state = deps.amidas.get(roomCode);
      if (room === undefined || state === undefined) return; // ルームが消えた・まだ誰も開いていない
      const present = presentOf(room);
      const now = deps.clock.now();
      for (const p of room.participants) {
        for (const [connId, tool] of p.connections) {
          if (tool !== TOOL_AMIDA) continue;
          deps.send(connId, frameFor(state, p.id, present, now));
        }
      }
    },
    sendCurrent(connId, roomCode) {
      // ルームが消えていたら状態を置かない（破棄の後始末が済んだルームに状態だけが残る）。
      const room = deps.store.get(roomCode);
      if (room === undefined) return;
      const owner = ownerOf(room, connId);
      if (owner === undefined) return;
      let state = deps.amidas.get(roomCode);
      if (state === undefined) {
        state = INITIAL_AMIDA_STATE;
        deps.amidas.put(roomCode, state);
      }
      deps.send(connId, frameFor(state, owner.id, presentOf(room), deps.clock.now()));
    },
    publishAfterRoster(roomCode) {
      const room = deps.store.get(roomCode);
      const state = deps.amidas.get(roomCode);
      if (room === undefined || state === undefined) return;
      const pruned = pruneDraft(
        state,
        room.participants.map((p) => p.id),
      );
      if (pruned !== state) deps.amidas.put(roomCode, pruned);
      broadcaster.publish(roomCode);
    },
  };
  return broadcaster;
}
