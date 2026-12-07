import type { RandomSource } from "../src/index.js";

export const alice = { id: "p-alice", name: "アリス" };
export const bob = { id: "p-bob", name: "ボブ" };
export const carol = { id: "p-carol", name: "キャロル" };
export const dave = { id: "p-dave", name: "デイブ" };

/** 決まった列を順に返す乱数源（`[0, n)` に丸める）。引いた n を記録する。 */
export const cycle = (values: readonly number[]): RandomSource & { asked: number[] } => {
  let i = 0;
  const asked: number[] = [];
  return {
    asked,
    randomInt: (n) => {
      asked.push(n);
      return values[i++ % values.length]! % n;
    },
  };
};

/** いつも 0 を返す乱数源 */
export const zero: RandomSource = { randomInt: () => 0 };

/** 種つきの線形合同法（依存を足さない） */
export const seeded = (seed: number): RandomSource => {
  let x = seed >>> 0;
  return {
    randomInt: (n) => {
      x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
      return Math.floor((x / 2 ** 32) * n);
    },
  };
};
