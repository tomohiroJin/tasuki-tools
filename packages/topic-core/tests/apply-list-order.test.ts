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

/** A(t-1)・B(t-2)・C(t-3) を、B 3 票・C 1 票・A 0 票の順に戻す */
const ranked = [
  { id: "t-2", votes: 3 },
  { id: "t-3", votes: 1 },
  { id: "t-1", votes: 0 },
];

describe("順番を一覧へ戻す", () => {
  it("渡された順に並べて票数を付ける。0 票の話題も残る", () => {
    const s = applyListOrder(withTitles("A", "B", "C"), ranked);

    expect(rows(s)).toEqual([
      ["t-2", 3],
      ["t-3", 1],
      ["t-1", 0],
    ]);
  });

  it("後から足した話題は末尾に今の順で残り、票数は付かない", () => {
    const s = applyListOrder(withTitles("A", "B", "C", "D", "E"), ranked);

    expect(rows(s)).toEqual([
      ["t-2", 3],
      ["t-3", 1],
      ["t-1", 0],
      ["t-4", null],
      ["t-5", null],
    ]);
  });

  it("消えた話題は飛ばす", () => {
    const s = applyListOrder(removeFromList(withTitles("A", "B", "C"), "t-2"), ranked);

    expect(rows(s)).toEqual([
      ["t-3", 1],
      ["t-1", 0],
    ]);
  });

  it("題を直した話題は id で結ぶ", () => {
    const edited = editInList(withTitles("A", "B", "C"), "t-2", "直した", "B")._unsafeUnwrap();

    expect(applyListOrder(edited, ranked).list.items[0]).toMatchObject({ id: "t-2", title: "直した", votes: 3 });
  });

  it("手で並べ替えた後にもう一度戻すと、また渡された順になる。前に付いた票数は付け替える", () => {
    const moved = moveInList(applyListOrder(withTitles("A", "B", "C"), ranked), "t-1", 0);
    const next = applyListOrder(moved, [{ id: "t-3", votes: 5 }]);

    expect(rows(next)).toEqual([
      ["t-3", 5],
      ["t-1", null],
      ["t-2", null],
    ]);
  });

  it("「出した」の印・次の番号・場のお題・生成中の印には触れない", () => {
    const before = startGeneration(raiseFromList(withTitles("A", "B", "C"), "t-1"));

    const after = applyListOrder(before, ranked);

    expect(after.list.items.find((i) => i.id === "t-1")?.raised).toBe(true);
    expect(after.list.nextId).toBe(before.list.nextId);
    expect(after.topic).toBe(before.topic);
    expect(after.generating).toBe(true);
  });

  it("同じ順と票数なら同じ参照", () => {
    const s = applyListOrder(withTitles("A", "B", "C"), ranked);

    expect(applyListOrder(s, ranked)).toBe(s);
  });

  it("順が同じでも、票数が変われば変わる", () => {
    const s = applyListOrder(withTitles("A", "B", "C"), ranked);
    const next = applyListOrder(s, [{ id: "t-2", votes: 4 }, ...ranked.slice(1)]);

    expect(next).not.toBe(s);
    expect(next.list.items[0]?.votes).toBe(4);
  });

  it("渡された話題が 1 つも残っていなければ、前に付いた票数も消さず同じ参照", () => {
    const s = applyListOrder(withTitles("A", "B"), [{ id: "t-2", votes: 2 }]);

    expect(applyListOrder(s, [{ id: "t-9", votes: 1 }])).toBe(s);
    expect(applyListOrder(INITIAL_TOPIC_STATE, ranked)).toBe(INITIAL_TOPIC_STATE);
  });

  it("同じ id が 2 回来ても、話題は増えない（先のほうを使う）", () => {
    const s = applyListOrder(withTitles("A", "B"), [
      { id: "t-2", votes: 2 },
      { id: "t-2", votes: 1 },
    ]);

    expect(rows(s)).toEqual([
      ["t-2", 2],
      ["t-1", null],
    ]);
  });
});
