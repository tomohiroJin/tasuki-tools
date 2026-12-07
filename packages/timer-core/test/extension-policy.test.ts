import { describe, it, expect } from "vitest";
import type { ServerClock } from "../src/aggregate.js";
import {
  DEFAULT_EXTENSION_POLICY,
  allowsExtend,
  allowsRestart,
  extendsLeftThisTurn,
  extensionPolicyOf,
  isValidExtensionPolicy,
  overtimeSeconds,
  switchesAtTimeUp,
  type ExtensionPolicy,
} from "../src/extension.js";

const policy = (kind: ExtensionPolicy["kind"], minutes = 1, perTurn = 1): ExtensionPolicy => ({ kind, minutes, perTurn });

describe("extensionPolicyOf", () => {
  it("Given 方針の無い設定 / When 引く / Then 自由に足す 1 分", () => {
    expect(extensionPolicyOf({ intervalMinutes: 5 })).toEqual(DEFAULT_EXTENSION_POLICY);
    expect(DEFAULT_EXTENSION_POLICY).toEqual({ kind: "free", minutes: 1, perTurn: 1 });
  });
  it("Given 方針のある設定 / When 引く / Then そのまま返す", () => {
    const p = policy("limited", 2, 3);
    expect(extensionPolicyOf({ intervalMinutes: 5, extension: p })).toEqual(p);
  });
});

describe("isValidExtensionPolicy", () => {
  it.each<[ExtensionPolicy, boolean]>([
    [policy("limited", 2, 3), true],
    [policy("free", 1, 1), true],
    [policy("forbid", 3, 3), true],
    [policy("limited", 0, 1), false],
    [policy("limited", 4, 1), false],
    [policy("limited", 1.5, 1), false],
    [policy("limited", 1, 0), false],
    [policy("limited", 1, 4), false],
    // 読まない型でも値の範囲は守る
    [policy("forbid", 4, 1), false],
    [policy("wait", 1, 0), false],
  ])("Given %j / When 検証する / Then %s", (p, expected) => {
    expect(isValidExtensionPolicy(p)).toBe(expected);
  });
});

describe("型ごとの許し", () => {
  it.each<[ExtensionPolicy["kind"], boolean]>([
    ["forbid", false],
    ["limited", true],
    ["wait", false],
    ["free", true],
  ])("Given %s / When 足す操作を許すか / Then %s", (kind, expected) => {
    expect(allowsExtend(policy(kind))).toBe(expected);
  });
  it.each<[ExtensionPolicy["kind"], boolean]>([
    ["forbid", false],
    ["limited", false],
    ["wait", true],
    ["free", true],
  ])("Given %s / When 時間リセットを許すか / Then %s", (kind, expected) => {
    expect(allowsRestart(policy(kind))).toBe(expected);
  });
  it.each<[ExtensionPolicy["kind"], boolean]>([
    ["forbid", true],
    ["limited", true],
    ["wait", false],
    ["free", true],
  ])("Given %s / When 時間切れで交代するか / Then %s", (kind, expected) => {
    expect(switchesAtTimeUp(policy(kind))).toBe(expected);
  });
});

describe("overtimeSeconds", () => {
  const running: ServerClock = {
    running: true,
    intervalSeconds: 300,
    anchorServerTime: 1_000_000,
    secondsLeftAtAnchor: 60,
    accumulatedElapsedMs: 0,
    runningSince: 1_000_000,
  };

  it("Given 走行中で時間切れの前 / When 測る / Then 0（負にならない）", () => {
    expect(overtimeSeconds(running, 1_000_000 + 30_000)).toBe(0);
  });
  it("Given 走行中で時間切れのちょうど / When 測る / Then 0", () => {
    expect(overtimeSeconds(running, 1_000_000 + 60_000)).toBe(0);
  });
  it("Given 時間切れの 25 秒後 / When 測る / Then 25", () => {
    expect(overtimeSeconds(running, 1_000_000 + 85_000)).toBe(25);
  });
  it("Given 小数の ms を含む時刻 / When 測る / Then 小数の秒になる", () => {
    expect(overtimeSeconds(running, 1_000_000 + 60_500.5)).toBeCloseTo(0.5005, 6);
  });
  it("Given 止めた時計に焼き付けた値 / When 測る / Then 時刻に関わらずその値", () => {
    const frozen: ServerClock = { ...running, running: false, runningSince: null, secondsLeftAtAnchor: 0, overtimeSecondsAtAnchor: 42 };
    expect(overtimeSeconds(frozen, 9_999_999)).toBe(42);
  });
  it("Given 項目の無い古い止まった時計 / When 測る / Then 0", () => {
    expect(overtimeSeconds({ ...running, running: false, runningSince: null }, 9_999_999)).toBe(0);
  });
  it("Given 焼き付けた値のある走行中の時計 / When 測る / Then 焼き付けた値に経過を足す", () => {
    const resumed: ServerClock = { ...running, secondsLeftAtAnchor: 0, overtimeSecondsAtAnchor: 30 };
    expect(overtimeSeconds(resumed, 1_000_000 + 10_000)).toBe(40);
  });
  it("Given 補正の ms / When 測る / Then 補正した時刻で測る", () => {
    expect(overtimeSeconds(running, 1_000_000 + 50_000, 20_000)).toBe(10);
  });
});

describe("extendsLeftThisTurn", () => {
  it("Given 回数を決めて足す / When あと何回か / Then 上限から使った分を引く（下限 0）", () => {
    expect(extendsLeftThisTurn({ policy: policy("limited", 1, 3), usedThisTurn: 1 })).toBe(2);
    expect(extendsLeftThisTurn({ policy: policy("limited", 1, 3), usedThisTurn: 3 })).toBe(0);
    expect(extendsLeftThisTurn({ policy: policy("limited", 1, 1), usedThisTurn: 5 })).toBe(0);
  });
  it("Given 自由に足す / When あと何回か / Then 無限", () => {
    expect(extendsLeftThisTurn({ policy: policy("free"), usedThisTurn: 99 })).toBe(Infinity);
  });
  it.each<ExtensionPolicy["kind"]>(["forbid", "wait"])("Given %s / When あと何回か / Then 0", (kind) => {
    expect(extendsLeftThisTurn({ policy: policy(kind), usedThisTurn: 0 })).toBe(0);
  });
});
