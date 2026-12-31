/**
 * 持ち票（1 人が何票かを、同じ候補にも重ねて入れられる。#423・設計 §7）。
 */
import { describe, expect, it } from "vitest";
import {
  MAX_DOTS,
  MAX_DOT_OPTIONS,
  MAX_OPTIONS,
  castVote,
  closePoll,
  openPoll,
  rankedIndexes,
  toView,
  type VoteState,
} from "../src/index.js";
import { empty, opened, seats } from "./support/fixtures.js";

const base = {
  question: "どれ？",
  options: ["A", "B", "C"],
  multiple: false,
  visibility: "anonymous" as const,
  openedByName: "名-あ",
};

const codeOf = (r: { isErr(): boolean; _unsafeUnwrapErr(): { code: string } }): string | null =>
  r.isErr() ? r._unsafeUnwrapErr().code : null;

const cast = (s: VoteState, voterId: string, choices: number[]): VoteState =>
  castVote(s, { seq: s.poll!.seq, voterId, choices })._unsafeUnwrap();

const close = (s: VoteState): VoteState => closePoll(s, { seq: s.poll!.seq, seats })._unsafeUnwrap();

const dotsPoll = (over: { visibility?: "anonymous" | "named"; dots?: number } = {}): VoteState =>
  openPoll(empty, { ...base, visibility: over.visibility ?? "anonymous", dots: over.dots ?? 3 })._unsafeUnwrap();

const names = (n: number): string[] => Array.from({ length: n }, (_, i) => `o${i}`);

describe("持ち票の投票を始める", () => {
  it("dots を持つ。持ち票でない投票には dots のキーが無い", () => {
    expect(dotsPoll().poll!.dots).toBe(3);
    expect("dots" in opened().poll!).toBe(false);
  });

  it.each([1, MAX_DOTS])("dots は %i なら通る", (dots) => {
    expect(openPoll(empty, { ...base, dots }).isOk()).toBe(true);
  });

  it.each([
    ["0", 0],
    ["上限の次", MAX_DOTS + 1],
    ["小数", 1.5],
  ])("dots が %s なら VOTE_INVALID_DOTS", (_n, dots) => {
    expect(codeOf(openPoll(empty, { ...base, dots }))).toBe("VOTE_INVALID_DOTS");
  });

  it("「いくつでも選ぶ」とは一緒に使えない", () => {
    expect(codeOf(openPoll(empty, { ...base, multiple: true, dots: 3 }))).toBe("VOTE_INVALID_DOTS");
  });

  it("持ち票なら候補は 30 個まで。31 個は拒む", () => {
    expect(openPoll(empty, { ...base, options: names(MAX_DOT_OPTIONS), dots: 3 }).isOk()).toBe(true);
    expect(codeOf(openPoll(empty, { ...base, options: names(MAX_DOT_OPTIONS + 1), dots: 3 }))).toBe(
      "VOTE_INVALID_DOT_OPTIONS",
    );
  });

  it("持ち票の候補の誤りも、持ち票の文言のコードで返す", () => {
    expect(codeOf(openPoll(empty, { ...base, options: ["A", "A"], dots: 3 }))).toBe("VOTE_INVALID_DOT_OPTIONS");
  });

  it("持ち票でなければ 11 個を拒む", () => {
    expect(codeOf(openPoll(empty, { ...base, options: names(MAX_OPTIONS + 1) }))).toBe("VOTE_INVALID_OPTIONS");
  });
});

describe("持ち票を入れる", () => {
  it("同じ候補に重ねられる。票数は個数で数え、入れた人数は 1", () => {
    const s = close(cast(dotsPoll(), "p-a", [0, 0, 2]));
    const { result } = toView(s, "p-a", seats).poll!;
    expect(result!.tallies.map((t) => t.count)).toEqual([2, 0, 1]);
    expect(result!.ballots).toBe(1);
  });

  it("1 票だけでも入れられる", () => {
    expect(cast(dotsPoll(), "p-a", [1]).poll!.ballots.get("p-a")).toEqual([1]);
  });

  it.each([
    ["0 個", []],
    ["持ち票より多い", [0, 0, 0, 0]],
    ["範囲の外", [0, 3]],
  ])("%s なら VOTE_INVALID_CHOICES", (_n, choices) => {
    expect(codeOf(castVote(dotsPoll(), { seq: 1, voterId: "p-a", choices }))).toBe("VOTE_INVALID_CHOICES");
  });

  it("昇順に揃え、同じ票の入れ直しは同じ参照", () => {
    const s = cast(dotsPoll(), "p-a", [2, 0, 0]);
    expect(s.poll!.ballots.get("p-a")).toEqual([0, 0, 2]);
    expect(castVote(s, { seq: 1, voterId: "p-a", choices: [0, 2, 0] })._unsafeUnwrap()).toBe(s);
  });

  it("個数の配り方だけを変えた入れ直しは、変化として持つ", () => {
    const s = cast(dotsPoll(), "p-a", [0, 0, 2]);
    const next = castVote(s, { seq: 1, voterId: "p-a", choices: [0, 2, 2] })._unsafeUnwrap();
    expect(next).not.toBe(s);
    expect(next.poll!.ballots.get("p-a")).toEqual([0, 2, 2]);
  });
});

describe("持ち票の写し", () => {
  it("投票中も dots を載せ、他人の票は載せない", () => {
    const s = cast(cast(dotsPoll({ visibility: "named" }), "p-a", [0, 0, 2]), "p-b", [1, 1, 1]);
    const poll = toView(s, "p-a", seats).poll!;
    expect(poll.dots).toBe(3);
    expect(poll.yourChoices).toEqual([0, 0, 2]);
    expect(poll.result).toBeUndefined();
    expect(JSON.stringify(poll)).not.toContain("[1,1,1]");
  });

  it("匿名の結果は票数だけで、names も voters も無い", () => {
    const s = close(cast(dotsPoll(), "p-a", [0, 0, 2]));
    const { result } = toView(s, "p-b", seats).poll!;
    for (const tally of result!.tallies) expect(Object.keys(tally)).toEqual(["count"]);
  });

  it("記名の結果は、名前ごとの票数を voters に持つ。tallies は候補の順のまま", () => {
    let s = cast(dotsPoll({ visibility: "named" }), "p-a", [2, 2, 0]);
    s = close(cast(s, "p-b", [2]));
    const { result } = toView(s, "p-c", seats).poll!;
    expect(result!.tallies).toEqual([
      { count: 1, names: ["名-あ"], voters: [{ name: "名-あ", count: 1 }] },
      { count: 0, names: [], voters: [] },
      {
        count: 3,
        names: ["名-あ", "名-い"],
        voters: [
          { name: "名-あ", count: 2 },
          { name: "名-い", count: 1 },
        ],
      },
    ]);
  });

  it("持ち票でない記名の結果には voters のキーが無い", () => {
    const s = close(cast(opened(empty, { visibility: "named" }), "p-a", [0]));
    const poll = toView(s, "p-a", seats).poll!;
    expect("dots" in poll).toBe(false);
    for (const tally of poll.result!.tallies) expect(Object.keys(tally)).toEqual(["count", "names"]);
  });
});

describe("rankedIndexes", () => {
  it("票の多い順。同数は候補の順", () => {
    expect(rankedIndexes([{ count: 1 }, { count: 3 }, { count: 1 }, { count: 3 }, { count: 0 }])).toEqual([1, 3, 0, 2, 4]);
  });
});
