/**
 * 自動交代のスケジュールを、ルームの clock の状態に合わせる（FR-003）。#366 で `handlers.ts` の
 * `makeHandlers` から出した（中身は変えていない）。
 *
 * - `reconcileSchedule`: 稼働中で完成フェーズでなければ、次の交代を予約する。そうでなければ解除する
 * - `autoSwitch`: 予約の時刻が来たら、サーバーの側で交代し、予約し直す。ドライバー不在の猶予の後の
 *   繰り上げ（presence の不在タイマー・R2-1）も同じ処理を呼ぶ
 */
import { advanceDriver, secondsLeft, switchesAtTimeUp, type TimerState } from "@tasuki/timer-core";
import type { Broadcaster } from "../ports/broadcaster.js";
import type { RandomSource } from "../ports/random-source.js";
import type { WallClock } from "../ports/wall-clock.js";
import type { RoomState } from "./apply-room-level-event.js";
import { maybeBreakAfterSwitch } from "./break-after-switch.js";
import { randomOrderFor } from "./room-commands/shuffle-order.js";
import type { Scheduler } from "./schedule.js";
import { computeIneligibleIndices } from "./seat-eligibility.js";
import { rotationDisplayNames } from "./occupants.js";

export interface ScheduleSyncDeps {
  /** 無ければ予約しない（テストの組み立て） */
  scheduler: Scheduler | undefined;
  clock: WallClock;
  broadcaster: Pick<Broadcaster, "broadcastSignal">;
  loadState: (roomCode: string) => RoomState | undefined;
  commit: (state: RoomState) => void;
  /** ランダム交代（#660）の引く順を作る乱数 */
  random: Pick<RandomSource, "randomInt">;
}

export interface ScheduleSync {
  reconcileSchedule(room: TimerState): void;
  autoSwitch(roomCode: string): void;
}

export function createScheduleSync(deps: ScheduleSyncDeps): ScheduleSync {
  const { scheduler, clock, broadcaster, loadState, commit } = deps;

  /** ルームの clock 状態に応じて次回自動交代をスケジュール/解除する（FR-003） */
  function reconcileSchedule(room: TimerState): void {
    if (!scheduler) return;
    // 稼働中かつ完成フェーズに入っていない場合のみ次回交代を予約する。
    //
    // 休憩中は時計が止まる（`evolveBreakStarted`）ので、`running` を見るだけで
    // 休憩中の予約は外れる（#402）。
    // 「交代を待つ」（#742）は時間切れで交代しないので予約しない。運転者の不在の繰り上げ（`advanceForAbsence`）は
    // `autoSwitch` を直接呼ぶので、このルールでも働く。
    if (room.clock.running && room.phase !== "celebration" && switchesAtTimeUp(room.session.extension.policy)) {
      const left = secondsLeft(room.clock, clock.now());
      scheduler.schedule(room.code, left, autoSwitch);
    } else {
      scheduler.clear(room.code);
    }
  }

  /** タイマー発火時にサーバー側で交代を実行し再スケジュールする。
   *  driverEligible=false の参加者を飛ばし、全員 ineligible なら現状維持する（plan.md L194）。 */
  function autoSwitch(roomCode: string): void {
    const state = loadState(roomCode);
    if (!state || !state.timer.clock.running) return;
    const { membership, timer } = state;
    const now = clock.now();
    const agg = { session: timer.session, clock: timer.clock };
    // ランダム交代（#660）なら、手動の SWITCH と同じく引く順を作り直す順列を渡す。交代先は予告と同じ人になる
    // （予告も交代も timer-core の `nextDriverIndex` が決める）。
    const newAgg = advanceDriver(
      agg,
      computeIneligibleIndices(membership, timer),
      now,
      randomOrderFor(timer.session, deps.random.randomInt),
    );
    const switched: TimerState = { ...timer, session: newAgg.session, clock: newAgg.clock };
    // 交代のあとに休憩の条件を見る。入れば running が偽になり、reconcileSchedule が予約を解除する（#402）
    const updated = maybeBreakAfterSwitch(timer, { membership, timer: switched }, now).timer;
    commit({ membership, timer: updated });
    broadcaster.broadcastSignal(updated.code, {
      type: "signal",
      signal: "switch",
      nextDriverName: rotationDisplayNames(membership, updated)[updated.session.currentIndex] ?? "",
    });
    reconcileSchedule(updated);
  }

  return { reconcileSchedule, autoSwitch };
}
