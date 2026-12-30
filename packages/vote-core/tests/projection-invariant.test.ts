/**
 * 性質テスト（#573・設計 §6）。
 *
 * (a) open の投影に、見ている人以外の票の中身が出ない（他人の票だけが違う 2 つの状態で、見ている人の投影が同じ）
 * (b) 匿名の closed の投影に `names` のキーがどこにも無い
 * (c) 締め切った後の castVote・prune・名前の変更で result が変わらない
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  castVote,
  MAX_DOTS,
  closePoll,
  openPoll,
  prune,
  toView,
  type SeatInput,
  type Visibility,
  type VoteState,
} from "../src/index.js";
import { empty } from "./support/fixtures.js";

const IDS = ["p-0", "p-1", "p-2", "p-3", "p-4"] as const;
const VIEWERS = [...IDS, "p-outsider"];

/** 投票の形: 選択肢の数・型・見え方・持ち票（持ち票のとき multiple は false） */
const shapeArb = fc
  .record({
    optionCount: fc.integer({ min: 2, max: 6 }),
    multiple: fc.boolean(),
    visibility: fc.constantFrom<Visibility>("anonymous", "named"),
    dots: fc.option(fc.integer({ min: 1, max: MAX_DOTS }), { nil: undefined }),
  })
  .map((shape) => (shape.dots === undefined ? shape : { ...shape, multiple: false }));
type Shape = { optionCount: number; multiple: boolean; visibility: Visibility; dots: number | undefined };

/** その形で正しい 1 票（単一は 1 つ、複数は 1 つ以上・重複なし、持ち票は 1〜dots 個・重複あり） */
const choicesArb = (shape: Shape): fc.Arbitrary<number[]> => {
  const index = fc.integer({ min: 0, max: shape.optionCount - 1 });
  if (shape.dots !== undefined) return fc.array(index, { minLength: 1, maxLength: shape.dots });
  return shape.multiple
    ? fc.uniqueArray(index, { minLength: 1, maxLength: shape.optionCount })
    : index.map((i) => [i]);
};

/** 人ごとの票（入れていない人は undefined） */
const ballotsArb = (shape: Shape): fc.Arbitrary<(number[] | undefined)[]> =>
  fc.array(fc.option(choicesArb(shape), { nil: undefined }), { minLength: IDS.length, maxLength: IDS.length });

const seatsArb: fc.Arbitrary<SeatInput[]> = fc
  .tuple(
    fc.array(fc.boolean(), { minLength: IDS.length, maxLength: IDS.length }),
    fc.array(fc.string({ minLength: 1, maxLength: 6 }), { minLength: IDS.length, maxLength: IDS.length }),
  )
  .map(([present, names]) => IDS.map((id, i) => ({ id, name: names[i]!, present: present[i]! })));

const open = (shape: Shape): VoteState =>
  openPoll(empty, {
    question: "問い",
    options: Array.from({ length: shape.optionCount }, (_, i) => `選択肢${i}`),
    multiple: shape.multiple,
    visibility: shape.visibility,
    openedByName: "始めた人",
    dots: shape.dots,
  })._unsafeUnwrap();

const withBallots = (s: VoteState, ballots: readonly (number[] | undefined)[]): VoteState =>
  ballots.reduce<VoteState>(
    (acc, choices, i) =>
      choices === undefined ? acc : castVote(acc, { seq: 1, voterId: IDS[i]!, choices })._unsafeUnwrap(),
    s,
  );

/** オブジェクトのどこかに `key` のキーがあるか */
const hasKeyDeep = (node: unknown, key: string): boolean => {
  if (Array.isArray(node)) return node.some((x) => hasKeyDeep(x, key));
  if (node !== null && typeof node === "object") {
    return Object.entries(node).some(([k, v]) => k === key || hasKeyDeep(v, key));
  }
  return false;
};

describe("性質 (a): open の投影に、見ている人以外の票の中身が出ない〈m4480〉", () => {
  it("見ている人の票と在席の有無が同じで、他人の票だけが違う 2 つの状態の投影が JSON で同じ", () => {
    fc.assert(
      fc.property(
        shapeArb.chain((shape) => fc.tuple(fc.constant(shape), ballotsArb(shape), ballotsArb(shape))),
        seatsArb,
        fc.constantFrom(...VIEWERS),
        ([shape, mine, theirs], seats, viewer) => {
          // theirs の「入れたか」を mine に合わせ、票の中身だけを変える（入れたかは見えてよい）
          const others = theirs.map((c, i) => {
            if (IDS[i] === viewer) return mine[i];
            if (mine[i] === undefined) return undefined;
            return c ?? mine[i];
          });
          const a = toView(withBallots(open(shape), mine), viewer, seats);
          const b = toView(withBallots(open(shape), others), viewer, seats);
          expect(JSON.stringify(b)).toBe(JSON.stringify(a));
        },
      ),
      { numRuns: 300 },
    );
  });
});

describe("性質 (b): 匿名の closed の投影に names のキーが無い〈m4481〉", () => {
  it("どの票・どの在席・どの受け手でも、投影のどこにも names のキーが無い", () => {
    fc.assert(
      fc.property(
        shapeArb
          .map((s) => ({ ...s, visibility: "anonymous" as const }))
          .chain((shape) => fc.tuple(fc.constant(shape), ballotsArb(shape))),
        seatsArb,
        fc.constantFrom(...VIEWERS),
        ([shape, ballots], seats, viewer) => {
          const s = closePoll(withBallots(open(shape), ballots), { seq: 1, seats })._unsafeUnwrap();
          const v = toView(s, viewer, seats);
          expect(v.poll!.result).toBeDefined();
          expect(hasKeyDeep(v, "names")).toBe(false);
          // voters は在席の一覧の名でもあるので、結果の中だけを見る
          expect(hasKeyDeep(v.poll!.result, "voters")).toBe(false);
        },
      ),
      { numRuns: 300 },
    );
  });
});

describe("性質 (c): 締め切った後に入れ直し・退出・改名をしても result が変わらない〈m4482・m4485・m4489〉", () => {
  it("castVote・prune・seats を変えた toView の後も、どの受け手の result も voters も同じ", () => {
    fc.assert(
      fc.property(
        shapeArb.chain((shape) =>
          fc.tuple(fc.constant(shape), ballotsArb(shape), fc.array(fc.tuple(fc.constantFrom(...IDS), choicesArb(shape)))),
        ),
        seatsArb,
        seatsArb,
        fc.subarray([...IDS]),
        fc.constantFrom(...VIEWERS),
        ([shape, ballots, recasts], seatsAtClose, seatsLater, kept, viewer) => {
          const closed = closePoll(withBallots(open(shape), ballots), { seq: 1, seats: seatsAtClose })._unsafeUnwrap();
          const before = toView(closed, viewer, seatsAtClose).poll!;
          let after = closed;
          for (const [voterId, choices] of recasts) {
            const r = castVote(after, { seq: 1, voterId, choices });
            if (r.isOk()) after = r.value;
          }
          after = prune(after, new Set(kept));
          const later = toView(after, viewer, seatsLater).poll!;
          expect(later.result).toEqual(before.result);
          expect(later.voters).toEqual(before.voters);
          expect(later.yourChoices).toEqual(before.yourChoices);
        },
      ),
      { numRuns: 300 },
    );
  });
});
