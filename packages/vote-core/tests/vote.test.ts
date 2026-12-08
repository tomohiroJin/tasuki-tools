import { describe, expect, it } from "vitest";
import {
  MAX_OPTION_LENGTH,
  MAX_OPTIONS,
  MAX_QUESTION_LENGTH,
  castVote,
  closePoll,
  openPoll,
  prune,
  type VoteState,
} from "../src/index.js";
import { empty, opened, seats } from "./support/fixtures.js";

const base = {
  question: "どれにする？",
  options: ["A", "B"],
  multiple: false,
  visibility: "anonymous" as const,
  openedByName: "名-あ",
};

const codeOf = (r: { isErr(): boolean; _unsafeUnwrapErr(): { code: string } }): string | null =>
  r.isErr() ? r._unsafeUnwrapErr().code : null;

const cast = (s: VoteState, voterId: string, choices: number[]): VoteState =>
  castVote(s, { seq: s.poll!.seq, voterId, choices })._unsafeUnwrap();

const close = (s: VoteState): VoteState => closePoll(s, { seq: s.poll!.seq, seats })._unsafeUnwrap();

describe("openPoll", () => {
  it("始めると seq は lastSeq + 1 で、open・票は空・入力どおりの型と見え方", () => {
    const s = openPoll(empty, { ...base, multiple: true, visibility: "named" })._unsafeUnwrap();
    expect(s.lastSeq).toBe(1);
    expect(s.poll).toMatchObject({
      seq: 1,
      question: "どれにする？",
      options: ["A", "B"],
      multiple: true,
      visibility: "named",
      openedByName: "名-あ",
      status: "open",
    });
    expect(s.poll!.ballots.size).toBe(0);
    expect(s.poll!.closedSeats).toBeUndefined();
    expect(s.poll!.closedNames).toBeUndefined();
  });

  it("問いと選択肢の前後の空白を落として持つ", () => {
    const s = openPoll(empty, { ...base, question: "  問い \n", options: [" A", "B\t"] })._unsafeUnwrap();
    expect(s.poll!.question).toBe("問い");
    expect(s.poll!.options).toEqual(["A", "B"]);
  });

  it("投票中に始めると VOTE_ALREADY_OPEN", () => {
    expect(codeOf(openPoll(opened(), base))).toBe("VOTE_ALREADY_OPEN");
  });

  it("締め切った投票があれば置き換え、seq は進む", () => {
    const closed = close(cast(opened(), "p-a", [0]));
    const s = openPoll(closed, { ...base, question: "次" })._unsafeUnwrap();
    expect(s.poll!.seq).toBe(2);
    expect(s.lastSeq).toBe(2);
    expect(s.poll!.question).toBe("次");
    expect(s.poll!.status).toBe("open");
    expect(s.poll!.ballots.size).toBe(0);
  });

  it.each([["長すぎる", "あ".repeat(MAX_QUESTION_LENGTH + 1)]])("問いが %s なら VOTE_INVALID_QUESTION", (_n, question) => {
    expect(codeOf(openPoll(empty, { ...base, question }))).toBe("VOTE_INVALID_QUESTION");
  });

  // #765: 問い無しで始められる（ひな形を 1 回押すだけで始まる）。空・空白だけは空の問いとして持つ
  it.each([
    ["空", ""],
    ["空白だけ", "  \n "],
  ])("問いが %s でも始められ、問いは空で持つ", (_n, question) => {
    const s = openPoll(empty, { ...base, question })._unsafeUnwrap();
    expect(s.poll!.question).toBe("");
    expect(s.poll!.status).toBe("open");
  });

  it("問いは上限ちょうど（空白を落とした後）なら通る", () => {
    const question = ` ${"あ".repeat(MAX_QUESTION_LENGTH)} `;
    expect(openPoll(empty, { ...base, question }).isOk()).toBe(true);
  });

  it("文字数は UTF-16 の長さで数える（サロゲート対は 2）", () => {
    const question = "😀".repeat(MAX_QUESTION_LENGTH / 2 + 1);
    expect(codeOf(openPoll(empty, { ...base, question }))).toBe("VOTE_INVALID_QUESTION");
    expect(openPoll(empty, { ...base, question: "😀".repeat(MAX_QUESTION_LENGTH / 2) }).isOk()).toBe(true);
  });

  it.each([
    ["1 個", ["A"]],
    ["多すぎる", Array.from({ length: MAX_OPTIONS + 1 }, (_, i) => `o${i}`)],
    ["空の選択肢", ["A", ""]],
    ["空白だけの選択肢", ["A", "  "]],
    ["長すぎる選択肢", ["A", "a".repeat(MAX_OPTION_LENGTH + 1)]],
    ["同じ文", ["A", "A"]],
    ["空白を落とすと同じ文", ["A", " A "]],
  ])("選択肢が %s なら VOTE_INVALID_OPTIONS", (_n, options) => {
    expect(codeOf(openPoll(empty, { ...base, options }))).toBe("VOTE_INVALID_OPTIONS");
  });

  it("選択肢は上限の個数・上限の長さちょうどなら通る", () => {
    const options = Array.from({ length: MAX_OPTIONS }, (_, i) => `${i}`.padEnd(MAX_OPTION_LENGTH, "x"));
    expect(openPoll(empty, { ...base, options }).isOk()).toBe(true);
  });
});

describe("castVote", () => {
  it("票を入れると、昇順・重複なしで持つ", () => {
    const s = cast(opened(empty, { multiple: true }), "p-a", [2, 0]);
    expect(s.poll!.ballots.get("p-a")).toEqual([0, 2]);
  });

  it("入れ直すと前の票を置き換える", () => {
    let s = cast(opened(), "p-a", [0]);
    s = cast(s, "p-a", [1]);
    expect(s.poll!.ballots.get("p-a")).toEqual([1]);
  });

  it("同じ票を入れ直すと同じ参照を返す", () => {
    const s = cast(opened(empty, { multiple: true }), "p-a", [0, 2]);
    expect(castVote(s, { seq: 1, voterId: "p-a", choices: [2, 0] })._unsafeUnwrap()).toBe(s);
  });

  it("投票が無ければ VOTE_NO_POLL", () => {
    expect(codeOf(castVote(empty, { seq: 1, voterId: "p-a", choices: [0] }))).toBe("VOTE_NO_POLL");
  });

  it("seq が今の投票と違えば、状態を変えずに同じ参照を返す〈m4483〉", () => {
    const s = opened();
    const r = castVote(s, { seq: 99, voterId: "p-a", choices: [0] });
    expect(r._unsafeUnwrap()).toBe(s);
  });

  it("締め切った後は VOTE_CLOSED〈m4482〉", () => {
    const s = close(opened());
    expect(codeOf(castVote(s, { seq: 1, voterId: "p-a", choices: [0] }))).toBe("VOTE_CLOSED");
  });

  it("締め切った後でも、seq が違えば同じ参照を返す", () => {
    const s = close(opened());
    expect(castVote(s, { seq: 7, voterId: "p-a", choices: [0] })._unsafeUnwrap()).toBe(s);
  });

  it.each([
    ["単一で 0 個", false, []],
    ["単一で 2 個", false, [0, 1]],
    ["複数で 0 個", true, []],
    ["複数で重複", true, [0, 0]],
    ["範囲の外（負）", false, [-1]],
    ["範囲の外（個数以上）", false, [3]],
    ["範囲の外（複数の中）", true, [0, 3]],
    ["整数でない", false, [0.5]],
  ])("%s なら VOTE_INVALID_CHOICES", (_n, multiple, choices) => {
    const s = opened(empty, { multiple });
    expect(codeOf(castVote(s, { seq: 1, voterId: "p-a", choices }))).toBe("VOTE_INVALID_CHOICES");
  });

  it("複数選択は全部を選んでもよい", () => {
    const s = cast(opened(empty, { multiple: true }), "p-a", [0, 1, 2]);
    expect(s.poll!.ballots.get("p-a")).toEqual([0, 1, 2]);
  });
});

describe("closePoll", () => {
  it("在席の人と入れ終えたかを写し、status を closed にする", () => {
    let s = cast(opened(), "p-a", [0]);
    s = cast(s, "p-d", [1]);
    s = close(s);
    expect(s.poll!.status).toBe("closed");
    expect(s.poll!.closedSeats).toEqual([
      { id: "p-a", name: "名-あ", voted: true },
      { id: "p-b", name: "名-い", voted: false },
      { id: "p-c", name: "名-う", voted: false },
    ]);
  });

  it("匿名なら名前を写さない〈m4486〉", () => {
    const s = close(cast(opened(), "p-a", [0]));
    expect(s.poll!.closedNames).toBeUndefined();
    expect("closedNames" in s.poll!).toBe(false);
  });

  it("記名なら票を持つ人の名前を写す（在席でなくても名簿にいれば。seats の並び）", () => {
    let s = opened(empty, { visibility: "named" });
    s = cast(s, "p-d", [1]);
    s = cast(s, "p-a", [0]);
    s = cast(s, "p-ghost", [0]);
    s = close(s);
    expect([...s.poll!.closedNames!]).toEqual([
      ["p-a", "名-あ"],
      ["p-d", "名-え"],
    ]);
  });

  it("投票が無ければ VOTE_NO_POLL", () => {
    expect(codeOf(closePoll(empty, { seq: 1, seats }))).toBe("VOTE_NO_POLL");
  });

  // #573 の /code-review: 2 人がほぼ同時に開票すると、後の人に失敗の文が出ていた。開票は済んでいるので何もしない
  it("同じ投票をもう一度締め切ると、同じ参照を返す（失敗にしない・凍結した結果は変えない）", () => {
    const s = close(opened());
    const r = closePoll(s, { seq: 1, seats: [{ id: "p-z", name: "後から", present: true }] });
    expect(r.isOk()).toBe(true);
    expect(r._unsafeUnwrap()).toBe(s);
  });

  it("seq が違えば同じ参照を返す〈m4484〉", () => {
    const s = opened();
    expect(closePoll(s, { seq: 2, seats })._unsafeUnwrap()).toBe(s);
  });
});

describe("prune", () => {
  it("open の間、名簿に居ない人の票を落とす", () => {
    let s = cast(opened(), "p-a", [0]);
    s = cast(s, "p-b", [1]);
    const p = prune(s, new Set(["p-a"]));
    expect([...p.poll!.ballots.keys()]).toEqual(["p-a"]);
  });

  it("何も落ちなければ同じ参照", () => {
    const s = cast(opened(), "p-a", [0]);
    expect(prune(s, new Set(["p-a", "p-b"]))).toBe(s);
  });

  it("投票が無ければ同じ参照", () => {
    expect(prune(empty, new Set())).toBe(empty);
  });

  it("締め切った後は落とさない（結果を凍らせる）", () => {
    const s = close(cast(opened(), "p-a", [0]));
    expect(prune(s, new Set())).toBe(s);
  });
});
