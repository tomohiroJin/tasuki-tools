import { MemoNoticeFrameSchema } from "../src/index.js";
import * as v from "valibot";
/**
 * お題の話題ごとの区切り（#956・PR 4・設計 §10）。
 *
 * memo-core は話題を知らない。`topicId` は不透明な字で、null はルーム全体。
 * 形は `区切り:キーワード`（ルーム全体は区切りなし）と子の `-` で表す。
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  addMemo,
  INITIAL_MEMO_STATE,
  moveMemo,
  releaseTopics,
  removeMemo,
  restoreMemo,
  sortMemos,
  toView,
  unsortMemos,
  visibleItems,
  type MemoState,
} from "../src/index.js";

const add = (state: MemoState, keyword: string, topicId: string | null = null, parentId: string | null = null): MemoState =>
  addMemo(state, { keyword, body: "", at: state.nextId, by: "x", topicId, parentId })._unsafeUnwrap();

/** `["t1:c", "-c1", "a", "t2:b"]` の形から作る。子は直前の親の区切りに入る */
const build = (...rows: string[]): MemoState => {
  let state = INITIAL_MEMO_STATE;
  let parent = "";
  for (const row of rows) {
    const child = row.startsWith("-");
    const [topic, keyword] = row.includes(":") ? row.split(":") : [null, child ? row.slice(1) : row];
    state = add(state, keyword!, topic ?? null, child ? parent : null);
    if (!child) parent = `m-${state.nextId - 1}`;
  }
  return state;
};

/** 区切りごとの並び（区切りの中の順だけを見る） */
const section = (state: MemoState, topicId: string | null): string[] =>
  visibleItems(state)
    .filter((i) => i.topicId === topicId)
    .map((i) => `${i.parentId === null ? "" : "-"}${i.keyword}`);

const idOf = (state: MemoState, keyword: string): string => {
  const found = state.entries.map((e) => ("item" in e ? e.item : e.removed)).find((i) => i.keyword === keyword);
  if (found === undefined) throw new Error(`${keyword} がない`);
  return found.id;
};

const moved = (
  state: MemoState,
  keyword: string,
  topicId: string | null,
  parent: string | null = null,
  after: string | null = null,
): MemoState =>
  moveMemo(state, {
    id: idOf(state, keyword),
    topicId,
    parentId: parent === null ? null : idOf(state, parent),
    afterId: after === null ? null : idOf(state, after),
  })._unsafeUnwrap();

const remove = (state: MemoState, keyword: string): MemoState => removeMemo(state, { id: idOf(state, keyword), now: 0 })._unsafeUnwrap();
const restore = (state: MemoState, keyword: string): MemoState => restoreMemo(state, { id: idOf(state, keyword), now: 0 })._unsafeUnwrap();
const topicsOf = (state: MemoState): (string | null)[] => visibleItems(state).map((i) => i.topicId);

describe("足す", () => {
  it("Given 区切りを指す / When 足す / Then その区切りに入る。指さなければルーム全体", () => {
    const state = add(add(INITIAL_MEMO_STATE, "a", "t-1"), "b");
    expect(topicsOf(state)).toEqual(["t-1", null]);
  });

  it("Given 親が別の区切り / When 子として足す / Then 親の区切りが勝つ", () => {
    const state = add(build("t1:A", "t2:B"), "a1", "t2", "m-1");
    expect(section(state, "t1")).toEqual(["A", "-a1"]);
    expect(section(state, "t2")).toEqual(["B"]);
  });
});

describe("動かす", () => {
  const state = build("t1:A", "-a1", "t1:B", "t2:C", "D");

  it("Given 親を別の区切りへ / When 末尾へ動かす / Then 子も一緒に区切りが替わる", () => {
    const next = moved(state, "A", "t2", null, "C");
    expect(section(next, "t1")).toEqual(["B"]);
    expect(section(next, "t2")).toEqual(["C", "A", "-a1"]);
  });

  it("Given 別の区切りの先頭へ / When 後ろの指定なしで動かす / Then その区切りの先頭", () => {
    const next = moved(state, "B", null);
    expect(section(next, null)).toEqual(["B", "D"]);
  });

  it("Given 区切りの中の順は同じで区切りだけ違う / When 動かす / Then 変わる", () => {
    const one = build("t1:A");
    expect(section(moved(one, "A", "t2"), "t2")).toEqual(["A"]);
    expect(moved(one, "A", "t1")).toBe(one);
  });

  it("Given 親を指す / When 違う区切りを一緒に送る / Then 親の区切りが勝つ", () => {
    const next = moved(state, "D", "t2", "B");
    expect(section(next, "t1")).toEqual(["A", "-a1", "B", "-D"]);
    expect(section(next, "t2")).toEqual(["C"]);
  });

  it("Given 後ろの相手が別の区切り / When 動かす / Then MEMO_GONE", () => {
    const result = moveMemo(state, { id: idOf(state, "D"), topicId: "t1", parentId: null, afterId: idOf(state, "C") });
    expect(result._unsafeUnwrapErr()).toEqual({ code: "MEMO_GONE" });
  });

  it("Given 子を外に出す / When 親の後ろへ / Then 親のいた区切りに残る", () => {
    const next = moved(state, "a1", "t1", null, "A");
    expect(section(next, "t1")).toEqual(["A", "a1", "B"]);
  });

  it("Given 親が消されて上がった子 / When 別の区切りへ動かして親を戻す / Then 子は移った区切りで親なし", () => {
    const next = restore(moved(remove(state, "A"), "a1", "t2"), "A");
    expect(section(next, "t1")).toEqual(["A", "B"]);
    expect(section(next, "t2")).toEqual(["a1", "C"]);
  });
});

describe("区切りごとの並べ直しと戻す", () => {
  const state = build("t1:c", "t2:z", "t1:a", "t2:y", "n", "t1:b", "m");

  it("Given 3 つの区切り / When 1 つを並べ直す / Then ほかの区切りの順は変わらない", () => {
    const next = sortMemos(state, { by: "keyword", topicId: "t1" });
    expect(section(next, "t1")).toEqual(["a", "b", "c"]);
    expect(section(next, "t2")).toEqual(["z", "y"]);
    expect(section(next, null)).toEqual(["n", "m"]);
    expect(toView(next).unsortable).toEqual(["t1"]);
  });

  it("Given 2 つの区切りを並べ直した / When 片方だけ戻す / Then もう片方は並べ直したまま、控えも残る", () => {
    const both = sortMemos(sortMemos(state, { by: "keyword", topicId: "t1" }), { by: "keyword", topicId: null });
    expect(toView(both).unsortable).toEqual(["t1", null]);
    const back = unsortMemos(both, { topicId: "t1" });
    expect(section(back, "t1")).toEqual(["c", "a", "b"]);
    expect(section(back, null)).toEqual(["m", "n"]);
    expect(toView(back).unsortable).toEqual([null]);
    expect(unsortMemos(back, { topicId: "t1" })).toBe(back);
  });

  it("Given 控えの無い区切り / When 戻す / Then 同じ参照", () => {
    const sorted = sortMemos(state, { by: "keyword", topicId: "t1" });
    expect(unsortMemos(sorted, { topicId: "t2" })).toBe(sorted);
  });

  it("Given 並べ直した区切りから外へ動かした / When また並べ直して戻す / Then 動かした後の順へ戻る", () => {
    const first = sortMemos(state, { by: "keyword", topicId: "t1" });
    const out = moved(first, "a", "t2");
    const again = sortMemos(out, { by: "time", topicId: "t1" });
    expect(section(unsortMemos(again, { topicId: "t1" }), "t1")).toEqual(["b", "c"]);
  });

  it("Given ほかの区切りで手で動かした / When また並べ直して戻す / Then 控えは取り直さない", () => {
    const first = sortMemos(state, { by: "keyword", topicId: "t1" });
    const other = moved(first, "y", "t2");
    const again = sortMemos(sortMemos(other, { by: "time", topicId: "t1" }), { by: "keyword", topicId: "t1" });
    expect(section(unsortMemos(again, { topicId: "t1" }), "t1")).toEqual(["c", "a", "b"]);
  });

  it("Given 別の区切りに、消した親から上がった子 / When 並べ直す / Then 親を戻すと元の形", () => {
    const removed = remove(build("t1:P", "-k", "t2:b", "t2:a"), "P");
    const next = restore(sortMemos(removed, { by: "keyword", topicId: "t2" }), "P");
    expect(section(next, "t1")).toEqual(["P", "-k"]);
    expect(section(next, "t2")).toEqual(["a", "b"]);
  });
});

describe("話題が消えた", () => {
  const state = build("t1:A", "-a1", "n", "t2:B", "t1:C", "t3:D");

  it("Given 2 つの話題が消えた / When 反映する / Then ルーム全体の末尾へ、元の区切りごとに、いまの順のまま移る", () => {
    const next = releaseTopics(state, new Set(["t2"]));
    expect(section(next, null)).toEqual(["n", "A", "-a1", "C", "D"]);
    const mixed = releaseTopics(build("t1:A", "t2:B", "t1:C", "t2:D"), new Set());
    expect(section(mixed, null)).toEqual(["A", "C", "B", "D"]);
    expect(section(next, "t2")).toEqual(["B"]);
    expect(topicsOf(next)).not.toContain("t1");
  });

  it("Given 区切りの先頭へ動かした 1 件 / When 話題が消える / Then ほかの区切りより前へは出ず、元の区切りの先頭にいる", () => {
    const state = moved(build("t1:A", "t2:B", "t2:C"), "C", "t2");
    expect(section(releaseTopics(state, new Set()), null)).toEqual(["A", "C", "B"]);
  });

  it("性質: どう足して動かしても、消えた後は元の区切りごとに連なり、中の順は同じ", () => {
    const keys = ["t1", "t2", null] as const;
    const op = fc.record({ key: fc.constantFrom(...keys), pick: fc.nat(20), kind: fc.constantFrom("add", "child", "front", "end") });
    fc.assert(
      fc.property(fc.array(op, { maxLength: 25 }), (ops) => {
        let state = INITIAL_MEMO_STATE;
        for (const { key, pick, kind } of ops) {
          const items = visibleItems(state);
          const target = items[pick % Math.max(items.length, 1)];
          if (kind === "add") state = add(state, `k${state.nextId}`, key);
          else if (target === undefined) continue;
          else if (kind === "child") state = add(state, `c${state.nextId}`, null, target.id);
          else {
            const last = items.filter((i) => i.parentId === null && i.topicId === key && i.id !== target.id).at(-1);
            const result = moveMemo(state, { id: target.id, topicId: key, parentId: null, afterId: kind === "end" ? (last?.id ?? null) : null });
            if (result.isOk()) state = result.value;
          }
        }
        const before = visibleItems(state);
        const after = visibleItems(releaseTopics(state, new Set())).map((i) => i.id);
        for (const key of ["t1", "t2"]) {
          const own = before.filter((i) => i.topicId === key).map((i) => i.id);
          if (own.length === 0) continue;
          const at = after.indexOf(own[0]!);
          expect(after.slice(at, at + own.length)).toEqual(own);
        }
      }),
      { numRuns: 500 },
    );
  });

  it("Given 並べ直したルーム全体 / When 話題の分が移り、もう一度並べ直して戻す / Then 移った分の順も、直前の並びへ戻る", () => {
    const keywords = (s: MemoState): string[] => section(s, null);
    const first = sortMemos(build("b", "a", "t1:y", "t1:x"), { by: "keyword", topicId: null });
    const released = releaseTopics(first, new Set());
    expect(keywords(released)).toEqual(["a", "b", "y", "x"]);
    const sorted = sortMemos(released, { by: "keyword", topicId: null });
    expect(keywords(unsortMemos(sorted, { topicId: null }))).toEqual(["a", "b", "y", "x"]);
  });

  it("Given 並べ直したルーム全体 / When 消した 1 件だけを持つ話題が消え、並べ直して戻す / Then 最初の手の順へ戻る", () => {
    const first = sortMemos(remove(build("b", "a", "t1:x"), "x"), { by: "keyword", topicId: null });
    const more = add(releaseTopics(first, new Set()), "0");
    const again = sortMemos(more, { by: "keyword", topicId: null });
    expect(section(again, null)).toEqual(["0", "a", "b"]);
    expect(section(unsortMemos(again, { topicId: null }), null)).toEqual(["b", "a", "0"]);
  });

  it("性質: 話題の出入りを混ぜても、並べ直した後の「戻す」は、並びを手で変える前の直前の並びへ戻る", () => {
    const keys = ["t1", "t2", null] as const;
    const op = fc.record({
      kind: fc.constantFrom("add", "add", "add", "sort", "sort", "sort", "release", "front", "unsort", "remove"),
      key: fc.constantFrom(...keys),
      pick: fc.nat(20),
    });
    const tops = (s: MemoState, key: string | null): string[] =>
      visibleItems(s)
        .filter((i) => i.parentId === null && i.topicId === key)
        .map((i) => i.id);
    fc.assert(
      fc.property(fc.array(op, { minLength: 8, maxLength: 30, size: "max" }), (ops) => {
        let state = INITIAL_MEMO_STATE;
        /** 区切りごとの、戻る先の並び */
        const base = new Map<string | null, readonly string[]>();
        const forgetChanged = (next: MemoState): void => {
          for (const key of keys) if (tops(state, key).join() !== tops(next, key).join()) base.delete(key);
        };
        for (const { kind, key, pick } of ops) {
          if (kind === "add") state = add(state, `k${(pick * 7) % 11}-${state.nextId}`, key);
          else if (kind === "sort") {
            const next = sortMemos(state, { by: "keyword", topicId: key });
            if (next !== state && !base.has(key)) base.set(key, tops(state, key));
            state = next;
          } else if (kind === "unsort") {
            state = unsortMemos(state, { topicId: key });
            base.delete(key);
          } else if (kind === "remove") {
            // 消すのは手の並べ替えではない（戻る先は変わらない）
            const items = visibleItems(state);
            const target = items[pick % Math.max(items.length, 1)];
            if (target === undefined) continue;
            state = removeMemo(state, { id: target.id, now: 0 })._unsafeUnwrap();
          } else if (kind === "release") {
            const next = releaseTopics(state, new Set(["t1", "t2"].filter((t) => t !== key)));
            forgetChanged(next);
            state = next;
          } else {
            const items = visibleItems(state);
            const target = items[pick % Math.max(items.length, 1)];
            if (target === undefined) continue;
            const result = moveMemo(state, { id: target.id, topicId: key, parentId: null, afterId: null });
            if (result.isErr()) continue;
            forgetChanged(result.value);
            state = result.value;
          }
          for (const [topicId, order] of base) {
            const back = tops(unsortMemos(state, { topicId }), topicId).filter((id) => order.includes(id));
            expect(back).toEqual(order.filter((id) => tops(state, topicId).includes(id)));
          }
        }
      }),
      { numRuns: 1000 },
    );
  });

  it("Given 消えた話題が無い / When 反映する / Then 同じ参照", () => {
    expect(releaseTopics(state, new Set(["t1", "t2", "t3", "t4"]))).toBe(state);
    expect(releaseTopics(INITIAL_MEMO_STATE, new Set())).toBe(INITIAL_MEMO_STATE);
  });

  it("Given 消した 1 件の控えがある / When 話題が消えてから戻す / Then ルーム全体へ戻る", () => {
    const removed = remove(state, "C");
    const next = restore(releaseTopics(removed, new Set(["t2", "t3"])), "C");
    expect(section(next, null)).toEqual(["n", "A", "-a1", "C"]);
  });

  it("Given 消えた区切りとほかの区切りの控え / When 反映する / Then 消えた区切りの控えだけを捨てる", () => {
    const sorted = sortMemos(sortMemos(build("t1:b", "t1:a", "z", "y"), { by: "keyword", topicId: "t1" }), {
      by: "keyword",
      topicId: null,
    });
    const next = releaseTopics(sorted, new Set());
    expect(toView(next).unsortable).toEqual([null]);
    expect([...next.saved.keys()]).toEqual([null]);
    expect(section(unsortMemos(next, { topicId: null }), null)).toEqual(["z", "y", "a", "b"]);
  });

  it("Given 控えだけが残る話題が消えた / When 反映する / Then 控えを捨てる", () => {
    const sorted = moved(moved(sortMemos(build("t1:b", "t1:a"), { by: "keyword", topicId: "t1" }), "a", null), "b", null);
    expect(releaseTopics(sorted, new Set()).saved.size).toBe(0);
  });
});

describe('並べ直しの知らせの区切り', () => {
  it.each([[undefined], [null], ['t-1']])('Given topicId が %s の知らせ / Then 受ける（古いサーバーの知らせには無い）', (topicId) => {
    const frame = { type: 'memo.notice', name: 'ゆう', action: 'keyword', ...(topicId !== undefined && { topicId }) };
    expect(v.parse(MemoNoticeFrameSchema, frame)).toEqual(frame);
  });
});
