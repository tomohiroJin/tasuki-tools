/**
 * 時間を足す命令とイベント（#742）。`anAggregate()` で組み、decide → evolve をそのまま流す。
 */
import { describe, it, expect } from "vitest";
import { elapsedMs, initialAggregate, secondsLeft } from "../src/aggregate.js";
import type { Aggregate } from "../src/aggregate.js";
import { decide } from "../src/decide.js";
import { evolve } from "../src/evolve.js";
import type { ExtensionPolicy } from "../src/extension.js";
import { anAggregate, NOW } from "./support/aggregate-builder.js";

const limited = (minutes: number, perTurn: number): ExtensionPolicy => ({ kind: "limited", minutes, perTurn });
const free = (minutes = 1): ExtensionPolicy => ({ kind: "free", minutes, perTurn: 1 });
const forbid: ExtensionPolicy = { kind: "forbid", minutes: 1, perTurn: 1 };
const wait: ExtensionPolicy = { kind: "wait", minutes: 1, perTurn: 1 };

/** 命令を decide に通し、出たイベントをすべて evolve する。拒まれたら throw（前提の失敗と区別する） */
function run(agg: Aggregate, cmd: Parameters<typeof decide>[0], now: number): Aggregate {
  const result = decide(cmd, agg, now);
  if (result.isErr()) throw new Error(`run(): 拒まれた ${JSON.stringify(result.error)}`);
  return result.value.reduce((a, e) => evolve(a, e, now), agg);
}
const extend = (driverId: string) => ({ command: "session.extend" as const, driverId });
const errorOf = (agg: Aggregate, cmd: Parameters<typeof decide>[0], now = NOW + 1000) => {
  const r = decide(cmd, agg, now);
  return r.isErr() ? r.error : undefined;
};

/** 残り 50 秒の走行中（5 分の間隔で 250 秒後） */
const AT_50_LEFT = NOW + 250_000;

describe("session.extend の判定", () => {
  it("Given 回数を決めて足す・残り 50 秒 / When 1 分足す / Then 時間を足すイベントが 1 つ出る", () => {
    // Given
    const agg = anAggregate().withExtension(limited(1, 2)).running().build();
    // When
    const result = decide(extend("Alice"), agg, AT_50_LEFT);
    // Then
    expect(result._unsafeUnwrap()).toEqual([{ type: "DriverTimeExtended", driverId: "Alice", seconds: 60, now: AT_50_LEFT }]);
  });

  it("Given 長さ 3 分 / When 足す / Then 180 秒のイベント", () => {
    const agg = anAggregate().withExtension(free(3)).running().build();

    expect(decide(extend("Alice"), agg, AT_50_LEFT)._unsafeUnwrap()).toMatchObject([{ seconds: 180 }]);
  });

  it("Given 回数を決めて足す・1 回まで / When 2 回目を足す / Then ExtensionLimitReached", () => {
    const once = run(anAggregate().withExtension(limited(1, 1)).running().build(), extend("Alice"), AT_50_LEFT);

    expect(errorOf(once, extend("Alice"), AT_50_LEFT + 1000)).toEqual({ type: "ExtensionLimitReached" });
  });

  it("Given 回数を決めて足す・2 回まで / When 2 回目を足す / Then 通り、3 回目で断る", () => {
    const twice = run(
      run(anAggregate().withExtension(limited(1, 2)).running().build(), extend("Alice"), AT_50_LEFT),
      extend("Alice"),
      AT_50_LEFT + 1000,
    );

    expect(twice.session.extension.usedThisTurn).toBe(2);
    expect(errorOf(twice, extend("Alice"), AT_50_LEFT + 2000)).toEqual({ type: "ExtensionLimitReached" });
  });

  it.each([
    ["足さない", forbid],
    ["交代を待つ", wait],
  ])("Given %s / When 足す / Then ExtensionNotAllowed", (_name, policy) => {
    const agg = anAggregate().withExtension(policy).running().build();

    expect(errorOf(agg, extend("Alice"), AT_50_LEFT)).toEqual({ type: "ExtensionNotAllowed" });
  });

  it("Given 自由に足す / When 5 回続けて足す / Then 回数を問わず通る", () => {
    let agg = anAggregate().withExtension(free()).running().build();
    for (let i = 0; i < 5; i++) agg = run(agg, extend("Alice"), AT_50_LEFT + i * 1000);

    expect(agg.session.extension.usedThisTurn).toBe(5);
    expect(agg.session.extension.secondsThisTurn).toBe(300);
  });

  it("Given いまの運転者でない席 / When その席を指して足す / Then ExtensionTurnChanged", () => {
    const agg = anAggregate().withExtension(free()).running().build();

    expect(errorOf(agg, extend("Bob"), AT_50_LEFT)).toEqual({ type: "ExtensionTurnChanged" });
  });

  it("Given 輪に居ない識別子 / When 足す / Then ExtensionTurnChanged", () => {
    const agg = anAggregate().withExtension(free()).running().build();

    expect(errorOf(agg, extend("Nobody"), AT_50_LEFT)).toEqual({ type: "ExtensionTurnChanged" });
  });

  it("Given 休憩中 / When 足す / Then OnBreak", () => {
    const agg = run(anAggregate().withExtension(free()).running().build(), { command: "break.start" }, AT_50_LEFT);

    expect(errorOf(agg, extend("Alice"), AT_50_LEFT + 1000)).toEqual({ type: "OnBreak" });
  });

  it("Given 開始前 / When 足す / Then PhaseConflict", () => {
    const agg = anAggregate().withExtension(free()).build();

    expect(errorOf(agg, extend("Alice"))).toMatchObject({ type: "PhaseConflict" });
  });

  it("Given 完成のあと / When 足す / Then PhaseConflict", () => {
    const agg = run(anAggregate().withExtension(free()).running().build(), { command: "session.complete", topicTitle: null }, AT_50_LEFT);

    expect(errorOf(agg, extend("Alice"), AT_50_LEFT + 1000)).toMatchObject({ type: "PhaseConflict" });
  });

  it("Given 一時停止のまま完成した / When 足す / Then PhaseConflict で、積み上げは増えない", () => {
    const paused = run(anAggregate().withExtension(free()).running().build(), { command: "session.act", action: "PAUSE" }, AT_50_LEFT);
    const done = run(paused, { command: "session.complete", topicTitle: null }, AT_50_LEFT + 1000);

    expect(errorOf(done, extend("Alice"), AT_50_LEFT + 2000)).toMatchObject({ type: "PhaseConflict" });
    expect(done.session.extension.tally).toEqual([]);
  });

  it("Given 一時停止のまま中断した / When 足す / Then PhaseConflict", () => {
    const paused = run(anAggregate().withExtension(free()).running().build(), { command: "session.act", action: "PAUSE" }, AT_50_LEFT);
    const aborted = evolve(paused, { type: "SessionAborted", now: AT_50_LEFT + 1000 }, AT_50_LEFT + 1000);

    expect(errorOf(aborted, extend("Alice"), AT_50_LEFT + 2000)).toMatchObject({ type: "PhaseConflict" });
  });

  it("Given 一時停止のままロビーへ戻った / When 足す / Then PhaseConflict", () => {
    const paused = run(anAggregate().withExtension(free()).running().build(), { command: "session.act", action: "PAUSE" }, AT_50_LEFT);
    const lobby = run(paused, { command: "phase.set", phase: "ready" }, AT_50_LEFT + 1000);

    expect(errorOf(lobby, extend("Alice"), AT_50_LEFT + 2000)).toMatchObject({ type: "PhaseConflict" });
  });

  it("Given 空の輪 / When 足す / Then EmptyRotation", () => {
    const agg = initialAggregate({ intervalMinutes: 5 }, []);

    expect(errorOf(agg, extend("Alice"))).toEqual({ type: "EmptyRotation" });
  });
});

describe("DriverTimeExtended の適用", () => {
  it("Given 走行中・残り 50 秒 / When 1 分足す / Then 残りが 60 秒延び、走り続ける", () => {
    // Given
    const agg = anAggregate().withExtension(limited(1, 2)).running().build();
    // When
    const after = run(agg, extend("Alice"), AT_50_LEFT);
    // Then
    expect(secondsLeft(after.clock, AT_50_LEFT)).toBeCloseTo(110, 6);
    expect(secondsLeft(after.clock, AT_50_LEFT + 10_000)).toBeCloseTo(100, 6);
    expect(after.clock.running).toBe(true);
  });

  it("Given 走行中 / When 足す / Then 稼働の累計・交代回数・運転者は変わらない", () => {
    const agg = anAggregate().withExtension(free()).running().build();

    const after = run(agg, extend("Alice"), AT_50_LEFT);

    expect(elapsedMs(after.clock, AT_50_LEFT)).toBe(elapsedMs(agg.clock, AT_50_LEFT));
    expect(after.clock.accumulatedElapsedMs).toBe(agg.clock.accumulatedElapsedMs);
    expect(after.clock.runningSince).toBe(agg.clock.runningSince);
    expect(after.session.totalSwitches).toBe(0);
    expect(after.session.currentIndex).toBe(0);
    expect(after.session.driverCounts).toEqual([0, 0, 0]);
  });

  it("Given 一時停止中 / When 足す / Then 止めた残りに足し、止まったまま", () => {
    const agg = anAggregate().withExtension(free()).paused().build();

    const after = run(agg, extend("Alice"), NOW + 5_000);

    expect(after.clock.running).toBe(false);
    expect(after.session.isPaused).toBe(true);
    expect(secondsLeft(after.clock, NOW + 99_000)).toBe(360);
  });

  it("Given 足した / When 状態を見る / Then この番の回数・秒と、運転者の積み上げが増える", () => {
    const agg = anAggregate().withExtension(free(2)).running().build();

    const after = run(run(agg, extend("Alice"), AT_50_LEFT), extend("Alice"), AT_50_LEFT + 1000);

    expect(after.session.extension).toMatchObject({
      usedThisTurn: 2,
      secondsThisTurn: 240,
      tally: [{ id: "Alice", count: 2, seconds: 240, overtimeSeconds: 0 }],
    });
  });

  it("Given 運転者でない席を指すイベント / When evolve する / Then 無視する", () => {
    const agg = anAggregate().withExtension(free()).running().build();

    const after = evolve(agg, { type: "DriverTimeExtended", driverId: "Bob", seconds: 60, now: AT_50_LEFT }, AT_50_LEFT);

    expect(after).toEqual(agg);
  });
});

describe("番の切れ目", () => {
  /** 1 回足した「回数を決めて足す」の走行中の集約 */
  const afterOneExtend = () => run(anAggregate().withExtension(limited(1, 2)).running().build(), extend("Alice"), AT_50_LEFT);
  const SWITCH_AT = AT_50_LEFT + 5_000;

  it.each([
    ["交代", { command: "session.act" as const, action: "SWITCH" as const }],
    ["指名", { command: "driver.assign" as const, index: 2 }],
  ])("Given 足した番 / When %s / Then この番の回数が 0 に戻り、積み上げは残る", (_name, cmd) => {
    const after = run(afterOneExtend(), cmd, SWITCH_AT);

    expect(after.session.extension).toMatchObject({
      usedThisTurn: 0,
      secondsThisTurn: 0,
      tally: [{ id: "Alice", count: 1, seconds: 60 }],
    });
  });

  it("Given 1 人だけの輪で足した / When 交代（同じ人のまま再アンカー） / Then この番の回数が 0 に戻る", () => {
    const solo = anAggregate().withRotation("Alice").withExtension(limited(1, 2)).running().build();
    const extended = run(solo, extend("Alice"), AT_50_LEFT);

    const after = run(extended, { command: "session.act", action: "SWITCH" }, SWITCH_AT);

    expect(after.session.extension.usedThisTurn).toBe(0);
    expect(after.session.extension.tally).toEqual([{ id: "Alice", count: 1, seconds: 60, overtimeSeconds: 0 }]);
  });

  it("Given 足した番 / When 運転中の人を外す / Then この番の回数が 0 に戻る（残りを引き継ぐので足した秒は残る）", () => {
    const after = run(afterOneExtend(), { command: "member.remove", index: 0 }, SWITCH_AT);

    expect(after.session.extension.usedThisTurn).toBe(0);
    expect(after.session.extension.secondsThisTurn).toBe(60);
    expect(after.session.extension.tally).toEqual([{ id: "Alice", count: 1, seconds: 60, overtimeSeconds: 0 }]);
  });

  it("Given 間隔 3 分・3 分足した直後 / When 運転中の人を外す / Then 次の人は残りを引き継ぎ、足した秒も引き継ぐので画面の上限が残りと合う", () => {
    // 間隔 3 分（180 秒）・開始から 2 秒後に 3 分足す → 残り 358 秒。1 秒後に外す → 残り 357 秒
    const agg = anAggregate().withExtension(free(3)).withIntervalMinutes(3).running().build();
    const extended = run(agg, extend("Alice"), NOW + 2_000);

    const after = run(extended, { command: "member.remove", index: 0 }, NOW + 3_000);

    const left = secondsLeft(after.clock, NOW + 3_000);
    expect(left).toBe(357);
    // 画面の残りは min(間隔 + この番で足した秒, 残り)。足した秒を引き継がないと 180 で止まって見える
    expect(Math.min(after.clock.intervalSeconds + after.session.extension.secondsThisTurn, left)).toBe(left);
    expect(after.session.extension.secondsThisTurn).toBe(180);
    // この番の回数は引き継がず、積み上げは足した人のまま
    expect(after.session.extension.usedThisTurn).toBe(0);
    expect(after.session.extension.tally).toEqual([{ id: "Alice", count: 1, seconds: 180, overtimeSeconds: 0 }]);
  });

  it("Given 足した番 / When 運転中でない人を外す / Then この番の回数は残る", () => {
    const after = run(afterOneExtend(), { command: "member.remove", index: 2 }, SWITCH_AT);

    expect(after.session.extension.usedThisTurn).toBe(1);
  });

  it("Given 次の人の番 / When 足す / Then その人の回数として数え、前の人の回数は引きずらない", () => {
    const switched = run(afterOneExtend(), { command: "session.act", action: "SWITCH" }, SWITCH_AT);

    const after = run(switched, extend("Bob"), SWITCH_AT + 250_000);

    expect(after.session.extension.usedThisTurn).toBe(1);
    expect(after.session.extension.tally).toEqual([
      { id: "Alice", count: 1, seconds: 60, overtimeSeconds: 0 },
      { id: "Bob", count: 1, seconds: 60, overtimeSeconds: 0 },
    ]);
  });

  it("Given 足した番 / When 時間リセット / Then この番の回数と積み上げは戻らず、足した秒だけ 0 に戻る", () => {
    // 時間リセットを許すルール（自由に足す）で確かめる
    const extended = run(anAggregate().withExtension(free()).running().build(), extend("Alice"), AT_50_LEFT);

    const after = run(extended, { command: "session.act", action: "RESTART" }, SWITCH_AT);

    // 回数と合計は事実の記録なので戻さない。秒は「いまの持ち時間に足した分」なので、満タンのやり直しで 0 に戻す
    expect(after.session.extension.usedThisTurn).toBe(1);
    expect(after.session.extension.secondsThisTurn).toBe(0);
    expect(after.session.extension.tally).toEqual([{ id: "Alice", count: 1, seconds: 60, overtimeSeconds: 0 }]);
  });

  it("Given 足した後に時間リセット / When 画面の分母を見る / Then 足した分が残らず 0% から始まる", () => {
    const extended = run(anAggregate().withExtension(free()).running().build(), extend("Alice"), AT_50_LEFT);

    const after = run(extended, { command: "session.act", action: "RESTART" }, SWITCH_AT);

    // 画面の分母は「間隔 + この番で足した秒」（Session.tsx）。0 のままなら円は満タンの 0% になる
    expect(after.clock.intervalSeconds + after.session.extension.secondsThisTurn).toBe(after.clock.intervalSeconds);
    expect(secondsLeft(after.clock, SWITCH_AT)).toBe(after.clock.intervalSeconds);
  });
});
