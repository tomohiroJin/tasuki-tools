import { describe, expect, it } from "vitest";
import { formatRecordMarkdown } from "../../src/records/record-markdown.js";

describe("完成記録の Markdown の URL（#408）", () => {
  it.each([
    ["https://example.com/<b>太字</b>", "<https://example.com/>\\<b\\>太字\\</b\\>"],
    ["see https://example.com/a.", "see <https://example.com/a>."],
    ["資料はhttps://example.com/a。次へ", "資料は<https://example.com/a>。次へ"],
    ["https://example.com/a、次へ", "<https://example.com/a>、次へ"],
    ["メモ_https://example.com/a*b*c", "メモ\\_<https://example.com/a*b*c>"],
    ["~b~=http://#&amp;」~", "\\~b\\~=http://#\\&amp;」\\~"],
  ])("URL と隣の本文を区別する（%s）", (topicTitle, expected) => {
    const markdown = formatRecordMarkdown({
      id: "record",
      topicTitle,
      elapsedSeconds: 0,
      members: [],
      totalSwitches: 0,
      completedAt: 0,
    });

    expect(markdown.split("\n")[2]).toBe(`- お題：${expected}`);
  });
});

/**
 * 時間切れのルール（#742）。足した回数・合計・過ぎた時間を出し、項目の無い古い記録は今までと 1 字も変えない。
 *
 * @requirements #742
 */
describe("完成記録の Markdown の時間切れのルール（#742）", () => {
  const base = {
    id: "record",
    topicTitle: "FizzBuzz",
    elapsedSeconds: 300,
    members: ["Alice", "Bob"],
    totalSwitches: 2,
    completedAt: 0,
    driverCounts: [2, 1],
    rounds: 2,
  };

  it("Given 項目の無い古い記録 / When Markdown にする / Then 今までと 1 字も変わらない", () => {
    expect(formatRecordMarkdown(base)).toBe(
      [
        "セッションまとめ",
        "",
        "- お題：FizzBuzz",
        "- 所要時間：5分00秒",
        "- 交代回数：2回",
        "- 周回数：2周",
        "- 参加者（2人）",
        "  - 「Alice」（担当2回）",
        "  - 「Bob」（担当1回）",
      ].join("\n"),
    );
  });

  it("Given 既定のルールのまま何も足さなかった記録 / When Markdown にする / Then 項目の無い記録と 1 字も変わらない", () => {
    const untouched = {
      ...base,
      extension: { policy: { kind: "free" as const, minutes: 1, perTurn: 1 }, counts: [0, 0], totalCount: 0, totalSeconds: 0, overtimeSeconds: 0 },
    };
    expect(formatRecordMarkdown(untouched)).toBe(formatRecordMarkdown(base));
  });

  it("Given 自由に足すで 3 回足した記録 / When Markdown にする / Then ルール・足した回数と合計・足した人だけの回数を出す", () => {
    const markdown = formatRecordMarkdown({
      ...base,
      extension: {
        policy: { kind: "free", minutes: 1, perTurn: 1 },
        counts: [3, 0],
        totalCount: 3,
        totalSeconds: 180,
        overtimeSeconds: 0,
      },
    });
    expect(markdown).toBe(
      [
        "セッションまとめ",
        "",
        "- お題：FizzBuzz",
        "- 所要時間：5分00秒",
        "- 交代回数：2回",
        "- 周回数：2周",
        "- 時間切れのルール：自由に足す（1回1分）",
        "- 時間を足した回数：3回（合計3分）",
        "- 参加者（2人）",
        "  - 「Alice」（担当2回・足した回数3回）",
        "  - 「Bob」（担当1回）",
      ].join("\n"),
    );
  });

  it("Given 交代を待つの記録 / When Markdown にする / Then 過ぎた時間を出し、足した回数の行は出さない", () => {
    const markdown = formatRecordMarkdown({
      ...base,
      extension: {
        policy: { kind: "wait", minutes: 1, perTurn: 1 },
        counts: [0, 0],
        totalCount: 0,
        totalSeconds: 0,
        overtimeSeconds: 250.4,
      },
    });
    expect(markdown).toContain("- 時間切れのルール：交代を待つ\n- 交代待ちで過ぎた時間：4分10秒\n- 参加者（2人）");
    expect(markdown).not.toContain("時間を足した回数");
    expect(markdown).not.toContain("足した回数1回");
  });

  it("Given 担当回数が未記録で足した人がいる / When Markdown にする / Then 未記録のまま足した回数を添える", () => {
    const { driverCounts: _drop, ...noCounts } = base;
    const markdown = formatRecordMarkdown({
      ...noCounts,
      extension: {
        policy: { kind: "limited", minutes: 2, perTurn: 1 },
        counts: [0, 1],
        totalCount: 1,
        totalSeconds: 120,
        overtimeSeconds: 0,
      },
    });
    expect(markdown).toContain("  - 「Alice」（担当回数は未記録）");
    expect(markdown).toContain("  - 「Bob」（担当回数は未記録・足した回数1回）");
  });
});
