/**
 * 完成記録の時間切れのルールの行（#742）。まとめの画面と Markdown が同じ行を使う。
 *
 * @requirements #742
 */
import { describe, it, expect } from "vitest";
import type { CompletionRecord, ExtensionPolicy } from "@tasuki/timer-core";
import { extensionCountAt, extensionRuleLine, extensionSummary } from "../../src/records/record-extension.js";

const policy = (kind: ExtensionPolicy["kind"], minutes = 1, perTurn = 1): ExtensionPolicy => ({ kind, minutes, perTurn });

function aRecordWith(extension: CompletionRecord["extension"]): CompletionRecord {
  return {
    id: "r",
    topicTitle: null,
    elapsedSeconds: 300,
    members: ["Alice", "Bob"],
    totalSwitches: 2,
    completedAt: 1,
    ...(extension ? { extension } : {}),
  };
}

const ext = (p: ExtensionPolicy, over: Partial<NonNullable<CompletionRecord["extension"]>> = {}) => ({
  policy: p,
  counts: [0, 0],
  totalCount: 0,
  totalSeconds: 0,
  overtimeSeconds: 0,
  ...over,
});

describe("extensionSummary", () => {
  it("Given 項目の無い古い記録 / When 行を作る / Then null（行を 1 つも出さない）", () => {
    expect(extensionSummary(aRecordWith(undefined))).toBeNull();
  });

  it("Given 既定のルール（自由に足す・1 分）のまま 1 回も足さず、過ぎた時間も無い / When 行を作る / Then null（この機能に触れなかった会は今までと変えない）", () => {
    expect(extensionSummary(aRecordWith(ext(policy("free", 1, 3))))).toBeNull();
  });

  it("Given 既定の長さでない自由に足す（2 分）で 1 回も足さなかった / When 行を作る / Then ルールを出す（選んだ約束は残す）", () => {
    expect(extensionSummary(aRecordWith(ext(policy("free", 2))))?.rule).toBe("時間切れのルール：自由に足す（1回2分）");
  });

  it("Given 自由に足す・3 回・合計 3 分 / When 行を作る / Then ルールと足した回数を出し、過ぎた時間は出さない", () => {
    const summary = extensionSummary(aRecordWith(ext(policy("free"), { counts: [2, 1], totalCount: 3, totalSeconds: 180 })));
    expect(summary).toEqual({
      rule: "時間切れのルール：自由に足す（1回1分）",
      extended: "時間を足した回数：3回（合計3分）",
      overtime: null,
    });
  });

  it("Given 回数を決めて足す・1 回も足さなかった / When 行を作る / Then 0 回と出す（足さなかったことも約束の結果）", () => {
    const summary = extensionSummary(aRecordWith(ext(policy("limited", 2, 2))));
    expect(summary?.extended).toBe("時間を足した回数：0回（合計0分）");
  });

  it("Given 足さない / When 行を作る / Then 足した回数の行を出さない", () => {
    const summary = extensionSummary(aRecordWith(ext(policy("forbid"))));
    expect(summary).toEqual({ rule: "時間切れのルール：足さない", extended: null, overtime: null });
  });

  it("Given 合計が分で割り切れない / When 行を作る / Then 秒まで出す", () => {
    const summary = extensionSummary(aRecordWith(ext(policy("free"), { totalCount: 1, totalSeconds: 90 })));
    expect(summary?.extended).toBe("時間を足した回数：1回（合計1分30秒）");
  });

  it("Given 交代を待つ・過ぎた時間 250.7 秒 / When 行を作る / Then 4分10秒（小数は切り捨て）で、足した回数の行は出さない", () => {
    const summary = extensionSummary(aRecordWith(ext(policy("wait"), { overtimeSeconds: 250.7 })));
    expect(summary).toEqual({
      rule: "時間切れのルール：交代を待つ",
      extended: null,
      overtime: "交代待ちで過ぎた時間：4分10秒",
    });
  });

  it("Given 交代を待つ・過ぎた時間なし / When 行を作る / Then 0分00秒と出す", () => {
    expect(extensionSummary(aRecordWith(ext(policy("wait"))))?.overtime).toBe("交代待ちで過ぎた時間：0分00秒");
  });

  it("Given 交代を待つでないが過ぎた時間が残っている / When 行を作る / Then 出す（記録を信じる）", () => {
    expect(extensionSummary(aRecordWith(ext(policy("free"), { overtimeSeconds: 30 })))?.overtime).toBe("交代待ちで過ぎた時間：0分30秒");
  });
});

describe("extensionCountAt / extensionRuleLine", () => {
  it("Given 席ごとの回数 / When 引く / Then members と同じ添字で返し、無ければ 0", () => {
    const record = aRecordWith(ext(policy("free"), { counts: [2, 1] }));
    expect(extensionCountAt(record, 0)).toBe(2);
    expect(extensionCountAt(record, 1)).toBe(1);
    expect(extensionCountAt(record, 5)).toBe(0);
    expect(extensionCountAt(aRecordWith(undefined), 0)).toBe(0);
  });

  it("Given 回数を決めて足す / When 1 行にする / Then 長さと回数を添える", () => {
    expect(extensionRuleLine(policy("limited", 3, 2))).toBe("時間切れのルール：回数を決めて足す（1回3分・1人の番で2回まで）");
  });
});
