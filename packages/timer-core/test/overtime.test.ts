/**
 * 「交代を待つ」で過ぎた時間（#742）。一時停止・休憩・完成で焼き付け、交代・時間リセット・足すで戻す。
 * 番を閉じるとき、過ぎた時間を出ていく人の積み上げへ足す。
 */
import { describe, it, expect } from "vitest";
import { secondsLeft, type Aggregate } from "../src/aggregate.js";
import { decide } from "../src/decide.js";
import { evolve } from "../src/evolve.js";
import { overtimeSeconds, type ExtensionPolicy } from "../src/extension.js";
import { anAggregate, NOW } from "./support/aggregate-builder.js";

const wait: ExtensionPolicy = { kind: "wait", minutes: 1, perTurn: 1 };
const free: ExtensionPolicy = { kind: "free", minutes: 1, perTurn: 1 };

/** 命令を decide に通し、出たイベントをすべて evolve する（拒まれたら throw） */
function run(agg: Aggregate, cmd: Parameters<typeof decide>[0], now: number): Aggregate {
  const result = decide(cmd, agg, now);
  if (result.isErr()) throw new Error(`run(): 拒まれた ${JSON.stringify(result.error)}`);
  return result.value.reduce((a, e) => evolve(a, e, now), agg);
}
const act = (action: "PAUSE" | "RESUME" | "SWITCH" | "RESTART") => ({ command: "session.act" as const, action });

/** 残り 60 秒で走り出した集約。NOW + 60 秒で時間切れ、NOW + 90 秒には 30 秒過ぎている */
function startedWith(policy: ExtensionPolicy): Aggregate {
  const agg = anAggregate().withExtension(policy).running().build();
  return { ...agg, clock: { ...agg.clock, secondsLeftAtAnchor: 60 } };
}
const at = (seconds: number) => NOW + seconds * 1000;

describe("過ぎた時間の焼き付け", () => {
  it("Given 時間切れの 30 秒後 / When 一時停止して再開する / Then 止めた間は増えず、再開から続きを数える", () => {
    // Given
    const paused = run(startedWith(wait), act("PAUSE"), at(90));
    // Then: 止めている間
    expect(paused.clock.overtimeSecondsAtAnchor).toBe(30);
    expect(overtimeSeconds(paused.clock, at(500))).toBe(30);
    // When
    const resumed = run(paused, act("RESUME"), at(100));
    // Then: 再開から 10 秒後
    expect(overtimeSeconds(resumed.clock, at(110))).toBe(40);
  });

  it("Given 時間切れの前 / When 一時停止する / Then 過ぎた時間の項目は付かない", () => {
    const paused = run(startedWith(wait), act("PAUSE"), at(30));

    expect("overtimeSecondsAtAnchor" in paused.clock).toBe(false);
    expect(overtimeSeconds(paused.clock, at(500))).toBe(0);
  });

  it("Given 時間切れの 30 秒後 / When 休憩に入って戻る / Then 休憩の間は増えず、戻ったあと続きを数える", () => {
    const onBreak = run(startedWith(wait), { command: "break.start" }, at(90));
    expect(overtimeSeconds(onBreak.clock, at(500))).toBe(30);

    const back = run(onBreak, { command: "break.end" }, at(100));

    expect(overtimeSeconds(back.clock, at(105))).toBe(35);
  });

  it("Given 時間切れの 30 秒後 / When 完成する / Then 止めた時計に過ぎた時間が残る", () => {
    const done = run(startedWith(wait), { command: "session.complete", topicTitle: null }, at(90));

    expect(overtimeSeconds(done.clock, at(500))).toBe(30);
  });

  it("Given 止めた時計 / When もう一度止める（二重の凍結） / Then 過ぎた時間は変わらない", () => {
    const paused = run(startedWith(wait), act("PAUSE"), at(90));

    const frozenAgain = evolve(paused, { type: "SessionPaused", now: at(300) }, at(300));

    expect(overtimeSeconds(frozenAgain.clock, at(400))).toBe(30);
  });
});

describe("過ぎた時間を戻す", () => {
  /** 時間切れの 40 秒後（一時停止と再開をまたいだ）の集約 */
  const overdue = () => run(run(startedWith(wait), act("PAUSE"), at(90)), act("RESUME"), at(100));

  it("Given 過ぎている / When 交代する / Then 次の人は 0 から始まる", () => {
    const after = run(overdue(), act("SWITCH"), at(110));

    expect(overtimeSeconds(after.clock, at(110))).toBe(0);
    expect(overtimeSeconds(after.clock, at(130))).toBe(0);
    expect("overtimeSecondsAtAnchor" in after.clock).toBe(false);
  });

  it("Given 過ぎている / When 時間リセット / Then 満タンの持ち時間で、過ぎた時間は 0", () => {
    const after = run(overdue(), act("RESTART"), at(110));

    expect(overtimeSeconds(after.clock, at(110))).toBe(0);
    expect("overtimeSecondsAtAnchor" in after.clock).toBe(false);
  });

  it("Given 過ぎている / When 最初から（SessionReset） / Then 過ぎた時間は 0", () => {
    const after = run(overdue(), { command: "session.reset" }, at(110));

    expect(overtimeSeconds(after.clock, at(120))).toBe(0);
  });

  it("Given 止めた時計に過ぎた時間が残っている / When 足す / Then 過ぎた時間は 0 に戻る", () => {
    // 自由に足すは時間切れで交代するので普通は起きないが、止めた時計に焼き付けが残っていても足せば戻る
    const base = anAggregate().withExtension(free).paused().build();
    const stale: Aggregate = { ...base, clock: { ...base.clock, overtimeSecondsAtAnchor: 20 } };

    const after = run(stale, { command: "session.extend", driverId: "Alice" }, at(10));

    expect(overtimeSeconds(after.clock, at(500))).toBe(0);
  });
});

describe("番を閉じるときの過ぎた時間の積み上げ", () => {
  it("Given 交代を待つ・時間切れの 30 秒後 / When 交代する / Then 出ていく人の過ぎた時間に足す", () => {
    const after = run(startedWith(wait), act("SWITCH"), at(90));

    expect(after.session.extension.tally).toEqual([{ id: "Alice", count: 0, seconds: 0, overtimeSeconds: 30 }]);
  });

  it("Given 交代を待つ・一時停止をまたいだ / When 交代する / Then 過ぎた時間は合計で足す", () => {
    const overdue = run(run(startedWith(wait), act("PAUSE"), at(90)), act("RESUME"), at(100));

    const after = run(overdue, act("SWITCH"), at(110));

    expect(after.session.extension.tally[0]?.overtimeSeconds).toBe(40);
  });

  it("Given 交代を待つ・3 分過ぎた / When 時間リセットしてから交代する / Then 時間リセットで消えた 3 分も積み上げに残る", () => {
    // 時間リセットは過ぎた時間を 0 に戻す。戻す前に、その人の積み上げへ足す（足さないと記録から消える）
    const restarted = run(startedWith(wait), act("RESTART"), at(240));
    expect(restarted.session.extension.tally).toEqual([{ id: "Alice", count: 0, seconds: 0, overtimeSeconds: 180 }]);

    const after = run(restarted, act("SWITCH"), at(250));

    expect(after.session.extension.tally).toEqual([{ id: "Alice", count: 0, seconds: 0, overtimeSeconds: 180 }]);
  });

  it("Given 交代を待つ・時間切れの前 / When 時間リセットする / Then 積み上げは増えない", () => {
    const after = run(startedWith(wait), act("RESTART"), at(30));

    expect(after.session.extension.tally).toEqual([]);
  });

  it("Given 交代を待つ以外・時間切れの後 / When 時間リセットする / Then 過ぎた時間は積み上げない", () => {
    const after = run(startedWith(free), act("RESTART"), at(240));

    expect(after.session.extension.tally).toEqual([]);
  });

  it("Given 交代を待つ・時間切れの前 / When 交代する / Then 積み上げは増えない", () => {
    const after = run(startedWith(wait), act("SWITCH"), at(30));

    expect(after.session.extension.tally).toEqual([]);
  });

  it("Given 交代を待つ以外・時間切れの 30 秒後 / When 交代する / Then 過ぎた時間は積み上げない", () => {
    // 予約が遅れて時間切れのあとに交代した場合など
    const after = run(startedWith(free), act("SWITCH"), at(90));

    expect(after.session.extension.tally).toEqual([]);
  });

  it("Given 交代を待つ・過ぎている / When 運転中の人を外す / Then その人に足し、続く運転者は満タンの持ち時間で始まる", () => {
    const after = run(startedWith(wait), { command: "member.remove", index: 0 }, at(90));

    expect(after.session.extension.tally).toEqual([{ id: "Alice", count: 0, seconds: 0, overtimeSeconds: 30 }]);
    // 続く運転者は交代のときと同じく最初から（残り 0・過ぎた時間つきで始めない）。外した人の分も引きずらない
    expect(secondsLeft(after.clock, at(90))).toBe(after.clock.intervalSeconds);
    expect(secondsLeft(after.clock, at(100))).toBe(after.clock.intervalSeconds - 10);
    expect(overtimeSeconds(after.clock, at(100))).toBe(0);
    const next = run(after, act("SWITCH"), at(100));
    expect(next.session.extension.tally).toEqual([{ id: "Alice", count: 0, seconds: 0, overtimeSeconds: 30 }]);
  });

  it("Given 交代を待つ・過ぎている・一時停止中 / When 運転中の人を外す / Then 続く運転者は満タンで、再開から数える", () => {
    const paused = run(startedWith(wait), act("PAUSE"), at(90));

    const after = run(paused, { command: "member.remove", index: 0 }, at(100));
    const resumed = run(after, act("RESUME"), at(200));

    expect(overtimeSeconds(resumed.clock, at(210))).toBe(0);
    expect(secondsLeft(resumed.clock, at(210))).toBe(resumed.clock.intervalSeconds - 10);
  });

  it("Given 交代を待つ・残りがある / When 運転中の人を外す / Then 続く運転者は残りを引き継ぐ（交代でない既存の動き）", () => {
    const after = run(startedWith(wait), { command: "member.remove", index: 0 }, at(30));

    expect(secondsLeft(after.clock, at(30))).toBe(30);
  });

  it("Given 交代を待つ以外・残り 0 / When 運転中の人を外す / Then 時計は触らない（予約の交代が先に起きる）", () => {
    const before = startedWith(free);

    const after = run(before, { command: "member.remove", index: 0 }, at(60));

    expect(after.clock).toEqual(before.clock);
  });

  it("Given 運転中の人を外した / When 稼働の累計を見る / Then 数え直しで変わらない", () => {
    const before = startedWith(wait);

    const after = run(before, { command: "member.remove", index: 0 }, at(90));

    expect(after.clock.accumulatedElapsedMs).toBe(before.clock.accumulatedElapsedMs);
    expect(after.clock.runningSince).toBe(before.clock.runningSince);
  });
});

describe("方針の引き継ぎと設定の反映", () => {
  it("Given 足した番 / When 最初から（SessionReset） / Then 方針は引き継ぎ、回数と積み上げは空", () => {
    const limited: ExtensionPolicy = { kind: "limited", minutes: 2, perTurn: 3 };
    const extended = run(
      anAggregate().withExtension(limited).running().build(),
      { command: "session.extend", driverId: "Alice" },
      at(250),
    );
    expect(extended.session.extension.usedThisTurn).toBe(1);

    const reset = run(extended, { command: "session.reset" }, at(260));

    expect(reset.session.extension).toEqual({ policy: limited, usedThisTurn: 0, secondsThisTurn: 0, tally: [] });
  });

  it("Given 設定の変更に extension がある / When 反映する / Then 方針を書き換え、回数は触らない", () => {
    const agg = anAggregate().build();
    const next: ExtensionPolicy = { kind: "wait", minutes: 3, perTurn: 2 };

    const after = run(agg, { command: "config.set", config: { extension: next } }, at(1));

    expect(after.session.extension.policy).toEqual(next);
    expect(after.session.extension.usedThisTurn).toBe(0);
  });

  it("Given 設定の変更に extension が無い / When 反映する / Then 方針は変わらない", () => {
    const keep: ExtensionPolicy = { kind: "forbid", minutes: 1, perTurn: 1 };
    const agg = anAggregate().withExtension(keep).build();

    const after = run(agg, { command: "config.set", config: { navigatorEnabled: true } }, at(1));

    expect(after.session.extension.policy).toEqual(keep);
  });
});
