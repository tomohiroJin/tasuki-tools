/**
 * 足す・消す・戻す・動かす・並べ直すの列を、見える木だけを持つ独立なモデルと突き合わせる（#956）。
 * 乱数は固定の種なので、毎回同じ列を流す。
 */
import type { Result } from "neverthrow";
import { describe, expect, it } from "vitest";
import * as c from "../src/index.js";
import type { MemoError, MemoItem, MemoState } from "../src/index.js";

/** 流す列の数と、1 列の操作の数（手元で 0.2 秒） */
const RUNS = 400;
const STEPS = 50;
const KEYWORDS = ["", "a", "b", "あ", "10", "2", "い"];

/** モデルの木。中身は足した時から変わらないので、元の 1 件を持つ */
interface Node {
  readonly head: MemoItem;
  readonly children: MemoItem[];
}

const treeOf = (items: readonly MemoItem[]): Node[] => {
  const nodes: { head: MemoItem; children: MemoItem[] }[] = [];
  for (const item of items) {
    if (item.parentId === null) nodes.push({ head: item, children: [] });
    else nodes.at(-1)!.children.push(item);
  }
  return nodes;
};
const flat = (nodes: readonly Node[]): string =>
  nodes.flatMap((n) => [n.head.id, ...n.children.map((child) => `-${child.id}`)]).join(" ");
const shape = (state: MemoState): string => flat(treeOf(c.visibleItems(state)));
const collator = new Intl.Collator("ja", { numeric: true });

/** 控えも含めた並びで、子が親の直後の列に居るか */
const grouped = (items: readonly MemoItem[]): boolean => {
  let head: string | null = null;
  return items.every((item) => {
    if (item.parentId === null) head = item.id;
    return item.parentId === null || item.parentId === head;
  });
};

function run(): string[] {
  let seed = 12345;
  const rnd = (): number => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const nat = (n: number): number => Math.floor(rnd() * n);
  const pick = <T>(list: readonly T[]): T => list[nat(list.length)]!;
  const bad = new Set<string>();

  for (let round = 0; round < RUNS; round += 1) {
    let state = c.INITIAL_MEMO_STATE;
    let now = 0;
    for (let step = 0; step < STEPS; step += 1) {
      const fail = (what: string): void => void bad.add(`${what}（列 ${round} の ${step} 手目）`);
      const visible = c.visibleItems(state);
      const tree = treeOf(visible);
      const anyId = (): string => `m-${nat(state.nextId) + 1}`;
      const someId = (): string => (visible.length > 0 && rnd() < 0.9 ? pick(visible).id : anyId());
      const r = rnd();
      now += pick([1, 1, 1, 5000, 20000]);
      let next: MemoState = state;
      const take = (result: Result<MemoState, MemoError>, check: (value: MemoState) => void): void => {
        if (result.isErr()) return;
        next = result.value;
        check(result.value);
      };

      if (r < 0.25) {
        const parentId = rnd() < 0.5 ? someId() : null;
        const id = `m-${state.nextId}`;
        take(c.addMemo(state, { keyword: pick(KEYWORDS), body: "x", at: nat(5), by: "x", parentId }), (value) => {
          const added: MemoItem = { id, keyword: "", body: "", at: 0, by: "", parentId: null, topicId: null };
          const model =
            parentId === null
              ? [...tree, { head: added, children: [] }]
              : tree.map((n) =>
                  n.head.id === parentId || n.children.some((child) => child.id === parentId)
                    ? { head: n.head, children: [...n.children, added] }
                    : n,
                );
          if (flat(model) !== shape(value)) fail("足す");
        });
      } else if (r < 0.37) {
        const id = someId();
        take(c.removeMemo(state, { id, now }), (value) => {
          const model = tree.flatMap((n) =>
            n.head.id === id
              ? n.children.map((child) => ({ head: child, children: [] }))
              : [{ head: n.head, children: n.children.filter((child) => child.id !== id) }],
          );
          if (flat(model) !== shape(value)) fail("消す");
          const back = c.restoreMemo(value, { id, now });
          if (back.isErr() || shape(back.value) !== shape(state)) fail("消して戻す");
        });
      } else if (r < 0.47) {
        const removed = state.entries.flatMap((e) => ("removed" in e ? [e.removed.id] : []));
        const id = removed.length > 0 ? pick(removed) : anyId();
        take(c.restoreMemo(state, { id, now }), (value) => {
          const rest = c.visibleItems(value).map((i) => i.id).filter((other) => other !== id);
          if (value !== state && rest.join() !== visible.map((i) => i.id).join()) fail("戻した後の残りの順");
        });
      } else if (r < 0.8) {
        const id = someId();
        let parentId = rnd() < 0.5 ? someId() : null;
        if (rnd() < 0.7 && parentId !== null) parentId = visible.find((i) => i.id === parentId)?.parentId ?? parentId;
        const siblings = visible.filter((i) => i.parentId === parentId && i.id !== id);
        const afterId = rnd() < 0.3 || siblings.length === 0 ? null : pick(siblings).id;
        const moved = visible.find((i) => i.id === id);
        const result = c.moveMemo(state, { id, parentId, afterId, topicId: null });
        const allowed =
          moved !== undefined &&
          (parentId === null ||
            (parentId !== id && visible.find((i) => i.id === parentId)?.parentId === null && !visible.some((i) => i.parentId === id)));
        if (result.isErr() && allowed) fail("動かせるのに断る");
        take(result, (value) => {
          const own = tree.find((n) => n.head.id === id) ?? { head: moved!, children: [] };
          const others = tree
            .filter((n) => n.head.id !== id)
            .map((n) => ({ head: n.head, children: n.children.filter((child) => child.id !== id) }));
          if (parentId === null) others.splice(afterId === null ? 0 : others.findIndex((n) => n.head.id === afterId) + 1, 0, own);
          else {
            const children = others.find((n) => n.head.id === parentId)!.children;
            children.splice(afterId === null ? 0 : children.findIndex((q) => q.id === afterId) + 1, 0, own.head);
          }
          if (flat(others) !== shape(value)) fail("動かす");
          if (shape(value) === shape(state) && value !== state) fail("変わらないのに別の状態");
        });
      } else if (r < 0.9) {
        const by = pick(["time", "keyword"] as const);
        next = c.sortMemos(state, { by, topicId: null });
        const model = [...tree].sort(({ head: a }, { head: b }) =>
          by === "time"
            ? a.at - b.at || Number(a.id.slice(2)) - Number(b.id.slice(2))
            : Number(a.keyword === "") - Number(b.keyword === "") || (a.keyword === "" ? 0 : collator.compare(a.keyword, b.keyword)),
        );
        if (flat(model) !== shape(next)) fail("並べ直す");
        if (next !== state && next.saved.get(null)?.stale !== false) fail("控えが古いまま");
        // 控えが無いか古い時に並べ直した直後は、戻すと元の形
        if (next !== state && state.saved.get(null)?.stale !== false && shape(c.unsortMemos(next, { topicId: null })) !== shape(state)) fail("戻した後の形");
      } else {
        next = c.unsortMemos(state, { topicId: null });
        if (c.toView(state).unsortable.length === 0 && shape(next) !== shape(state)) fail("戻せないのに形が替わる");
      }

      state = next;
      if (rnd() < 0.3) {
        const pruned = c.pruneRemoved(state, now);
        if (shape(pruned) !== shape(state) || c.toView(pruned).unsortable.join() !== c.toView(state).unsortable.join()) fail("期限切れの取り除き");
        state = pruned;
      }
      const all = state.entries.map((e) => ("item" in e ? e.item : e.removed));
      if (!grouped(all) || !grouped(c.visibleItems(state))) fail("親子の並び");
      if (new Set(all.map((i) => i.id)).size !== all.length) fail("id の重なり");
    }
  }
  return [...bad];
}

// 混んだ CI では手元の 25 倍かかり、既定の 5 秒を超えた。列の数を減らさず、制限を延ばす
describe("見える木のモデルとの突き合わせ", { timeout: 60_000 }, () => {
  it("Given 固定の種の操作の列 / When 規則に流す / Then 並び・親子・控えの扱いがモデルと食い違わない", () => {
    expect(run()).toEqual([]);
  });
});
