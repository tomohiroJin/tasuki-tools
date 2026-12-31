/**
 * 組に分ける（#940）。組の大きさを決め、直前の組と同じ 2 人の並びが最も少ない分け方を一様に引く。
 *
 * **避け方は数え上げで厳密に解く**（乱択の「たぶん見つかる」にしない）。人を「直前に同じ組だった仲間」ごとに並べ、
 * 1 人ずつ組の席へ置く。置くときに増える重なりの数は、その組にすでにいる同じ仲間の数。席の状態（残りの席数と、
 * いまの仲間が何人いるか）の集まりが同じなら残りの答えも同じなので、覚えて使い回す（最大の 24 人でも状態は小さい）。
 * 各状態で「最小の重なりの数」と「それを実現する置き方の数」を持ち、置き方の数に比例して 1 人ずつ引くと、
 * 最小の分け方がどれも同じ割合で出る。
 */
import { err, ok, type Result } from "neverthrow";
import type { RouletteError } from "./errors.js";
import type { Entry, Grouping } from "./types.js";

/**
 * 組の大きさの並び（大きい順）。どの組も 2 人以上の 2 組以上にできなければ null。
 *
 * - 組の人数で分ける: 組の数は「人数 ÷ 組の人数」を四捨五入（ちょうど半分は少ない側）し、2 より少なければ 2 にする。
 *   4 人以上なら必ず分けられる
 * - グループの数で分ける: どの組も 2 人以上にできない数は使えない
 *
 * 人数はできるだけ均等に配る（差は 1 まで）。
 */
export function groupSizesOf(n: number, { by, value }: Grouping): number[] | null {
  // 組の人数は 2 以上なので、四捨五入した組の数は「2 人ずつに分けた数」を超えない（改めて減らす段は要らない）
  const k = by === "count" ? value : Math.max(2, Math.ceil(n / value - 0.5));
  if (Math.floor(n / k) < 2) return null;
  const base = Math.floor(n / k);
  return Array.from({ length: k }, (_, i) => base + (i < n % k ? 1 : 0));
}

/** 乱数の目の細かさ。重みに比例して 1 つ選ぶときに使う */
const PICK_RESOLUTION = 2 ** 32;
/** 席の状態を 1 つの数にする（残りの席数 × この値 ＋ いまの仲間の人数。組は最大 12 人なので重ならない） */
const SEAT = 32;

interface Best {
  /** 残りの人を置くときに増える重なりの最小 */
  cost: number;
  /** 最小を実現する置き方の数 */
  ways: number;
}

/**
 * `sizes` の大きさの組に分ける。`previous` は直前の組（いない人が混ざっていてよい）。
 * 返す `repeated` は、直前と同じ組の 2 人の並びの数（避けきれるなら 0）。
 * 組の中は `people` の順、組は大きさの順で、同じ大きさなら先頭の人の順。
 * `randomInt(n)` が `[0, n)` の整数を返さなければ `INVALID_RANDOM`。
 */
export function drawGroups(
  people: readonly Entry[],
  sizes: readonly number[],
  previous: readonly (readonly Entry[])[],
  randomInt: (n: number) => number,
): Result<{ groups: Entry[][]; repeated: number }, RouletteError<"INVALID_RANDOM">> {
  // 直前に同じ組だった仲間ごとの塊。直前にいなかった人は 1 人の塊（制約が無い）
  const rest = new Set(people.map((e) => e.id));
  const clusters: string[][] = [];
  for (const group of previous) {
    const here = group.map((e) => e.id).filter((id) => rest.delete(id));
    if (here.length > 0) clusters.push(here);
  }
  for (const id of rest) clusters.push([id]);
  clusters.sort((a, b) => b.length - a.length);
  const order = clusters.flat();
  const lastOfCluster = clusters.flatMap((c) => c.map((_, i) => i === c.length - 1));

  const memo = new Map<string, Best>();
  /** 席 `seats[at]` に i 番目の人を置いた後の席。塊の最後の人なら、仲間の数を 0 に戻す */
  const place = (seats: readonly number[], at: number, i: number): number[] => {
    const next = seats.map((s, j) => (j === at ? s - SEAT + 1 : s));
    return lastOfCluster[i] === true ? next.map((s) => s - (s % SEAT)) : next;
  };
  const solve = (i: number, seats: readonly number[]): Best => {
    if (i === order.length) return { cost: 0, ways: 1 };
    const key = `${i}:${[...seats].sort((a, b) => a - b).join(",")}`;
    const known = memo.get(key);
    if (known !== undefined) return known;
    const best: Best = { cost: Infinity, ways: 0 };
    // 同じ状態の席は同じ答えになるので 1 回だけ解き、席の数を掛ける
    const tried = new Map<number, Best>();
    seats.forEach((seat, at) => {
      if (seat < SEAT) return;
      let found = tried.get(seat);
      if (found === undefined) {
        const child = solve(i + 1, place(seats, at, i));
        found = { cost: (seat % SEAT) + child.cost, ways: child.ways };
        tried.set(seat, found);
      }
      if (found.cost < best.cost) {
        best.cost = found.cost;
        best.ways = found.ways;
      } else if (found.cost === best.cost) best.ways += found.ways;
    });
    memo.set(key, best);
    return best;
  };

  let seats: number[] = sizes.map((size) => size * SEAT);
  const repeated = solve(0, seats).cost;
  const groupOf = new Map<string, number>();
  for (let i = 0; i < order.length; i++) {
    const target = solve(i, seats);
    const roll = randomInt(PICK_RESOLUTION);
    if (!Number.isInteger(roll) || roll < 0 || roll >= PICK_RESOLUTION) return err({ code: "INVALID_RANDOM" });
    let left = (roll / PICK_RESOLUTION) * target.ways;
    let chosen = -1;
    for (let at = 0; at < seats.length; at++) {
      const seat = seats[at]!;
      if (seat < SEAT) continue;
      const child = solve(i + 1, place(seats, at, i));
      if ((seat % SEAT) + child.cost !== target.cost) continue;
      chosen = at;
      left -= child.ways;
      if (left < 0) break;
    }
    groupOf.set(order[i]!, chosen);
    seats = place(seats, chosen, i);
  }

  const groups = sizes.map((_, g) => people.filter((e) => groupOf.get(e.id) === g));
  const firstAt = (group: readonly Entry[]): number => people.findIndex((e) => e.id === group[0]?.id);
  groups.sort((a, b) => b.length - a.length || firstAt(a) - firstAt(b));
  return ok({ groups, repeated });
}
