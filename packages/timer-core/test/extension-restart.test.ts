/**
 * 時間リセット（RESTART）と時間切れのルール（#742）。足さない・回数を決めて足すでは断る。
 */
import { describe, it, expect } from "vitest";
import { decide } from "../src/decide.js";
import type { ExtensionPolicy } from "../src/extension.js";
import { anAggregate, NOW } from "./support/aggregate-builder.js";

const policyOf = (kind: ExtensionPolicy["kind"]): ExtensionPolicy => ({ kind, minutes: 1, perTurn: 1 });
const RESTART = { command: "session.act" as const, action: "RESTART" as const };

describe("RESTART とルール", () => {
  it.each(["forbid", "limited"] as const)("Given %s の走行中 / When 時間リセット / Then RestartNotAllowed", (kind) => {
    const agg = anAggregate().withExtension(policyOf(kind)).running().build();

    const result = decide(RESTART, agg, NOW + 10_000);

    expect(result._unsafeUnwrapErr()).toEqual({ type: "RestartNotAllowed" });
  });

  it.each(["forbid", "limited"] as const)("Given %s の一時停止中 / When 時間リセット / Then RestartNotAllowed（一時停止は残る）", (kind) => {
    const agg = anAggregate().withExtension(policyOf(kind)).paused().build();

    expect(decide(RESTART, agg, NOW + 10_000)._unsafeUnwrapErr()).toEqual({ type: "RestartNotAllowed" });
    expect(decide({ command: "session.act", action: "RESUME" }, agg, NOW + 10_000).isOk()).toBe(true);
  });

  it("Given 足さない / When 一時停止する / Then 通る", () => {
    const agg = anAggregate().withExtension(policyOf("forbid")).running().build();

    expect(decide({ command: "session.act", action: "PAUSE" }, agg, NOW + 10_000).isOk()).toBe(true);
  });

  it.each(["wait", "free"] as const)("Given %s / When 時間リセット / Then 通る", (kind) => {
    const agg = anAggregate().withExtension(policyOf(kind)).running().build();

    const events = decide(RESTART, agg, NOW + 10_000)._unsafeUnwrap();

    expect(events).toEqual([{ type: "DriverTimerReset", now: NOW + 10_000 }]);
  });

  it("Given ルールを選んでいない集約（作った直後の既定） / When 時間リセット / Then 通る", () => {
    const agg = anAggregate().running().build();

    expect(decide(RESTART, agg, NOW + 10_000).isOk()).toBe(true);
  });

  it("Given 足さない / When 全体の最初から（session.reset） / Then 止めない", () => {
    const agg = anAggregate().withExtension(policyOf("forbid")).running().build();

    expect(decide({ command: "session.reset" }, agg, NOW + 10_000).isOk()).toBe(true);
  });
});
