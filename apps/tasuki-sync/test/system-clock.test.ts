/**
 * 同期サーバーの壁時計（`SystemWallClock`）が、システムの時計の後ろ向きの飛びで戻らないこと。
 *
 * 背景: timer は稼働時間・残り時間を「壁時計の 2 回の読みの差」で測る（`runningSince`・`anchorServerTime` と
 * `event.now` の差。`packages/timer-core/src/aggregate.ts` の `elapsedMs`）。壁時計が開始と完成の間で戻ると、
 * 差が負になり、完成記録の `elapsedSeconds` が負になる。記録は `RoomSchema` の `minValue(0)` に合わないので、
 * 画面は snapshot ごと捨て、まとめ（`.summary`）が出なくなる（E2E `buttons-timer.spec.ts` の一度きりの赤）。
 * 開発機（WSL2）では `Date.now()` が 30 秒ごとに約 2.1 秒戻ることを実測した（`performance.now()` は戻らない）。
 */
import { describe, expect, it } from "bun:test";
import * as v from "valibot";
import { RoomSchema } from "@tasuki/timer-core/schemas";
import { SystemWallClock, type SystemClockSources } from "../src/adapters/system-clock.js";
import { aRoom } from "./support/room-builder.js";

/** 手で進める時刻源。壁時計と単調時計を別々に動かせる */
function manualSources(wall: number, mono: number): SystemClockSources & { wall: number; mono: number } {
  return {
    wall,
    mono,
    wallNow() {
      return this.wall;
    },
    monoNow() {
      return this.mono;
    },
  };
}

describe("SystemWallClock: 壁時計の飛び", () => {
  it("Given 壁時計が 2.1 秒戻る / When 読む / Then 前の値より戻らず、単調時計の半分の速さで進む", () => {
    const src = manualSources(1_700_000_000_000, 5_000.25);
    const clock = new SystemWallClock(src);
    const first = clock.now();
    expect(first).toBe(1_700_000_000_000);

    // 単調時計は 300.5ms 進み、壁時計は 2100ms 戻る（開発機で実測した飛び）。300.5 × 0.5 = 150.25
    src.mono += 300.5;
    src.wall += 300 - 2100;
    const second = clock.now();
    expect(second).toBe(first + 150);

    // 戻った壁時計のまま、さらに 1000ms 進む。返す値は 500ms 進む（150.25 + 500）
    src.mono += 1000;
    src.wall += 1000;
    expect(clock.now()).toBe(first + 650);
  });

  it("Given 壁時計が前へ飛ぶ / When 読む / Then 壁時計に合わせる（戻りだけを抑え、前への補正は受け入れる）", () => {
    const src = manualSources(1_700_000_000_000, 0);
    const clock = new SystemWallClock(src);
    clock.now();
    src.mono += 100;
    src.wall += 100 - 2100;
    clock.now();
    // 開発機の実測では、戻った約 0.2 秒後に約 5.4 秒前へ飛ぶ
    src.mono += 200;
    src.wall += 200 + 5400;
    expect(clock.now()).toBe(1_700_000_000_000 + 300 - 2100 + 5400);
  });

  it("Given 単調時計が小数の ms を返す / When 何度読んでも / Then 値は整数で、細かく読んでも遅れない", () => {
    // 記録の ID（`時刻36進-連番`）は時刻を整数として 36 進にする。小数が混ざると ID に「.」が入る
    const src = manualSources(1_700_000_000_000, 0.75);
    const clock = new SystemWallClock(src);
    clock.now();
    src.wall -= 5000;
    for (let i = 0; i < 16; i += 1) {
      src.mono += 0.25;
      expect(Number.isInteger(clock.now())).toBe(true);
    }
    // 0.25ms × 16 = 4ms（2 進で割り切れる刻み）を半分の速さで進めて 2ms。読むたびに端数を捨てて遅れる実装なら 0 になる
    expect(clock.now()).toBe(1_700_000_000_000 + 2);
  });

  it("Given 壁時計が戻っている間に 0.0001ms 刻みで 100 万回読む / When 最後に読む / Then 単調時計の進み 100ms の半分の 50ms 進む（epoch の ms の丸めで足した分が消えて止まらない）", () => {
    // epoch の ms（約 1.7e12）の隣の値との差は約 0.00024ms。前の値に小さな差を足し続ける計算だと、足した分が丸めで消える
    const src = manualSources(1_700_000_000_000, 0);
    const clock = new SystemWallClock(src);
    const first = clock.now();
    src.wall -= 2100;
    for (let i = 0; i < 1_000_000; i += 1) {
      src.mono = (i + 1) * 0.0001;
      clock.now();
    }
    src.mono = 100;
    expect(clock.now()).toBe(first + 50);
  });

  it("Given 壁時計が一度だけ 60 秒戻り、前へは飛ばない / When 1 秒ごとに読む / Then 減らず進み続け、約 2 倍（120 秒）のうちに壁時計へ追いつき、その後は壁時計のまま", () => {
    // NTP・chrony のステップ、`date -s`、VM のスナップショットの復元（code-review の指摘）
    const W = 1_700_000_000_000;
    const D = 60_000;
    const src = manualSources(W, 0);
    const clock = new SystemWallClock(src);
    let prev = clock.now();
    src.wall -= D;
    let caughtUpAt: number | undefined;
    for (let t = 1; t <= 130; t += 1) {
      src.mono += 1000;
      src.wall += 1000;
      const value = clock.now();
      expect(value).toBeGreaterThan(prev);
      prev = value;
      if (value === src.wall && caughtUpAt === undefined) caughtUpAt = t;
      if (caughtUpAt !== undefined) expect(value).toBe(src.wall);
    }
    expect(caughtUpAt).toBeDefined();
    expect(caughtUpAt!).toBeLessThanOrEqual(2 * (D / 1000) + 1);
    // 追いつく前に壁時計へ合わせてはいない（戻った値を返していない）
    expect(caughtUpAt!).toBeGreaterThanOrEqual(2 * (D / 1000) - 1);
  });
});

describe("timer の完成記録: 壁時計が開始と完成の間で戻る（真因の経路）", () => {
  it("Given 開始の後に壁時計が 2.1 秒戻る / When 1.4 秒後に完成にする / Then 記録の elapsedSeconds は 1 で、配信する room は RoomSchema を通る", async () => {
    const src = manualSources(1_700_000_000_000, 10_000);
    const built = await aRoom().withParticipants("Bob").started().withDeps({ clock: new SystemWallClock(src) }).build();

    // 開始（START）から実時間で 1.4 秒。その間に壁時計が 2.1 秒戻った
    src.mono += 1400;
    src.wall += 1400 - 2100;
    const completed = await built.handlers.handleCommand("host-conn", { command: "session.complete" });
    expect(completed.isOk()).toBe(true);

    const room = built.broadcaster.latestSnapshot();
    expect(room?.sessionRecords).toHaveLength(1);
    expect(room?.sessionRecords[0]?.elapsedSeconds).toBe(1);
    const parsed = v.safeParse(RoomSchema, room);
    expect(parsed.issues?.map((i) => i.path?.map((p) => p.key).join("."))).toBeUndefined();
  });
});
