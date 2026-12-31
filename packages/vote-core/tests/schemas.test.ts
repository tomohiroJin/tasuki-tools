import * as v from "valibot";
import { describe, expect, it } from "vitest";
import {
  MAX_DOT_OPTIONS,
  MAX_DOTS,
  MAX_OPTION_LENGTH,
  MAX_OPTIONS,
  MAX_QUESTION_LENGTH,
  VOTE_DOMAIN_ERROR_CODES,
  VOTE_ERROR_CODES,
  VoteCommandSchema,
  VoteErrorFrameSchema,
  VoteFrameSchema,
  castVote,
  closePoll,
  openPoll,
  toView,
} from "../src/index.js";
import { empty, opened, seats } from "./support/fixtures.js";

const ok = (schema: Parameters<typeof v.safeParse>[0], x: unknown) => v.safeParse(schema, x).success;

const open = (over: Record<string, unknown> = {}) => ({
  command: "vote.open",
  question: "どれ？",
  options: ["A", "B"],
  multiple: false,
  visibility: "anonymous",
  ...over,
});

describe("VoteCommandSchema", () => {
  it.each([
    ["始める", open()],
    ["始める（記名・複数）", open({ multiple: true, visibility: "named" })],
    ["問いは上限ちょうど", open({ question: "あ".repeat(MAX_QUESTION_LENGTH) })],
    ["選択肢は上限の個数・上限の長さ", open({ options: Array.from({ length: MAX_OPTIONS }, () => "a".repeat(MAX_OPTION_LENGTH)) })],
    // 空・個数の下限・重複はドメインが VOTE_INVALID_* で返す（理由を画面に出すため、境界では落とさない）
    ["空の問い（問い無しで始める）", open({ question: "" })],
    ["選択肢が 1 個（ドメインが拒む）", open({ options: ["A"] })],
    ["入れる", { command: "vote.cast", seq: 1, choices: [0] }],
    ["入れる（複数）", { command: "vote.cast", seq: 3, choices: [0, 9] }],
    ["入れる（空。ドメインが拒む）", { command: "vote.cast", seq: 1, choices: [] }],
    ["締め切る", { command: "vote.close", seq: 2 }],
    ["始める（持ち票・候補は上限の個数）", open({ dots: 3, options: Array.from({ length: MAX_DOT_OPTIONS }, (_, i) => `${i}`) })],
    // 型の条件（持ち票かどうか）で変わる上限と、dots の範囲はドメインが理由を付けて拒む
    ["持ち票でない 11 個（ドメインが拒む）", open({ options: Array.from({ length: MAX_OPTIONS + 1 }, (_, i) => `${i}`) })],
    ["dots が範囲の外（ドメインが拒む）", open({ dots: MAX_DOTS + 1 })],
    ["dots が小数（ドメインが拒む）", open({ dots: 1.5 })],
    ["持ち票を入れる（同じ添字の繰り返し）", { command: "vote.cast", seq: 1, choices: Array.from({ length: MAX_DOTS }, () => MAX_DOT_OPTIONS - 1) }],
  ])("通る: %s", (_n, x) => {
    expect(ok(VoteCommandSchema, x)).toBe(true);
  });

  it.each([
    ["余剰の項目（open）", open({ x: 1 })],
    ["参加者の名前を wire から受けない", open({ openedByName: "誰か" })],
    ["余剰の項目（cast）", { command: "vote.cast", seq: 1, choices: [0], voterId: "p-a" }],
    ["余剰の項目（close）", { command: "vote.close", seq: 1, x: 1 }],
    ["問いが長すぎる", open({ question: "あ".repeat(MAX_QUESTION_LENGTH + 1) })],
    ["問いが文字列でない", open({ question: 1 })],
    ["選択肢が多すぎる", open({ options: Array.from({ length: MAX_DOT_OPTIONS + 1 }, (_, i) => `${i}`) })],
    ["dots が数でない", open({ dots: "3" })],
    ["選択肢が長すぎる", open({ options: ["A", "a".repeat(MAX_OPTION_LENGTH + 1)] })],
    ["選択肢が文字列でない", open({ options: ["A", 2] })],
    ["選択肢が配列でない", open({ options: "A,B" })],
    ["multiple が無い", open({ multiple: undefined })],
    ["知らない見え方", open({ visibility: "secret" })],
    ["seq 0", { command: "vote.cast", seq: 0, choices: [0] }],
    ["seq 1.5", { command: "vote.close", seq: 1.5 }],
    ["seq が文字列", { command: "vote.close", seq: "1" }],
    ["choices が多すぎる", { command: "vote.cast", seq: 1, choices: Array.from({ length: MAX_DOTS + 1 }, () => 0) }],
    ["choices が負", { command: "vote.cast", seq: 1, choices: [-1] }],
    ["choices が上限の外", { command: "vote.cast", seq: 1, choices: [MAX_DOT_OPTIONS] }],
    ["choices が整数でない", { command: "vote.cast", seq: 1, choices: [0.5] }],
    ["choices が無い", { command: "vote.cast", seq: 1 }],
    ["知らないコマンド", { command: "vote.nope" }],
    ["他ツールのコマンド", { command: "checkin.reveal", seq: 1 }],
  ])("拒む: %s", (_n, x) => {
    expect(ok(VoteCommandSchema, x)).toBe(false);
  });

  it.each([
    ["options", open({ options: Array.from({ length: 100_000 }, () => 1) })],
    ["choices", { command: "vote.cast", seq: 1, choices: Array.from({ length: 100_000 }, () => "x") }],
  ])("巨大な配列（%s）は要素を調べる前に長さで落とす（要素が不正でも長さの問題だけが出る）", (_n, x) => {
    const r = v.safeParse(VoteCommandSchema, x);
    expect(r.success).toBe(false);
    expect(r.issues).toHaveLength(1);
    expect(r.issues![0]!.type).toBe("max_length");
  });
});

describe("VoteFrameSchema", () => {
  it("投票が無い・open・匿名の closed・記名の closed の写しを受ける", () => {
    let s = castVote(opened(), { seq: 1, voterId: "p-a", choices: [0] })._unsafeUnwrap();
    const frames = [toView(empty, "p-a", seats), toView(s, "p-a", seats)];
    s = closePoll(s, { seq: 1, seats })._unsafeUnwrap();
    frames.push(toView(s, "p-a", seats));
    let n = castVote(opened(empty, { visibility: "named" }), { seq: 1, voterId: "p-a", choices: [1] })._unsafeUnwrap();
    n = closePoll(n, { seq: 1, seats })._unsafeUnwrap();
    frames.push(toView(n, "p-a", seats));
    for (const state of frames) {
      expect(ok(VoteFrameSchema, JSON.parse(JSON.stringify({ type: "vote", state })))).toBe(true);
    }
  });

  it("持ち票の写しは dots と voters を読み落とさない", () => {
    const s = openPoll(empty, {
      question: "",
      options: ["A", "B"],
      multiple: false,
      visibility: "named",
      openedByName: "名",
      dots: 3,
    })._unsafeUnwrap();
    const voted = castVote(s, { seq: 1, voterId: "p-a", choices: [0, 0] })._unsafeUnwrap();
    const closed = closePoll(voted, { seq: 1, seats })._unsafeUnwrap();
    const parsed = v.parse(VoteFrameSchema, JSON.parse(JSON.stringify({ type: "vote", state: toView(closed, "p-a", seats) })));
    expect(parsed.state.poll!.dots).toBe(3);
    expect(parsed.state.poll!.result!.tallies[0]!.voters).toEqual([{ name: "名-あ", count: 2 }]);
  });

  it("知らない項目が足されても捨てない（非 strict）", () => {
    const state = { ...toView(opened(), "p-a", seats), extra: 1 };
    expect(ok(VoteFrameSchema, { type: "vote", state })).toBe(true);
  });

  it("形の違うフレームは拒む", () => {
    expect(ok(VoteFrameSchema, { type: "vote", state: { you: "p-a" } })).toBe(false);
    expect(ok(VoteFrameSchema, { type: "checkin", state: toView(empty, "p-a", seats) })).toBe(false);
  });
});

describe("VoteErrorFrameSchema・VOTE_ERROR_CODES", () => {
  it("接続の 6 つが先、ドメインのコードが後", () => {
    expect(VOTE_ERROR_CODES).toEqual([
      "INVALID_JSON",
      "INVALID_COMMAND",
      "NOT_IN_ROOM",
      "RATE_LIMITED",
      "MESSAGE_TOO_LARGE",
      "INTERNAL_ERROR",
      ...VOTE_DOMAIN_ERROR_CODES,
    ]);
  });

  it("知っているコードを受け、知らないコードを拒む", () => {
    expect(ok(VoteErrorFrameSchema, { type: "error", code: "VOTE_CLOSED", message: "m" })).toBe(true);
    expect(ok(VoteErrorFrameSchema, { type: "error", code: "CHECKIN_REVEALED", message: "m" })).toBe(false);
  });
});
