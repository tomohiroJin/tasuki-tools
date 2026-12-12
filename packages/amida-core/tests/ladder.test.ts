import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  MAX_LINES,
  MIN_LINES,
  buildRungs,
  drawPermutation,
  revealDurationMs,
  trace,
  type RandomSource,
  type Rung,
} from "../src/index.js";

// 性質テスト 1 本あたりの時間の上限。vitest の既定（5 秒）では CI の `ci` ジョブで
// `Test timed out in 5000ms` になった（2026-12-11・12 の CI のログで、このファイル全体が main 5.5 秒・#764 の PR 10.8 秒・#765 の PR 13.0 秒）。
// 手元ではファイル全体で 0.6〜1.2 秒。CI はカバレッジを取りながら全パッケージを並べて流すので、その分だけ遅くなると見ている。
// 試行の数（300）と生成器は検出力のため変えない（agenda-core・track-core の性質テストと同じ扱い）。
const PROPERTY_TIMEOUT_MS = 60_000;

/** 決まった列を順に返す乱数源（`[0, n)` に丸める） */
const cycle = (values: readonly number[]): RandomSource => {
  let i = 0;
  return { randomInt: (n) => values[i++ % values.length]! % n };
};

/** fast-check の種から作る乱数源 */
const seeded = (seed: number): RandomSource => {
  let x = seed >>> 0;
  return {
    randomInt: (n) => {
      x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
      return Math.floor((x / 2 ** 32) * n);
    },
  };
};

const isPermutation = (p: readonly number[], n: number): boolean =>
  p.length === n && [...p].sort((a, b) => a - b).every((v, i) => v === i);

const permutationArb = fc
  .integer({ min: MIN_LINES, max: MAX_LINES })
  .chain((n) => fc.shuffledSubarray([...Array(n).keys()], { minLength: n, maxLength: n }));

describe("drawPermutation", () => {
  it("Fisher–Yates: i を後ろから降ろし、randomInt(i + 1) で選んだ位置と入れ替える", () => {
    const asked: number[] = [];
    const random: RandomSource = {
      randomInt: (n) => {
        asked.push(n);
        return 0;
      },
    };
    const p = drawPermutation(4, random)._unsafeUnwrap();
    expect(asked).toEqual([4, 3, 2]);
    // [0,1,2,3] → i=3 と 0 → [3,1,2,0] → i=2 と 0 → [2,1,3,0] → i=1 と 0 → [1,2,3,0]
    expect(p).toEqual([1, 2, 3, 0]);
  });

  it("乱数がいつも i を返すと恒等の並べ替え", () => {
    expect(drawPermutation(5, { randomInt: (n) => n - 1 })._unsafeUnwrap()).toEqual([0, 1, 2, 3, 4]);
  });

  it("乱数源が契約（[0, n) の整数）を破ると AMIDA_INVALID_RANDOM", () => {
    expect(drawPermutation(3, { randomInt: (n) => n })._unsafeUnwrapErr()).toEqual({ code: "AMIDA_INVALID_RANDOM" });
    expect(drawPermutation(3, { randomInt: () => -1 })._unsafeUnwrapErr()).toEqual({ code: "AMIDA_INVALID_RANDOM" });
    expect(drawPermutation(3, { randomInt: () => 0.5 })._unsafeUnwrapErr()).toEqual({ code: "AMIDA_INVALID_RANDOM" });
  });

  it("性質: いつも 0..n-1 の並べ替え", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: MAX_LINES }), fc.integer(), (n, seed) => {
        expect(isPermutation(drawPermutation(n, seeded(seed))._unsafeUnwrap(), n)).toBe(true);
      }),
    );
  }, PROPERTY_TIMEOUT_MS);

  it("3 本の 6 通りがどれも出る（一様に近い）", () => {
    const counts = new Map<string, number>();
    const random = seeded(42);
    for (let i = 0; i < 6000; i++) {
      const key = drawPermutation(3, random)._unsafeUnwrap().join("");
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(counts.size).toBe(6);
    for (const c of counts.values()) expect(c).toBeGreaterThan(800);
  });
});

describe("trace", () => {
  it("横線が無ければ真下に着く", () => {
    expect(trace([], 0, 3)).toEqual([0, 1, 2]);
  });

  it("横線 1 本で隣と入れ替わる", () => {
    expect(trace([{ row: 0, left: 1 }], 1, 3)).toEqual([0, 2, 1]);
  });

  it("段の順にたどる（行の並びの順ではない）", () => {
    const rungs: Rung[] = [
      { row: 1, left: 1 },
      { row: 0, left: 0 },
    ];
    // 0 → 段 0 で 1 → 段 1 で 2。1 → 0。2 → 段 1 で 1
    expect(trace(rungs, 2, 3)).toEqual([2, 0, 1]);
  });

  it("同じ隙間に 2 本続くと打ち消し合う", () => {
    expect(
      trace(
        [
          { row: 0, left: 0 },
          { row: 1, left: 0 },
        ],
        2,
        2,
      ),
    ).toEqual([0, 1]);
  });
});

describe("buildRungs", () => {
  it("恒等の並べ替えでも、全部の隙間に打ち消し合う横線がある", () => {
    const { rungs, rows } = buildRungs([0, 1, 2, 3], cycle([0]))._unsafeUnwrap();
    expect(trace(rungs, rows, 4)).toEqual([0, 1, 2, 3]);
    for (let gap = 0; gap < 3; gap++) {
      expect(rungs.filter((r) => r.left === gap).length).toBeGreaterThanOrEqual(2);
    }
  });

  it("打ち消しの 2 段は、差し込む位置によらず並べ替えを変えない（偶数と奇数の隙間の組が両方あるとき）", () => {
    // 恒等や、端だけ入れ替える並べ替えは、偶数と奇数の両方に空の隙間が残る。後の組が先の組の 2 段の間に入ると崩れる
    const perms = [[0, 1, 2], [0, 1, 2, 3, 4], [1, 0, 2, 3], [0, 1, 2, 4, 3], [0, 2, 1, 3, 4, 5]];
    for (const p of perms) {
      for (let first = 0; first < 4; first++) {
        for (let second = 0; second < 4; second++) {
          const { rungs, rows } = buildRungs(p, cycle([first, second]))._unsafeUnwrap();
          expect(trace(rungs, rows, p.length), `${p.join("")} ${first} ${second}`).toEqual(p);
        }
      }
    }
  });

  it("2 本の入れ替えは横線 1 本", () => {
    const { rungs, rows } = buildRungs([1, 0], cycle([0]))._unsafeUnwrap();
    expect(rungs).toEqual([{ row: 0, left: 0 }]);
    expect(rows).toBe(1);
  });

  it("段の番号は 0..rows-1 に収まり、空の段が無い", () => {
    const { rungs, rows } = buildRungs([3, 2, 1, 0, 4], cycle([1, 0, 2]))._unsafeUnwrap();
    for (const r of rungs) {
      expect(r.row).toBeGreaterThanOrEqual(0);
      expect(r.row).toBeLessThan(rows);
    }
    for (let row = 0; row < rows; row++) expect(rungs.some((r) => r.row === row)).toBe(true);
  });

  it("乱数源が契約を破ると AMIDA_INVALID_RANDOM（打ち消しの横線を差し込む位置を引くとき）", () => {
    expect(buildRungs([0, 1, 2], { randomInt: (n) => n })._unsafeUnwrapErr()).toEqual({ code: "AMIDA_INVALID_RANDOM" });
  });

  it("性質: たどると元の並べ替えに戻る", () => {
    fc.assert(
      fc.property(permutationArb, fc.integer(), (p, seed) => {
        const { rungs, rows } = buildRungs(p, seeded(seed))._unsafeUnwrap();
        expect(trace(rungs, rows, p.length)).toEqual(p);
      }),
      { numRuns: 300 },
    );
  }, PROPERTY_TIMEOUT_MS);

  it("性質: 同じ段の 2 本の横線は縦線を共有しない", () => {
    fc.assert(
      fc.property(permutationArb, fc.integer(), (p, seed) => {
        const { rungs } = buildRungs(p, seeded(seed))._unsafeUnwrap();
        const used = new Set<string>();
        for (const r of rungs) {
          for (const line of [r.left, r.left + 1]) {
            const key = `${r.row}:${line}`;
            expect(used.has(key)).toBe(false);
            used.add(key);
          }
        }
      }),
      { numRuns: 300 },
    );
  }, PROPERTY_TIMEOUT_MS);

  it("性質: 全部の隙間に横線が 1 本以上あり、横線は範囲内", () => {
    fc.assert(
      fc.property(permutationArb, fc.integer(), (p, seed) => {
        const { rungs, rows } = buildRungs(p, seeded(seed))._unsafeUnwrap();
        for (let gap = 0; gap < p.length - 1; gap++) {
          expect(rungs.some((r) => r.left === gap)).toBe(true);
        }
        for (const r of rungs) {
          expect(Number.isInteger(r.left) && r.left >= 0 && r.left < p.length - 1).toBe(true);
          expect(Number.isInteger(r.row) && r.row >= 0 && r.row < rows).toBe(true);
        }
      }),
      { numRuns: 300 },
    );
  }, PROPERTY_TIMEOUT_MS);
});

describe("revealDurationMs", () => {
  it("本数が増えると長くなり、上限で止まる整数", () => {
    expect(revealDurationMs(2)).toBe(2400);
    expect(revealDurationMs(10)).toBe(4000);
    expect(revealDurationMs(30)).toBe(8000);
    expect(revealDurationMs(MAX_LINES)).toBe(8000);
    for (let n = MIN_LINES; n <= MAX_LINES; n++) {
      expect(Number.isInteger(revealDurationMs(n))).toBe(true);
      expect(revealDurationMs(n)).toBeLessThanOrEqual(8000);
    }
  });
});
