/**
 * お題の一覧の規則（#448）。
 */
import { describe, expect, it } from "vitest";
import {
  addToList, checkListTitle, clearList, clearTopic, editInList, INITIAL_TOPIC_STATE, MAX_LIST_ITEMS,
  MAX_LIST_TITLE, moveInList, raiseFromList, removeFromList, setManualTopic, settleWithAi, splitListLines,
  isOnStage, topicListRejectMessageFor, type TopicState,
} from "../src/index.js";

/** 題を足した状態を作る。 */
function withTitles(...titles: string[]): TopicState {
  return addToList(INITIAL_TOPIC_STATE, titles).state;
}
const titlesOf = (s: TopicState): string[] => s.list.items.map((i) => i.title);
const idsOf = (s: TopicState): string[] => s.list.items.map((i) => i.id);
const numbered = (n: number): string[] => Array.from({ length: n }, (_, i) => `話題 ${i + 1}`);

describe("一覧に足す", () => {
  it("足すと末尾に並び、番号は t-1・t-2 で、票数は無い", () => {
    const s = withTitles("A", "B");
    expect(s.list.items).toEqual([
      { id: "t-1", title: "A", votes: null, raised: false },
      { id: "t-2", title: "B", votes: null, raised: false },
    ]);
  });

  it("消した後に足しても、番号を使い回さない", () => {
    const s = addToList(removeFromList(withTitles("A", "B"), "t-2"), ["C"]).state;
    expect(idsOf(s)).toEqual(["t-1", "t-3"]);
  });

  it("全部消しても、番号は戻らない", () => {
    const s = addToList(clearList(withTitles("A", "B"), ["t-1", "t-2"]), ["C"]).state;
    expect(idsOf(s)).toEqual(["t-3"]);
  });

  it("前後の空白は落として保つ", () => {
    expect(titlesOf(withTitles("  A  "))).toEqual(["A"]);
  });

  it("40 字は通り、41 字は too-long", () => {
    const ok = "あ".repeat(MAX_LIST_TITLE);
    const long = `${ok}あ`;
    const r = addToList(INITIAL_TOPIC_STATE, [ok, long]);
    expect(titlesOf(r.state)).toEqual([ok]);
    expect(r.rejected).toEqual([{ title: long, reason: "too-long" }]);
  });

  it("空白だけは blank", () => {
    expect(addToList(INITIAL_TOPIC_STATE, [" 　\t "]).rejected).toEqual([{ title: "", reason: "blank" }]);
  });

  it.each(["a\tb", "a\u0000b", "a\u007fb", "a\nb"])("制御文字を含む題（%j）は control", (title) => {
    expect(addToList(INITIAL_TOPIC_STATE, [title]).rejected.map((x) => x.reason)).toEqual(["control"]);
  });

  it("前後の空白だけ違う題は duplicate", () => {
    expect(addToList(withTitles("A"), [" A "]).rejected).toEqual([{ title: "A", reason: "duplicate" }]);
  });

  it("同じ依頼の中の重複は、2 行目が duplicate", () => {
    const r = addToList(INITIAL_TOPIC_STATE, ["A", "A"]);
    expect(titlesOf(r.state)).toEqual(["A"]);
    expect(r.rejected).toEqual([{ title: "A", reason: "duplicate" }]);
  });

  it("29 件ある所へ 3 行足すと 1 件入り、残り 2 行が full で返る", () => {
    const s = withTitles(...numbered(MAX_LIST_ITEMS - 1));
    const r = addToList(s, ["X", "Y", "Z"]);
    expect(r.state.list.items).toHaveLength(MAX_LIST_ITEMS);
    expect(titlesOf(r.state).at(-1)).toBe("X");
    expect(r.rejected).toEqual([{ title: "Y", reason: "full" }, { title: "Z", reason: "full" }]);
  });

  it("1 件も入らなければ、同じ参照を返す", () => {
    const s = withTitles("A");
    expect(addToList(s, ["A"]).state).toBe(s);
  });

  it("題の検査は、いまの一覧を見て 1 件ずつ決める", () => {
    const list = withTitles("A").list;
    expect(checkListTitle(list, " B ")._unsafeUnwrap()).toBe("B");
    expect(checkListTitle(list, "A")._unsafeUnwrapErr()).toBe("duplicate");
    expect(checkListTitle(list, "A", "t-1")._unsafeUnwrap()).toBe("A");
  });
});

describe("一覧を直す", () => {
  it("自分と同じ題は許し、同じ参照を返す", () => {
    const s = withTitles("A", "B");
    expect(editInList(s, "t-1", " A ", "A")._unsafeUnwrap()).toBe(s);
  });

  it("ほかと同じ題は拒む", () => {
    expect(editInList(withTitles("A", "B"), "t-1", "B", "A")._unsafeUnwrapErr()).toBe("duplicate");
  });

  it("直しても票数は残す", () => {
    const base = withTitles("A");
    const s: TopicState = { ...base, list: { ...base.list, items: [{ id: "t-1", title: "A", votes: 3, raised: true }] } };
    expect(editInList(s, "t-1", "A2", "A")._unsafeUnwrap().list.items).toEqual([{ id: "t-1", title: "A2", votes: 3, raised: true }]);
  });

  it("30 件あっても直せる", () => {
    const s = withTitles(...numbered(MAX_LIST_ITEMS));
    expect(editInList(s, "t-1", "直した", "話題 1")._unsafeUnwrap().list.items[0]?.title).toBe("直した");
  });

  it("無い id は、誤りの題でも何もしない", () => {
    const s = withTitles("A");
    expect(editInList(s, "t-9", "", "A")._unsafeUnwrap()).toBe(s);
  });
});

describe("一覧を消す・並べ替える", () => {
  it("消すと残りが詰まり、無い id は同じ参照", () => {
    const s = withTitles("A", "B");
    expect(titlesOf(removeFromList(s, "t-1"))).toEqual(["B"]);
    expect(removeFromList(s, "t-9")).toBe(s);
  });

  it("全部消すは、渡した話題だけを消す（同時に足された話題は残る）。1 つも無ければ同じ参照", () => {
    const s = withTitles("A", "B", "C");
    expect(titlesOf(clearList(s, ["t-1", "t-2"]))).toEqual(["C"]);
    expect(clearList(s, ["t-9"])).toBe(s);
  });

  it("指定の位置へ動かす", () => {
    expect(titlesOf(moveInList(withTitles("A", "B", "C"), "t-1", 1))).toEqual(["B", "A", "C"]);
    expect(titlesOf(moveInList(withTitles("A", "B", "C"), "t-3", 0))).toEqual(["C", "A", "B"]);
  });

  it("範囲の外の位置は端に丸める", () => {
    expect(titlesOf(moveInList(withTitles("A", "B", "C"), "t-1", 99))).toEqual(["B", "C", "A"]);
    expect(titlesOf(moveInList(withTitles("A", "B", "C"), "t-3", -5))).toEqual(["C", "A", "B"]);
  });

  it("動かないとき・id が無いときは同じ参照", () => {
    const s = withTitles("A", "B");
    expect(moveInList(s, "t-1", -1)).toBe(s);
    expect(moveInList(s, "t-2", 5)).toBe(s);
    expect(moveInList(s, "t-9", 0)).toBe(s);
  });
});

describe("一覧といまのお題", () => {
  it("掲げると題を写して本文は空・手入力になり、話題に「出した」が付く", () => {
    const s: TopicState = { ...withTitles("A"), generating: true, degraded: true };
    const next = raiseFromList(s, "t-1");
    expect(next.topic).toEqual({ title: "A", body: "", source: "manual" });
    expect(next.generating).toBe(false);
    expect(next.degraded).toBe(false);
    expect(next.list.items).toEqual([{ id: "t-1", title: "A", votes: null, raised: true }]);
    expect(next.list.nextId).toBe(s.list.nextId);
  });

  it("場に出ている話題をもう一度掲げても、本文と生成の帳簿は残る", () => {
    const raised = raiseFromList(withTitles("A"), "t-1");
    const s: TopicState = { ...raised, topic: { title: "A", body: "本文", source: "manual" }, generating: true };
    expect(raiseFromList(s, "t-1")).toBe(s);
  });

  it("題が同じお題が場にあれば、本文を残して「出した」だけを付ける", () => {
    const s = setManualTopic(withTitles("A"), { title: "A", body: "本文" });
    const next = raiseFromList(s, "t-1");
    expect(next.topic).toBe(s.topic);
    expect(next.list.items[0]?.raised).toBe(true);
  });

  it("無い id を掲げても同じ参照", () => {
    const s = withTitles("A");
    expect(raiseFromList(s, "t-9")).toBe(s);
  });

  it("いまのお題の遷移は一覧を変えない", () => {
    const s = withTitles("A");
    expect(setManualTopic(s, { title: "t", body: "" }).list).toBe(s.list);
    expect(clearTopic(s).list).toBe(s.list);
    expect(settleWithAi(s, { title: "t", body: "", source: "ai" }).list).toBe(s.list);
  });
});

describe("貼り付けた行を分ける", () => {
  it("改行で分け、空行を捨て、前後の空白を落とす", () => {
    expect(splitListLines("a\r\n\r\n  b \n")).toEqual(["a", "b"]);
  });

  it("CR だけの改行と、行末のタブも分ける", () => {
    expect(splitListLines("a\rb\t\r\nc")).toEqual(["a", "b", "c"]);
  });

  it("行の中のタブは、空白 1 つに置き換える", () => {
    expect(splitListLines("a\tb")).toEqual(["a b"]);
  });

  it("2 行以上なら、行頭の箇条書きの印を 1 つ落とす", () => {
    expect(splitListLines("・a\n• b\n- c\n* d\n1. e\n2) f\n・・g\n10. h\n12) i")).toEqual(
      ["a", "b", "c", "d", "e", "f", "・g", "h", "i"],
    );
  });

  it("1 行だけなら、印は落とさない", () => {
    expect(splitListLines("1. a\n\n")).toEqual(["1. a"]);
    expect(splitListLines("- a")).toEqual(["- a"]);
    expect(splitListLines("・a")).toEqual(["・a"]);
  });

  it("印のように見えても、後ろに空白が無ければ落とさない", () => {
    expect(splitListLines("3.5 の話\n-1 の扱い\n*強調*\n2)案")).toEqual(["3.5 の話", "-1 の扱い", "*強調*", "2)案"]);
  });

  it("印だけの行は捨てる", () => {
    expect(splitListLines("・\n・a")).toEqual(["a"]);
  });
});

describe("足せない理由の文", () => {
  it("理由ごとに別の文で、上限の数を含む", () => {
    const reasons = ["blank", "too-long", "control", "duplicate", "full"] as const;
    const messages = reasons.map(topicListRejectMessageFor);
    expect(new Set(messages).size).toBe(reasons.length);
    expect(topicListRejectMessageFor("too-long")).toContain(String(MAX_LIST_TITLE));
    expect(topicListRejectMessageFor("full")).toContain(String(MAX_LIST_ITEMS));
  });
});

describe("出した話題と、場に出ている話題", () => {
  it("掲げた話題だけに「出した」が付き、次を掲げても、並べ替えても、直しても残る", () => {
    let s = raiseFromList(withTitles("A", "B", "C"), "t-1");
    s = raiseFromList(s, "t-2");
    s = moveInList(s, "t-1", 2);
    s = editInList(s, "t-1", "A2", "A")._unsafeUnwrap();
    expect(s.list.items.map((i) => [i.title, i.raised])).toEqual([["B", true], ["C", false], ["A2", true]]);
  });

  it("場に出ているかは、場のお題の題と話題の題が同じかで決まる", () => {
    expect(isOnStage({ title: "A" }, { title: "A" })).toBe(true);
    expect(isOnStage({ title: "A2" }, { title: "A" })).toBe(false);
    expect(isOnStage(null, { title: "A" })).toBe(false);
  });
});

describe("直し始めた時の題", () => {
  it("今の題が from と違えば、直さず changed", () => {
    const s = editInList(withTitles("A"), "t-1", "先に直した", "A")._unsafeUnwrap();
    expect(editInList(s, "t-1", "後から直した", "A")._unsafeUnwrapErr()).toBe("changed");
  });

  it("from を今の題にすれば、上書きできる", () => {
    const s = editInList(withTitles("A"), "t-1", "先に直した", "A")._unsafeUnwrap();
    expect(titlesOf(editInList(s, "t-1", "後から直した", "先に直した")._unsafeUnwrap())).toEqual(["後から直した"]);
  });

  it("今の題がもう送った題と同じなら、from が古くても直せたものとして扱う", () => {
    const s = editInList(withTitles("A"), "t-1", "B", "A")._unsafeUnwrap();
    expect(editInList(s, "t-1", "B", "A")._unsafeUnwrap()).toBe(s);
  });

  it("場に出ている話題を直すと、場のお題の題も変わり、本文と生成の帳簿は残る", () => {
    const raised = raiseFromList(withTitles("A"), "t-1");
    const s: TopicState = { ...raised, topic: { title: "A", body: "本文", source: "manual" }, generating: true };
    const next = editInList(s, "t-1", "A2", "A")._unsafeUnwrap();
    expect(next.topic).toEqual({ title: "A2", body: "本文", source: "manual" });
    expect(next.generating).toBe(true);
  });

  it("場に出ていない話題を直しても、場のお題は変わらない", () => {
    const s = setManualTopic(withTitles("A"), { title: "ほかの題", body: "" });
    expect(editInList(s, "t-1", "A2", "A")._unsafeUnwrap().topic).toBe(s.topic);
  });
});

describe("位置を指定して足す", () => {
  it("指定の位置へ、渡した順に入る", () => {
    const r = addToList(withTitles("A", "B"), ["X", "Y"], 1);
    expect(titlesOf(r.state)).toEqual(["A", "X", "Y", "B"]);
  });

  it("範囲の外の位置は端に丸める", () => {
    expect(titlesOf(addToList(withTitles("A"), ["X"], 99).state)).toEqual(["A", "X"]);
    expect(titlesOf(addToList(withTitles("A"), ["X"], -5).state)).toEqual(["X", "A"]);
  });

  it("足せない行は飛ばし、残りは続けて入る", () => {
    const r = addToList(withTitles("A"), ["X", "A", "Y"], 0);
    expect(titlesOf(r.state)).toEqual(["X", "Y", "A"]);
    expect(r.rejected).toEqual([{ title: "A", reason: "duplicate" }]);
  });
});

describe("票数を付けて足す（消した話題を戻す・#423）", () => {
  const votesOf = (s: TopicState): (number | null)[] => s.list.items.map((i) => i.votes);

  it("足した行に、同じ位置の票数が付く（0 も票数）", () => {
    const s = addToList(INITIAL_TOPIC_STATE, ["A", "B", "C"], undefined, [3, null, 0]).state;
    expect(votesOf(s)).toEqual([3, null, 0]);
  });

  it("足せない行が混じっても、後の行の票数がずれない", () => {
    const { state, rejected } = addToList(withTitles("A"), ["A", "B", "", "C"], 0, [9, 2, 8, 1]);
    expect(titlesOf(state)).toEqual(["B", "C", "A"]);
    expect(votesOf(state)).toEqual([2, 1, null]);
    expect(rejected.map((r) => r.title)).toEqual(["A", ""]);
  });

  it("省けば票数は無い", () => {
    expect(votesOf(addToList(INITIAL_TOPIC_STATE, ["A", "B"]).state)).toEqual([null, null]);
  });
});
