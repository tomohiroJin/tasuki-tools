/**
 * あみだくじの状態を配る（#735）。
 *
 * 配り方の決まりは `tool-broadcast.ts` の**受け手ごと**の骨組みが持つ。伏せた行き先は「開く前は送らない」ことで守る
 * （設計 §4.2・§6.2・`ports/amida-server-msg.ts`）。いまの投影（`toView`）は受け手で変わらないが、
 * 後で受け手ごとの差が入っても壊れないよう、受け手ごとの側に置く（dice・checkin と同じ）。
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
import { makeViewerBroadcaster, type ToolBroadcaster } from "./tool-broadcast.js";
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

export interface AmidaBroadcaster extends ToolBroadcaster {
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
    ...makeViewerBroadcaster({
      tool: TOOL_AMIDA,
      store: deps.store,
      states: deps.amidas,
      initial: () => INITIAL_AMIDA_STATE,
      prepare: (room) => ({ present: presentOf(room), now: deps.clock.now() }),
      frameFor: (state, viewerId, { present, now }) => frameFor(state, viewerId, present, now),
      send: deps.send,
    }),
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
