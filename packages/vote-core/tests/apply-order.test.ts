/**
 * 候補の鍵と、順番を戻すための読み出し（#423・設計 §7）。
 * 鍵は不透明な綴りで、vote-core は何を指すかを知らない。
 */
import { describe, expect, it } from "vitest";
import {
  MAX_OPTION_KEY_LENGTH,
  VoteCommandSchema,
  VoteFrameSchema,
  castVote,
  closePoll,
  markApplied,
  openPoll,
  pollToApply,
  rankedOptions,
  toView,
  type VoteState,
} from "../src/index.js";
import * as v from "valibot";
import { empty, opened, seats } from "./support/fixtures.js";

const base = {
  question: "どれ？",
  options: ["A", "B", "C", "D"],
  multiple: false,
  visibility: "anonymous" as const,
  openedByName: "名-あ",
  dots: 3,
};

const KEYS = ["k-1", null, "k-3", "k-4"] as const;

const openWith = (optionKeys: readonly (string | null)[] | undefined, kind: "dots" | "plain" = "dots") =>
  openPoll(empty, { ...base, dots: kind === "dots" ? 3 : undefined, optionKeys });

const keyed = (keys: readonly (string | null)[] = KEYS): VoteState => openWith(keys)._unsafeUnwrap();

const cast = (s: VoteState, voterId: string, choices: number[]): VoteState =>
  castVote(s, { seq: s.poll!.seq, voterId, choices })._unsafeUnwrap();

const close = (s: VoteState): VoteState => closePoll(s, { seq: s.poll!.seq, seats })._unsafeUnwrap();

const codeOf = (r: ReturnType<typeof openWith>): string | null => (r.isErr() ? r.error.code : null);

describe("候補の鍵", () => {
  it("覚える。鍵を付けなければキーを持たない", () => {
    expect(keyed().poll!.optionKeys).toEqual(KEYS);
    expect("optionKeys" in opened().poll!).toBe(false);
  });

  it("null は何度重なってもよい", () => {
    expect(openWith([null, null, null, null]).isOk()).toBe(true);
  });

  it.each([
    ["1 字", "k"],
    ["上限の長さ", "k".repeat(MAX_OPTION_KEY_LENGTH)],
  ])("%s の鍵は通る", (_n, key) => {
    expect(openWith([key, null, null, null]).isOk()).toBe(true);
  });

  it.each([
    ["候補より 1 つ少ない", ["a", "b", "c"]],
    ["候補より 1 つ多い", ["a", "b", "c", "d", "e"]],
    ["同じ鍵が 2 つ", ["a", null, "a", null]],
    ["空文字", ["", null, null, null]],
    ["上限の次の長さ", ["k".repeat(MAX_OPTION_KEY_LENGTH + 1), null, null, null]],
  ])("%s なら VOTE_INVALID_OPTION_KEYS", (_n, keys) => {
    expect(codeOf(openWith(keys))).toBe("VOTE_INVALID_OPTION_KEYS");
  });

  it("持ち票でない投票に鍵が付いても受けて覚える", () => {
    expect(openWith(KEYS, "plain")._unsafeUnwrap().poll!.optionKeys).toEqual(KEYS);
  });

  it("投票中の写しにも締め切った写しにも、鍵そのものは載らない", () => {
    const open = cast(keyed(), "p-a", [0]);
    for (const s of [open, close(open)]) {
      expect(JSON.stringify(toView(s, "p-a", seats))).not.toContain("k-1");
    }
  });
});

describe("戻す順を読む", () => {
  it("締め切った投票の候補を、番号・鍵・字・票数つきで票の多い順に返す。同数は候補の順で、鍵の無い候補も 0 票も返す", () => {
    const s = close(cast(cast(keyed(), "p-a", [1, 1, 3]), "p-b", [3, 1, 2]));

    expect(rankedOptions(s.poll!)).toEqual([
      { index: 1, key: null, title: "B", count: 3 },
      { index: 3, key: "k-4", title: "D", count: 2 },
      { index: 2, key: "k-3", title: "C", count: 1 },
      { index: 0, key: "k-1", title: "A", count: 0 },
    ]);
  });

  it("投票中は空", () => {
    expect(rankedOptions(cast(keyed(), "p-a", [0]).poll!)).toEqual([]);
  });

  it("鍵の無い投票は、鍵が null", () => {
    expect(rankedOptions(close(openWith(undefined)._unsafeUnwrap()).poll!).map((o) => o.key)).toEqual([null, null, null, null]);
  });
});

describe("戻せるか（canApply）と戻した印（applied）", () => {
  const viewOf = (s: VoteState) => toView(s, "p-a", seats).poll!;

  it("締め切った持ち票の投票で鍵があるときだけ、canApply を載せる。戻す前の applied は偽", () => {
    expect(viewOf(close(keyed()))).toMatchObject({ canApply: true, applied: false });
  });

  it.each([
    ["投票中", keyed()],
    ["持ち票でない", close(openWith(KEYS, "plain")._unsafeUnwrap())],
    ["鍵が無い", close(openWith(undefined)._unsafeUnwrap())],
    ["鍵がすべて null", close(keyed([null, null, null, null]))],
  ])("%s なら canApply も applied もキーごと無い", (_n, s) => {
    expect("canApply" in viewOf(s)).toBe(false);
    expect("applied" in viewOf(s)).toBe(false);
  });

  it("戻すと applied が真になり、結べなかった候補の番号が載る。もう一度同じ結果で戻しても同じ参照", () => {
    const closed = close(keyed());
    const applied = markApplied(closed, 1, [2, 0]);

    expect(viewOf(applied)).toMatchObject({ applied: true, skipped: [2, 0] });
    expect(markApplied(applied, 1, [2, 0])).toBe(applied);
  });

  it("全部結べれば skipped は空の並び。戻す前は skipped のキーごと無い", () => {
    const closed = close(keyed());

    expect(viewOf(markApplied(closed, 1, [])).skipped).toEqual([]);
    expect("skipped" in viewOf(closed)).toBe(false);
  });

  it.each([
    ["増えた", [0, 2]],
    ["並びが替わった", [2, 1]],
    ["無くなった", []],
  ])("もう一度戻して結果が%sら、置き換える（別の参照）", (_n, next) => {
    const applied = markApplied(close(keyed()), 1, [1, 2]);
    const again = markApplied(applied, 1, next);

    expect(again).not.toBe(applied);
    expect(viewOf(again).skipped).toEqual(next);
  });

  it("番号が違う・投票が無いなら、同じ参照", () => {
    const closed = close(keyed());
    expect(markApplied(closed, 2, [])).toBe(closed);
    expect(markApplied(empty, 1, [])).toBe(empty);
  });

  it("新しい投票を始めると applied は偽に戻る", () => {
    const applied = markApplied(close(keyed()), 1, [0]);
    const next = close(openPoll(applied, { ...base, optionKeys: KEYS })._unsafeUnwrap());

    expect(viewOf(next).applied).toBe(false);
  });

  it("最初の状態は、まだ何も戻していない", () => {
    expect(empty.appliedSeq).toBeNull();
  });
});

describe("順を戻してよい投票を選ぶ（pollToApply）", () => {
  const pick = (s: VoteState, seq: number) => {
    const r = pollToApply(s, seq);
    return r.isErr() ? r.error.code : r.value;
  };

  it("締め切った持ち票で鍵のある投票を返す。番号が違えば null（何もしない）", () => {
    const closed = close(keyed());
    expect(pick(closed, 1)).toBe(closed.poll);
    expect(pick(closed, 2)).toBeNull();
  });

  it("投票が無ければ VOTE_NO_POLL、戻せない投票は VOTE_CANNOT_APPLY", () => {
    expect(pick(empty, 1)).toBe("VOTE_NO_POLL");
    expect(pick(keyed(), 1)).toBe("VOTE_CANNOT_APPLY");
  });
});

describe("wire", () => {
  const open = {
    command: "vote.open",
    question: "",
    options: ["A", "B"],
    multiple: false,
    visibility: "anonymous",
    dots: 3,
  };
  const parse = (input: unknown) => v.safeParse(VoteCommandSchema, input).success;

  it("vote.open は optionKeys を省いても付けても受ける", () => {
    expect(parse(open)).toBe(true);
    expect(parse({ ...open, optionKeys: ["t-1", null] })).toBe(true);
  });

  it("長すぎる鍵と、綴りでも null でもない鍵は境界で落とす", () => {
    expect(parse({ ...open, optionKeys: ["k".repeat(MAX_OPTION_KEY_LENGTH + 1), null] })).toBe(false);
    expect(parse({ ...open, optionKeys: [1, null] })).toBe(false);
  });

  it("vote.applyOrder は seq だけを受ける", () => {
    expect(parse({ command: "vote.applyOrder", seq: 1 })).toBe(true);
    expect(parse({ command: "vote.applyOrder" })).toBe(false);
    expect(parse({ command: "vote.applyOrder", seq: 1, order: ["t-1"] })).toBe(false);
  });

  const frameOf = (s: VoteState) => ({ type: "vote", state: toView(s, "p-a", seats) });

  it("受けるフレームは canApply・applied を落とさずに読み、無くても読める", () => {
    const withFlags = v.parse(VoteFrameSchema, frameOf(close(keyed())));
    expect(withFlags.state.poll).toMatchObject({ canApply: true, applied: false });
    const after = v.parse(VoteFrameSchema, frameOf(markApplied(close(keyed()), 1, [3])));
    expect(after.state.poll).toMatchObject({ applied: true, skipped: [3] });
    const without = v.parse(VoteFrameSchema, frameOf(close(openWith(undefined)._unsafeUnwrap())));
    expect(without.state.poll?.canApply).toBeUndefined();
  });
});
