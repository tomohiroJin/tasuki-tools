/**
 * エージェント待ち（#938）。
 *
 * AI エージェントの実行を待つ間、交代のカウントを止め、待った回数と合計の時間を数える。
 * 一時停止・休憩とは別の状態で、同時には立たない。
 */

import { describe, it, expect } from "vitest";
import * as v from "valibot";
import { decide } from "../src/decide.js";
import { evolve } from "../src/evolve.js";
import { elapsedMs, secondsLeft, sessionHasStarted, type Aggregate } from "../src/aggregate.js";
import { buildCompletionRecord, createRecordIdGenerator } from "../src/records.js";
import { CommandSchema } from "../src/schemas.js";
import { anAggregate } from "./support/aggregate-builder.js";

const NOW = 1_000_000;

/** 7 分（420 秒）で走行中の 2 人の輪 */
function startedAgg(): Aggregate {
  return anAggregate().withRotation("Alice", "Bob").withIntervalMinutes(7).at(NOW).running().build();
}

/** decide が出したイベントを順に当てる（拒否なら失敗させる） */
function run(agg: Aggregate, cmd: Parameters<typeof decide>[0], now: number): Aggregate {
  const events = decide(cmd, agg, now);
  if (events.isErr()) throw new Error(`拒否された: ${events.error.type}`);
  return events.value.reduce((acc, e) => evolve(acc, e, now), agg);
}

function rejected(agg: Aggregate, cmd: Parameters<typeof decide>[0], now: number): string | null {
  const events = decide(cmd, agg, now);
  return events.isErr() ? events.error.type : null;
}

const START = { command: "agentWait.start" } as const;
const END = { command: "agentWait.end" } as const;

/** 始めて 3 分後に待ちに入った集約（残り 240 秒） */
function waitingAgg(): Aggregate {
  return run(startedAgg(), START, NOW + 180_000);
}

describe("エージェント待ち: 時計", () => {
  it("待ちに入ると時計が止まり、残りと稼働時間が進まない", () => {
    const waiting = waitingAgg();
    expect(waiting.clock.running).toBe(false);
    expect(waiting.session.isPaused).toBe(false);
    expect(waiting.session.agentWait.since).toBe(NOW + 180_000);
    expect(secondsLeft(waiting.clock, NOW + 900_000)).toBe(240);
    expect(elapsedMs(waiting.clock, NOW + 900_000)).toBe(180_000);
  });

  it("待ちを終えると残りの続きから走り、待った分が回数と合計に数えられる", () => {
    const end = NOW + 180_000 + 90_000;
    const resumed = run(waitingAgg(), END, end);
    expect(resumed.clock.running).toBe(true);
    expect(secondsLeft(resumed.clock, end + 40_000)).toBe(200);
    expect(elapsedMs(resumed.clock, end + 40_000)).toBe(220_000);
    expect(resumed.session.agentWait).toEqual({ since: null, count: 1, totalMs: 90_000 });
  });

  it("2 回待つと回数と合計が積み上がる", () => {
    const first = run(waitingAgg(), END, NOW + 240_000);
    const second = run(run(first, START, NOW + 250_000), END, NOW + 280_000);
    expect(second.session.agentWait).toEqual({ since: null, count: 2, totalMs: 90_000 });
  });

  it("待ちに入った直後でも、始まっているセッションとみなす", () => {
    const waiting = run(startedAgg(), START, NOW);
    expect(sessionHasStarted(waiting)).toBe(true);
  });
});

describe("エージェント待ち: 始められる場面と断る操作", () => {
  it("開始前・一時停止中・休憩中には始められない", () => {
    const stopped = anAggregate().withRotation("Alice", "Bob").at(NOW).build();
    expect(rejected(stopped, START, NOW)).toBe("PhaseConflict");
    const paused = run(startedAgg(), { command: "session.act", action: "PAUSE" }, NOW + 1000);
    expect(rejected(paused, START, NOW + 2000)).toBe("PhaseConflict");
    const onBreak = run(startedAgg(), { command: "break.start" }, NOW + 1000);
    expect(rejected(onBreak, START, NOW + 2000)).toBe("OnBreak");
  });

  it("待ちの間は、時計を動かす操作と二重の開始を断る", () => {
    const waiting = waitingAgg();
    const at = NOW + 200_000;
    for (const action of ["START", "SWITCH", "PAUSE", "RESUME", "RESTART"] as const) {
      expect(rejected(waiting, { command: "session.act", action }, at)).toBe("AgentWaiting");
    }
    expect(rejected(waiting, { command: "driver.assign", index: 1 }, at)).toBe("AgentWaiting");
    expect(rejected(waiting, { command: "session.extend", driverId: "Alice" }, at)).toBe("AgentWaiting");
    expect(rejected(waiting, START, at)).toBe("AgentWaiting");
  });

  it("待っていないときの終了は断る", () => {
    expect(rejected(startedAgg(), END, NOW + 1000)).toBe("NotAgentWaiting");
  });

  it("輪が空なら始められない", () => {
    const base = startedAgg();
    const empty = { ...base, session: { ...base.session, rotation: [], driverCounts: [] } };
    expect(rejected(empty, START, NOW)).toBe("EmptyRotation");
  });
});

describe("エージェント待ち: ほかの状態との重なり", () => {
  it("待ちの間に休憩を始めると、待ちをそこで締めてから休憩に入る", () => {
    const onBreak = run(waitingAgg(), { command: "break.start" }, NOW + 180_000 + 60_000);
    expect(onBreak.session.agentWait).toEqual({ since: null, count: 1, totalMs: 60_000 });
    expect(onBreak.session.break.since).toBe(NOW + 240_000);
    const after = run(onBreak, { command: "break.end" }, NOW + 600_000);
    expect(after.clock.running).toBe(true);
    expect(secondsLeft(after.clock, NOW + 600_000)).toBe(240);
    expect(after.session.agentWait.totalMs).toBe(60_000);
  });

  it.each([
    ["完成", { command: "session.complete", topicTitle: null }],
    ["中断", { command: "session.abort" }],
    ["ロビーへ戻る", { command: "phase.set", phase: "ready" }],
  ] as const)("%sで待ちを締め、回数と合計は残す", (_label, cmd) => {
    const ended = run(waitingAgg(), cmd, NOW + 180_000 + 30_000);
    expect(ended.session.agentWait).toEqual({ since: null, count: 1, totalMs: 30_000 });
    expect(ended.clock.running).toBe(false);
  });

  it("リセットは回数と合計も 0 に戻す", () => {
    const counted = run(waitingAgg(), END, NOW + 240_000);
    const waiting = run(counted, START, NOW + 250_000);
    const reset = run(waiting, { command: "session.reset" }, NOW + 300_000);
    expect(reset.session.agentWait).toEqual({ since: null, count: 0, totalMs: 0 });
    expect(reset.clock.running).toBe(true);
  });

  it("待ちの間に届く時計の操作のイベントは無視する", () => {
    const waiting = waitingAgg();
    const at = NOW + 300_000;
    for (const event of [
      { type: "SessionStarted", now: at },
      { type: "SessionPaused", now: at },
      { type: "SessionResumed", now: at },
      { type: "DriverTimerReset", now: at },
      { type: "DriverSwitched", nextIndex: 1, now: at },
    ] as const) {
      expect(evolve(waiting, event, at)).toEqual(waiting);
    }
  });
});

describe("エージェント待ち: 完成記録と wire", () => {
  const record = (agg: Aggregate) => buildCompletionRecord(agg, null, ["あ", "い"], NOW + 600_000, createRecordIdGenerator());

  it("待った回数と合計の秒を記録に載せる", () => {
    const completed = run(waitingAgg(), { command: "session.complete", topicTitle: null }, NOW + 180_000 + 90_400);
    expect(record(completed).agentWait).toEqual({ count: 1, totalSeconds: 90 });
  });

  it("一度も待っていなければ項目を載せない", () => {
    expect(record(startedAgg())).not.toHaveProperty("agentWait");
  });

  it("命令は余分な項目を断る", () => {
    for (const command of ["agentWait.start", "agentWait.end"]) {
      expect(v.safeParse(CommandSchema, { command }).success).toBe(true);
      expect(v.safeParse(CommandSchema, { command, since: 1 }).success).toBe(false);
    }
  });
});
