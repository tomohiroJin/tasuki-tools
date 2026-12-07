/**
 * 時間切れのルール（#742）の画面の判断。React にも I/O にも依存しない純粋関数。
 *
 * @requirements #742
 */
import { describe, expect, it } from "vitest";
import type { ExtensionPolicy } from "@tasuki/timer-core";
import {
  extendOffer,
  extensionRuleLine,
  extensionSupported,
  formatOvertime,
  overtimeBand,
  overtimeTier,
  restartAllowed,
} from "../../src/ui/extension-view.js";
import { aRoomView } from "../support/room-view.js";

const policy = (kind: ExtensionPolicy["kind"], minutes = 1, perTurn = 1): ExtensionPolicy => ({ kind, minutes, perTurn });

/** 対応しているサーバーの入力。残りと使った回数だけを動かす */
const offer = (p: ExtensionPolicy, secondsLeft: number, usedThisTurn = 0, supported = true) =>
  extendOffer({ supported, policy: p, secondsLeft, usedThisTurn });

describe("extendOffer（足す操作を出すか）", () => {
  it("Given 自由に足す・残り 59 秒 / When 判定 / Then 出す（1 回の長さを添える）", () => {
    expect(offer(policy("free", 2), 59)).toMatchObject({ visible: true, exhausted: false, minutes: 2 });
  });

  it("Given 自由に足す・残りちょうど 60 秒 / When 判定 / Then 出さない（60 秒を切ってから）", () => {
    expect(offer(policy("free"), 60).visible).toBe(false);
  });

  it("Given 自由に足す・残り 0 秒 / When 判定 / Then 出す", () => {
    expect(offer(policy("free"), 0).visible).toBe(true);
  });

  it("Given 一時停止で止めた残り 30 秒 / When 判定 / Then 出す（残りだけで決め、動いているかは見ない）", () => {
    expect(offer(policy("limited", 1, 2), 30).visible).toBe(true);
  });

  it.each(["forbid", "wait"] as const)("Given %s・残り 10 秒 / When 判定 / Then 出さない", (kind) => {
    expect(offer(policy(kind), 10)).toMatchObject({ visible: false, exhausted: false });
  });

  it("Given サーバーが extension を配らない / When 判定 / Then 出さない", () => {
    expect(offer(policy("free"), 10, 0, false)).toMatchObject({ visible: false, exhausted: false });
  });

  it("Given 回数を決めて足す・1 回まで・0 回使用 / When 判定 / Then あと 1 回", () => {
    expect(offer(policy("limited", 1, 1), 30, 0)).toMatchObject({ visible: true, left: 1, exhausted: false });
  });

  it("Given 回数を決めて足す・2 回まで・1 回使用 / When 判定 / Then あと 1 回", () => {
    expect(offer(policy("limited", 1, 2), 30, 1).left).toBe(1);
  });

  it("Given 回数を使い切った / When 判定 / Then 操作は出さず、使い切りを示す", () => {
    expect(offer(policy("limited", 1, 1), 30, 1)).toMatchObject({ visible: false, exhausted: true, left: 0 });
  });

  it("Given 使い切ったあと足した分で残りが 60 秒以上に戻った / When 判定 / Then 使い切りは残りに依らず示す", () => {
    expect(offer(policy("limited", 1, 1), 200, 1)).toMatchObject({ visible: false, exhausted: true });
  });

  it("Given 自由に足す・5 回使用 / When 判定 / Then 回数を問わず出し、使い切りは示さない", () => {
    expect(offer(policy("free"), 30, 5)).toMatchObject({ visible: true, exhausted: false, left: Infinity });
  });

  it("Given 使い切りだがサーバーが extension を配らない / When 判定 / Then 使い切りも示さない", () => {
    expect(offer(policy("limited", 1, 1), 30, 1, false).exhausted).toBe(false);
  });
});

describe("restartAllowed（時間リセットを押せるか）", () => {
  it.each([
    ["forbid", false],
    ["limited", false],
    ["wait", true],
    ["free", true],
  ] as const)("Given %s / When 判定 / Then %s", (kind, expected) => {
    expect(restartAllowed(true, policy(kind))).toBe(expected);
  });

  it("Given サーバーが extension を配らない / When 足さないでも / Then 押せる（今までどおり）", () => {
    expect(restartAllowed(false, policy("forbid"))).toBe(true);
  });
});

describe("overtimeTier（過ぎた時間の段）", () => {
  it.each([
    [0, "none"],
    [0.5, "over"],
    [119, "over"],
    [120, "over"],
    [120.5, "alert"],
    [600, "alert"],
  ] as const)("Given 過ぎた時間 %f 秒 / When 判定 / Then %s", (seconds, expected) => {
    expect(overtimeTier(seconds)).toBe(expected);
  });
});

describe("formatOvertime（+m:ss）", () => {
  it.each([
    [0, "+0:00"],
    [3.9, "+0:03"],
    [83, "+1:23"],
    [125.4, "+2:05"],
    [3600, "+60:00"],
  ] as const)("Given %f 秒 / When 整える / Then %s（秒未満は切り捨て）", (seconds, expected) => {
    expect(formatOvertime(seconds)).toBe(expected);
  });
});

describe("overtimeBand（過ぎた時間の帯を出すか）", () => {
  const band = (p: ExtensionPolicy, secondsLeft: number, overtime: number, running: boolean, supported = true) =>
    overtimeBand({ supported, policy: p, secondsLeft, overtime, running });

  it("Given 交代を待つ・時間切れで走っている / When 判定 / Then 出す", () => {
    expect(band(policy("wait"), 0, 12, true)).toEqual({ visible: true, tier: "over" });
  });

  it("Given 交代を待つ・時間切れの瞬間（過ぎた時間 0） / When 判定 / Then 出す（段はふつう）", () => {
    expect(band(policy("wait"), 0, 0, true)).toEqual({ visible: true, tier: "none" });
  });

  it("Given 交代を待つ・2 分を越えた / When 判定 / Then 目立たせる段", () => {
    expect(band(policy("wait"), 0, 130, true).tier).toBe("alert");
  });

  it("Given 交代を待つ・過ぎている間に一時停止 / When 判定 / Then 出したまま", () => {
    expect(band(policy("wait"), 0, 30, false).visible).toBe(true);
  });

  it("Given 交代を待つ・残りがある / When 判定 / Then 出さない", () => {
    expect(band(policy("wait"), 20, 0, true).visible).toBe(false);
  });

  it.each(["forbid", "limited", "free"] as const)("Given %s・時間切れ / When 判定 / Then 出さない", (kind) => {
    expect(band(policy(kind), 0, 5, true).visible).toBe(false);
  });

  it("Given サーバーが extension を配らない / When 判定 / Then 出さない", () => {
    expect(band(policy("wait"), 0, 5, true, false).visible).toBe(false);
  });
});

describe("extensionRuleLine（セッション中のルールの 1 行）", () => {
  it.each([
    [policy("forbid"), "時間切れのルール：足さない"],
    [policy("wait", 3, 3), "時間切れのルール：交代を待つ"],
    [policy("free", 2), "時間切れのルール：自由に足す（1回2分）"],
    [policy("limited", 1, 1), "時間切れのルール：回数を決めて足す（1回1分・1人の番で1回まで）"],
    [policy("limited", 3, 2), "時間切れのルール：回数を決めて足す（1回3分・1人の番で2回まで）"],
  ])("Given %j / When 文にする / Then %s", (p, expected) => {
    expect(extensionRuleLine(p)).toBe(expected);
  });
});

describe("extensionSupported", () => {
  it("Given session.extension のある snapshot / When 判定 / Then 対応している", () => {
    const room = aRoomView({ session: { extension: { usedThisTurn: 0, secondsThisTurn: 0, totalCount: 0, totalSeconds: 0 } } });
    expect(extensionSupported(room)).toBe(true);
  });

  it("Given session.extension の無い snapshot（旧サーバー） / When 判定 / Then 対応していない", () => {
    expect(extensionSupported(aRoomView())).toBe(false);
  });
});
