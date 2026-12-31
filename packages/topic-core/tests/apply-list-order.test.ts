/**
 * 一覧を、渡された順と票数に並べ替える（#423）。票数をどう数えたかは知らない。
 */
import { describe, expect, it } from "vitest";
import {
  addToList,
  applyListOrder,
  editInList,
  INITIAL_TOPIC_STATE,
  moveInList,
  raiseFromList,
  removeFromList,
  startGeneration,
  type TopicState,
} from "../src/index.js";

const withTitles = (...titles: string[]): TopicState => addToList(INITIAL_TOPIC_STATE, titles).state;
const rows = (s: TopicState) => s.list.items.map((i) => [i.id, i.votes]);

type Ranked = Parameters<typeof applyListOrder>[1];
const apply = (s: TopicState, r: Ranked): TopicState => applyListOrder(s, r).state;

/** A(t-1)・B(t-2)・C(t-3) を、B 3 票・C 1 票・A 0 票の順に戻す */
const ranked: Ranked = [
  { id: "t-2", title: "B", votes: 3 },
  { id: "t-3", title: "C", votes: 1 },
  { id: "t-1", title: "A", votes: 0 },
];

describe("順番を一覧へ戻す", () => {
  it("渡された順に並べて票数を付ける。0 票の話題も残る", () => {
    const s = apply(withTitles("A", "B", "C"), ranked);

    expect(rows(s)).toEqual([
      ["t-2", 3],
      ["t-3", 1],
      ["t-1", 0],
    ]);
  });

  it("後から足した話題は末尾に今の順で残り、票数は付かない", () => {
    const s = apply(withTitles("A", "B", "C", "D", "E"), ranked);

    expect(rows(s)).toEqual([
      ["t-2", 3],
      ["t-3", 1],
      ["t-1", 0],
      ["t-4", null],
      ["t-5", null],
    ]);
  });

  it("消えた話題は飛ばし、渡された順の何番目が結べなかったかを返す", () => {
    const { state, unmatched } = applyListOrder(removeFromList(withTitles("A", "B", "C"), "t-2"), ranked);

    expect(rows(state)).toEqual([
      ["t-3", 1],
      ["t-1", 0],
    ]);
    expect(unmatched).toEqual([0]);
  });

  it("全部結べれば、結べなかった番号は空", () => {
    expect(applyListOrder(withTitles("A", "B", "C"), ranked).unmatched).toEqual([]);
  });

  it("番号の話題が無ければ、同じ題の話題に結ぶ（消して元に戻すと番号が替わる）", () => {
    const readded = addToList(removeFromList(withTitles("A", "B", "C"), "t-2"), ["B"]).state;

    const { state, unmatched } = applyListOrder(readded, ranked);

    expect(rows(state)).toEqual([
      ["t-4", 3],
      ["t-3", 1],
      ["t-1", 0],
    ]);
    expect(unmatched).toEqual([]);
  });

  it("番号の無い候補（手で書いた）も、同じ題の話題があれば結ぶ", () => {
    const s = apply(withTitles("A", "B"), [
      { id: null, title: "B", votes: 2 },
      { id: "t-1", title: "A", votes: 1 },
    ]);

    expect(rows(s)).toEqual([
      ["t-2", 2],
      ["t-1", 1],
    ]);
  });

  it("番号で結ぶ話題は、順が後でも、題で別の候補に取られない", () => {
    // 先頭の候補は題が「A」だが、t-1 は後ろの候補の番号（題は直した後）
    const s = editInList(withTitles("A", "B"), "t-1", "A の直し", "A")._unsafeUnwrap();
    const renamed = editInList(s, "t-2", "A", "B")._unsafeUnwrap();

    const { state, unmatched } = applyListOrder(renamed, [
      { id: null, title: "A の直し", votes: 3 },
      { id: "t-1", title: "A", votes: 1 },
    ]);

    expect(rows(state)).toEqual([
      ["t-1", 1],
      ["t-2", null],
    ]);
    expect(unmatched).toEqual([0]);
  });

  it("題を直した話題は id で結ぶ", () => {
    const edited = editInList(withTitles("A", "B", "C"), "t-2", "直した", "B")._unsafeUnwrap();

    expect(apply(edited, ranked).list.items[0]).toMatchObject({ id: "t-2", title: "直した", votes: 3 });
  });

  it("手で並べ替えた後にもう一度戻すと、また渡された順になる。前に付いた票数は付け替える", () => {
    const moved = moveInList(apply(withTitles("A", "B", "C"), ranked), "t-1", 0);
    const next = apply(moved, [{ id: "t-3", title: "C", votes: 5 }]);

    expect(rows(next)).toEqual([
      ["t-3", 5],
      ["t-1", null],
      ["t-2", null],
    ]);
  });

  it("「出した」の印・次の番号・場のお題・生成中の印には触れない", () => {
    const before = startGeneration(raiseFromList(withTitles("A", "B", "C"), "t-1"));

    const after = apply(before, ranked);

    expect(after.list.items.find((i) => i.id === "t-1")?.raised).toBe(true);
    expect(after.list.nextId).toBe(before.list.nextId);
    expect(after.topic).toBe(before.topic);
    expect(after.generating).toBe(true);
  });

  it("同じ順と票数なら同じ参照", () => {
    const s = apply(withTitles("A", "B", "C"), ranked);

    expect(apply(s, ranked)).toBe(s);
  });

  it("順が同じでも、票数が変われば変わる", () => {
    const s = apply(withTitles("A", "B", "C"), ranked);
    const next = apply(s, [{ id: "t-2", title: "B", votes: 4 }, ...ranked.slice(1)]);

    expect(next).not.toBe(s);
    expect(next.list.items[0]?.votes).toBe(4);
  });

  it("渡された話題が 1 つも残っていなければ、前に付いた票数も消さず同じ参照。全部が結べない", () => {
    const s = apply(withTitles("A", "B"), [{ id: "t-2", title: "B", votes: 2 }]);
    const gone: Ranked = [{ id: "t-9", title: "Z", votes: 1 }];

    expect(applyListOrder(s, gone)).toEqual({ state: s, unmatched: [0] });
    expect(apply(s, gone)).toBe(s);
    expect(applyListOrder(INITIAL_TOPIC_STATE, ranked)).toEqual({ state: INITIAL_TOPIC_STATE, unmatched: [0, 1, 2] });
  });

  it("同じ id が 2 回来ても、話題は増えない（先のほうを使う）", () => {
    const s = apply(withTitles("A", "B"), [
      { id: "t-2", title: "B", votes: 2 },
      { id: "t-2", title: "B", votes: 1 },
    ]);

    expect(rows(s)).toEqual([
      ["t-2", 2],
      ["t-1", null],
    ]);
  });
});
