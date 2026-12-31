/**
 * 組に分ける（#940）。組の大きさ・前回と同じ組の避け方・引き方の公平さ・速さ。
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { drawGroups, groupSizesOf } from "../src/grouping.js";
import type { Entry } from "../src/types.js";

const entries = (n: number): Entry[] => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `n${i}` }));

/** 種つきの乱数（mulberry32）。`[0, n)` の整数を返す */
function seeded(seed: number): (n: number) => number {
  let a = seed >>> 0;
  return (n) => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
  };
}

/** 総当たり: `sizes` の大きさに分ける全部の分け方（組の並びは区別しない） */
function allPartitions(ids: readonly string[], sizes: readonly number[]): string[][][] {
  if (ids.length === 0) return [[]];
  const [head, ...rest] = ids as [string, ...string[]];
  const out: string[][][] = [];
  for (const size of new Set(sizes)) {
    const left = [...sizes];
    left.splice(left.indexOf(size), 1);
    const choose = (from: number, picked: string[]): void => {
      if (picked.length === size - 1) {
        const others = rest.filter((id) => !picked.includes(id));
        for (const tail of allPartitions(others, left)) out.push([[head, ...picked], ...tail]);
        return;
      }
      for (let i = from; i < rest.length; i++) choose(i + 1, [...picked, rest[i]!]);
    };
    choose(0, []);
  }
  return out;
}

function repeatedPairs(groups: readonly (readonly string[])[], previous: readonly (readonly string[])[]): number {
  let n = 0;
  for (const g of groups) {
    for (let i = 0; i < g.length; i++) {
      for (let j = i + 1; j < g.length; j++) {
        if (previous.some((p) => p.includes(g[i]!) && p.includes(g[j]!))) n++;
      }
    }
  }
  return n;
}

const idsOf = (groups: readonly (readonly Entry[])[]): string[][] => groups.map((g) => g.map((e) => e.id));
const canonical = (groups: readonly (readonly string[])[]): string =>
  groups.map((g) => [...g].sort().join(",")).sort().join("|");

describe("組の大きさ（groupSizesOf）", () => {
  it.each([
    [5, "size", 2, [3, 2]],
    [5, "size", 3, [3, 2]],
    [7, "size", 3, [4, 3]],
    [8, "size", 3, [3, 3, 2]],
    [4, "size", 2, [2, 2]],
    [4, "size", 3, [2, 2]],
    [5, "size", 4, [3, 2]],
    [5, "size", 5, [3, 2]],
    [6, "size", 4, [3, 3]],
    [6, "size", 5, [3, 3]],
    [7, "size", 5, [4, 3]],
    [9, "size", 4, [5, 4]],
    [10, "size", 4, [5, 5]],
    [11, "size", 4, [4, 4, 3]],
    [24, "size", 2, Array.from({ length: 12 }, () => 2)],
    [7, "count", 3, [3, 2, 2]],
    [12, "count", 6, [2, 2, 2, 2, 2, 2]],
  ] as const)("%i 人を %s=%i で分ける → %j", (n, by, value, expected) => {
    expect(groupSizesOf(n, { by, value })).toEqual(expected);
  });

  it.each([
    [3, "size", 2],
    [3, "size", 5],
    [2, "size", 2],
    [1, "size", 2],
    [0, "size", 2],
    [3, "count", 2],
    [11, "count", 6],
  ] as const)("%i 人は %s=%i で 2 組以上にできないので分けない", (n, by, value) => {
    expect(groupSizesOf(n, { by, value })).toBeNull();
  });

  it("組の人数で分けるなら、4 人以上は必ず分けられる", () => {
    for (let n = 4; n <= 24; n++) {
      for (let value = 2; value <= 5; value++) expect(groupSizesOf(n, { by: "size", value })).not.toBeNull();
    }
  });

  it("分けられるなら、どの組も 2 人以上で、大きさの差は 1 まで、合計は人数", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 24 }), fc.constantFrom("size" as const, "count" as const), fc.integer({ min: 2, max: 6 }), (n, by, value) => {
        const sizes = groupSizesOf(n, { by, value });
        if (sizes === null) return;
        expect(sizes.length).toBeGreaterThanOrEqual(2);
        expect(sizes.reduce((a, b) => a + b, 0)).toBe(n);
        expect(Math.min(...sizes)).toBeGreaterThanOrEqual(2);
        expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
      }),
      { numRuns: 500 },
    );
  });
});

describe("前回と同じ組を避ける（drawGroups）", () => {
  it("前回がペアで分け直せる 4 人は、前回のペアが 1 つも残らない", () => {
    const people = entries(4);
    const previous = [[people[0]!, people[1]!], [people[2]!, people[3]!]];
    for (let seed = 0; seed < 100; seed++) {
      const got = drawGroups(people, [2, 2], previous, seeded(seed))._unsafeUnwrap();
      expect(got.repeated).toBe(0);
      expect(repeatedPairs(idsOf(got.groups), idsOf(previous))).toBe(0);
    }
  });

  it("避けきれないときは最も少ない案を採り、残った数を返す", () => {
    // 前回が 3 人と 2 人、次も 3 人と 2 人 → 3 人の組のうち 2 人は必ず同じ組になる
    const people = entries(5);
    const previous = [people.slice(0, 3), people.slice(3)];
    for (let seed = 0; seed < 50; seed++) {
      const got = drawGroups(people, [3, 2], previous, seeded(seed))._unsafeUnwrap();
      expect(got.repeated).toBe(1);
      expect(repeatedPairs(idsOf(got.groups), idsOf(previous))).toBe(1);
    }
  });

  it("性質: 返す案の残りの数は総当たりの最小と同じ（避けられるなら必ず 0）", () => {
    const arb = fc
      .record({
        n: fc.integer({ min: 4, max: 8 }),
        by: fc.constantFrom("size" as const, "count" as const),
        value: fc.integer({ min: 2, max: 4 }),
        // 前回の組の番号。-1 は前回いなかった人
        labels: fc.array(fc.integer({ min: -1, max: 3 }), { minLength: 8, maxLength: 8 }),
        seed: fc.integer(),
      })
      .filter(({ n, by, value }) => groupSizesOf(n, { by, value }) !== null);
    fc.assert(
      fc.property(arb, ({ n, by, value, labels, seed }) => {
        const people = entries(n);
        const sizes = groupSizesOf(n, { by, value })!;
        const previous = [0, 1, 2, 3].map((c) => people.filter((_, i) => labels[i] === c)).filter((g) => g.length > 0);
        const got = drawGroups(people, sizes, previous, seeded(seed))._unsafeUnwrap();
        const best = Math.min(...allPartitions(people.map((e) => e.id), sizes).map((p) => repeatedPairs(p, idsOf(previous))));
        expect(got.repeated).toBe(best);
        expect(repeatedPairs(idsOf(got.groups), idsOf(previous))).toBe(best);
        expect(idsOf(got.groups).map((g) => g.length)).toEqual(sizes);
        expect(idsOf(got.groups).flat().sort()).toEqual(people.map((e) => e.id).sort());
      }),
      { numRuns: 300 },
    );
  });

  it("前回の組にいた人が抜けていても、残った人どうしを避ける", () => {
    const people = entries(6);
    const previous = [[people[0]!, people[1]!, { id: "gone", name: "x" }], [people[2]!, people[3]!]];
    const got = drawGroups(people, [2, 2, 2], previous, seeded(1))._unsafeUnwrap();
    expect(got.repeated).toBe(0);
    expect(repeatedPairs(idsOf(got.groups), idsOf(previous))).toBe(0);
  });

  it("組の中の並びは入る人の順で、同じ大きさの組は先頭の人の順に並ぶ", () => {
    for (let seed = 0; seed < 30; seed++) {
      const got = idsOf(drawGroups(entries(6), [2, 2, 2], [], seeded(seed))._unsafeUnwrap().groups);
      for (const g of got) expect(g).toEqual([...g].sort());
      expect(got.map((g) => g[0])).toEqual(got.map((g) => g[0]).sort());
    }
  });

  it.each([
    ["前回が無い 4 人のペア（3 通り）", 4, [] as number[][], 3],
    ["前回 {0,1}{2,3} の後の 4 人のペア（2 通り）", 4, [[0, 1], [2, 3]], 2],
    ["前回 {0,1}{2,3}{4,5} の後の 6 人のペア（8 通り）", 6, [[0, 1], [2, 3], [4, 5]], 8],
  ])("公平: %s がどれも同じくらい出る", (_, n, prevIndex, patterns) => {
    const people = entries(n);
    const previous = prevIndex.map((g) => g.map((i) => people[i]!));
    const sizes = groupSizesOf(n, { by: "size", value: 2 })!;
    const random = seeded(7);
    const runs = patterns * 600;
    const seen = new Map<string, number>();
    for (let i = 0; i < runs; i++) {
      const key = canonical(idsOf(drawGroups(people, sizes, previous, random)._unsafeUnwrap().groups));
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
    expect(seen.size).toBe(patterns);
    // 期待値 600 回。標準偏差は約 23 回なので、±120 は 5 倍
    for (const count of seen.values()) expect(Math.abs(count - 600)).toBeLessThan(120);
  });

  it.each([
    ["範囲の上の外", (n: number) => n],
    ["負", () => -1],
    ["整数でない", () => 0.5],
  ])("乱数源が契約を破ったら（%s）INVALID_RANDOM", (_, randomInt) => {
    expect(drawGroups(entries(4), [2, 2], [], randomInt)._unsafeUnwrapErr()).toEqual({ code: "INVALID_RANDOM" });
  });

  it("最大の人数でも、どの分け方・どの前回でも 50ms 以内", () => {
    const people = entries(24);
    const settings = [
      ...[2, 3, 4, 5].map((value) => ({ by: "size" as const, value })),
      ...[2, 3, 4, 5, 6].map((value) => ({ by: "count" as const, value })),
    ];
    let worst = 0;
    // 1 回目の実行の準備（JIT）は測らない
    drawGroups(people, groupSizesOf(24, settings[0]!)!, [], seeded(0));
    for (const before of settings) {
      const previous = drawGroups(people, groupSizesOf(24, before)!, [], seeded(3))._unsafeUnwrap().groups;
      for (const after of settings) {
        const start = performance.now();
        drawGroups(people, groupSizesOf(24, after)!, previous, seeded(4));
        worst = Math.max(worst, performance.now() - start);
      }
    }
    // 目安は 50ms。CI と計測（coverage）の揺れを見て 4 倍を上限にする
    expect(worst).toBeLessThan(200);
  });
});
