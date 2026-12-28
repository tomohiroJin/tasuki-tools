/**
 * poker の入口から人をルームから外す処理（`removeFromRoom`・#419）。
 *
 * 状態の計算と後段は `room-removal.ts` が持つ。ここは名簿を引き、二段目の守りを通し、
 * 結果に合わせて破棄・保管・配信を選ぶ。依存は配線（`handlers.ts`）が渡す。
 */
import { err, ok, type Result } from "neverthrow";
import type { RoomStore } from "../ports/room-store.js";
import type { TimerStore } from "../ports/timer-store.js";
import type { WallClock } from "../ports/wall-clock.js";
import type { HubBroadcaster } from "../ports/hub-broadcaster.js";
import { saveRoster } from "./save-roster.js";
import { applyTimerRemoval, planRemoval, type TimerRemovalDeps } from "./room-removal.js";

export interface RemoveFromRoomDeps extends TimerRemovalDeps {
  store: RoomStore;
  timers: TimerStore;
  clock: WallClock;
  hub: HubBroadcaster;
  destroyRoom: (roomCode: string) => void;
}

export function createRemoveFromRoom(deps: RemoveFromRoomDeps) {
  const { store, timers, clock, broadcaster, commit, reconcileSchedule, destroyRoom } = deps;

  /**
   * poker の入口から人をルームから外す（#419・G-6）。timer の `participant.remove` と
   * 同じ計算（`planRemoval`）を通し、保管と配信だけを入口に合わせる。
   *
   * - **timer の状態が無いルームでは `timers.put` を呼ばない。** 呼ぶと `join-room.ts` の
   *   遅延生成（D8）が「もう在る」と読んで初期状態を作らなくなる。名簿だけ `saveRoster` で保管する。
   * - 外した人の票・見学は `discardPokerVote` が捨て、poker の配信もそちらが行う。
   * - timer の `broadcastSignal` は timer の接続にしか届かない。poker へ新しい frame は足さない（G-6a）。
   * - 呼び元（poker の dispatch）も接続中の人・自分を弾くが、ここでも二段目として名簿に居ること・自分でないこと・接続中でないことを確かめる。
   */
  function removeFromRoom(
    roomCode: string,
    actorId: string,
    targetId: string,
  ): Result<void, "participant-not-found" | "not-removable"> {
    const membership = store.get(roomCode);
    if (!membership) return err("participant-not-found");
    const timer = timers.get(roomCode);
    // 名簿の人だけが対象（輪の代理は poker からは外せない）。
    const target = membership.participants.find((p) => p.id === targetId);
    if (!target) return err("participant-not-found");
    const actor = membership.participants.find((p) => p.id === actorId);
    // 二段目の守り: poker の dispatch も同じ検査をするが、呼び元が増えても
    // 「接続している人」「自分自身」を外せないことはここで保つ（G-5）。
    if (!actor) return err("not-removable");
    if (targetId === actorId || target.connections.size > 0) return err("not-removable");

    const planned = planRemoval({ membership, timer }, targetId, clock.now());
    if (planned.isErr()) {
      return err(planned.error === "PARTICIPANT_NOT_FOUND" ? "participant-not-found" : "not-removable");
    }
    const outcome = planned.value;
    if (outcome.kind === "destroy") {
      destroyRoom(roomCode);
      return ok(undefined);
    }
    if (timer !== undefined && outcome.timer !== undefined) {
      applyTimerRemoval(
        { broadcaster, commit, reconcileSchedule, discardPokerVote: deps.discardPokerVote },
        { membership: outcome.membership, timer: outcome.timer },
        { id: actorId, displayName: actor.displayName },
        { id: targetId, displayName: target.displayName },
      );
    } else {
      saveRoster({ store, hub: deps.hub, timers, timerBroadcaster: broadcaster }, outcome.membership);
      deps.discardPokerVote(roomCode, targetId);
    }
    return ok(undefined);
  }

  return removeFromRoom;
}
