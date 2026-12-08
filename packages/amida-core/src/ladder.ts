/**
 * 並べ替えと横線（#735・設計 §4.4）。純粋関数だけを置く。
 *
 * - 先に**一様な並べ替え**を引き（Fisher–Yates）、それを実現する横線を組む。横線を乱数で引いてたどる形にすると、
 *   横線が少ないときに真下へ着きやすい偏りが出る（設計 §7.2 の案 B）
 * - 横線の組み立ては、隣り合う入れ替えへの分解（奇偶の交互で回すバブルソート）。1 巡で比べる組は縦線を共有しないので、
 *   1 巡がそのまま 1 段になる（同じ段で縦線を共有しない）
 * - 横線が 1 本も無い隙間には、同じ隙間に 2 段続けて引く「打ち消し合う横線」を足す（並べ替えは変わらない）
 */
import { err, ok, type Result } from "neverthrow";
import type { AmidaError } from "./errors.js";
import { MAX_REVEAL_MS, REVEAL_BASE_MS, REVEAL_PER_LINE_MS } from "./limits.js";
import { drawIndex, type RandomSource } from "./random.js";

/** 横線。縦線 `left` と `left + 1` を段 `row`（0 始まり・上から）でつなぐ。 */
export interface Rung {
  readonly row: number;
  readonly left: number;
}

export interface Ladder {
  readonly rungs: readonly Rung[];
  /** 段の数。横線の `row` は `0..rows-1` に収まる */
  readonly rows: number;
}

const invalidRandom = (): AmidaError => ({ code: "AMIDA_INVALID_RANDOM" });

/**
 * 一様な並べ替え（Fisher–Yates）。`permutation[line]` = その縦線が着く行き先の番号。
 * 末尾から降ろし、`randomInt(i + 1)` で選んだ位置と入れ替える。
 */
export function drawPermutation(lineCount: number, random: RandomSource): Result<number[], AmidaError> {
  const p = Array.from({ length: lineCount }, (_, i) => i);
  for (let i = lineCount - 1; i > 0; i--) {
    const j = drawIndex(random, i + 1);
    if (j === undefined) return err(invalidRandom());
    [p[i], p[j]] = [p[j]!, p[i]!];
  }
  return ok(p);
}

/** 奇偶の交互で回すバブルソートの入れ替えを、巡ごとの段にする（空の巡は段にしない）。 */
function sortingLayers(permutation: readonly number[]): number[][] {
  const n = permutation.length;
  // key[k] = いま縦線 k の位置に居る玉が着くべき番号。昇順に整えると、どの玉も自分の行き先に着く
  const key = [...permutation];
  const layers: number[][] = [];
  for (let round = 0; round < n; round++) {
    const layer: number[] = [];
    for (let k = round % 2; k + 1 < n; k += 2) {
      if (key[k]! > key[k + 1]!) {
        [key[k], key[k + 1]] = [key[k + 1]!, key[k]!];
        layer.push(k);
      }
    }
    if (layer.length > 0) layers.push(layer);
  }
  return layers;
}

/**
 * 並べ替えを実現する横線を組む。横線の無い隙間には、打ち消し合う 2 段を足す。
 *
 * 打ち消しの 2 段は、隙間の偶奇で 2 組に分けて（同じ組の隙間は縦線を共有しない）、**2 段を 1 つの塊のまま**乱数で選んだ位置へ差し込む。
 * 塊の間に別の段が入ると、間の横線が同じ縦線に触れて打ち消しが崩れる。
 */
export function buildRungs(permutation: readonly number[], random: RandomSource): Result<Ladder, AmidaError> {
  const n = permutation.length;
  const blocks: number[][][] = sortingLayers(permutation).map((layer) => [layer]);

  const covered = new Set(blocks.flat(2));
  const empty = Array.from({ length: Math.max(0, n - 1) }, (_, gap) => gap).filter((gap) => !covered.has(gap));
  for (const parity of [0, 1]) {
    const group = empty.filter((gap) => gap % 2 === parity);
    if (group.length === 0) continue;
    const at = drawIndex(random, blocks.length + 1);
    if (at === undefined) return err(invalidRandom());
    blocks.splice(at, 0, [group, group]);
  }

  const layers = blocks.flat();
  const rungs = layers.flatMap((layer, row) => layer.map((left): Rung => ({ row, left })));
  return ok({ rungs, rows: layers.length });
}

/** 各縦線を上からたどって着く番号の並び（`result[line]`）。範囲外の横線は無視する。 */
export function trace(rungs: readonly Rung[], rows: number, lineCount: number): number[] {
  // cols[k] = いま縦線 k の位置に居る玉（出発した縦線の番号）
  const cols = Array.from({ length: lineCount }, (_, i) => i);
  for (let row = 0; row < rows; row++) {
    for (const r of rungs) {
      if (r.row !== row || r.left < 0 || r.left + 1 >= lineCount) continue;
      [cols[r.left], cols[r.left + 1]] = [cols[r.left + 1]!, cols[r.left]!];
    }
  }
  const result = Array.from({ length: lineCount }, () => 0);
  cols.forEach((ball, k) => {
    result[ball] = k;
  });
  return result;
}

/**
 * 縦線 `line` から出発した道の、各段を**通った後**の縦線の番号（長さ `rows`）。段 `row` で、いま居る縦線に横線がつながっていれば隣へ渡る。
 * 画面が選んだ人の道を描くのに使う。`trace` と同じ横線の読み方（範囲外の横線は無視する）。
 */
export function pathOf(rungs: readonly Rung[], rows: number, lineCount: number, line: number): number[] {
  const path: number[] = [];
  let at = line;
  for (let row = 0; row < rows; row++) {
    for (const r of rungs) {
      if (r.row !== row || r.left < 0 || r.left + 1 >= lineCount) continue;
      if (r.left === at) {
        at += 1;
        break;
      }
      if (r.left + 1 === at) {
        at -= 1;
        break;
      }
    }
    path.push(at);
  }
  return path;
}

/** たどる演出の長さ（ms）。縦線の本数で決まる整数。 */
export function revealDurationMs(lineCount: number): number {
  return Math.min(MAX_REVEAL_MS, REVEAL_BASE_MS + REVEAL_PER_LINE_MS * lineCount);
}
