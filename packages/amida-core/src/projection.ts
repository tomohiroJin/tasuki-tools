/**
 * 受け手へ配る写し（#735・設計 §6.2）。**伏せた行き先と、開く前の対応が wire へ出ないことの要**。
 *
 * - 伏せていて選ぶ段なら、`destinations` を**キーごと作らない**（空の配列や `null` で埋めない。`undefined` も代入しない）
 * - 選ぶ段では `result` のキーを作らない（下の位置 → 行き先の対応 `slots` も、列 → 行き先の `permutation` も状態にまだ無い）。
 *   横線（`ladder`）は選ぶ段から配る（公開の情報。#764）
 * - 経過は送る時点の `elapsedMs`（整数に切り捨て、0〜`durationMs` に収める）。絶対時刻は配らない
 */
import type { AmidaState, RevealResult, Round } from "./amida.js";
import { quotaOf } from "./amida.js";
import type { Rung } from "./ladder.js";

export interface LineView {
  owner: string | null;
}

export interface LadderView {
  rungs: Rung[];
  rows: number;
}

export interface ResultView {
  permutation: number[];
  /** `slots[下の位置]` = 行き先の番号 */
  slots: number[];
  owners: string[];
  drawnOwners: string[];
  durationMs: number;
  elapsedMs: number;
}

export interface RoundView {
  seq: number;
  phase: Round["phase"];
  hidden: boolean;
  lineCount: number;
  quota: number;
  members: { id: string; name: string }[];
  lines: LineView[];
  startedBy: { id: string; name: string };
  /** 横線。選ぶ段から配る */
  ladder: LadderView;
  /** 伏せていて選ぶ段のときはキーが無い */
  destinations?: (string | null)[];
  /** 開いた後だけある */
  result?: ResultView;
}

function resultOf(reveal: RevealResult, nowMs: number): ResultView {
  return {
    permutation: [...reveal.permutation],
    slots: [...reveal.slots],
    owners: [...reveal.owners],
    drawnOwners: [...reveal.drawnOwners],
    durationMs: reveal.durationMs,
    elapsedMs: Math.min(reveal.durationMs, Math.max(0, Math.floor(nowMs - reveal.revealedAt))),
  };
}

/**
 * `viewerId` は受け手（いまはどの受け手にも同じ写しを返す。受け手ごとに配る配線の形を、checkin・dice と揃えるために受ける）。
 */
export function toView(s: AmidaState, _viewerId: string, nowMs: number): RoundView | null {
  const round = s.round;
  if (round === null) return null;

  const base: RoundView = {
    seq: round.seq,
    phase: round.phase,
    hidden: round.hidden,
    lineCount: round.claims.length,
    quota: quotaOf(round.claims.length, round.members.length),
    members: round.members.map((m) => ({ id: m.id, name: m.name })),
    lines: round.claims.map((owner) => ({ owner })),
    startedBy: { id: round.startedBy.id, name: round.startedBy.name },
    ladder: { rungs: round.ladder.rungs.map((r) => ({ row: r.row, left: r.left })), rows: round.ladder.rows },
  };
  const showDestinations = !round.hidden || round.phase === "revealed";
  const withDestinations = showDestinations ? { ...base, destinations: [...round.destinations] } : base;
  return round.phase === "revealed" ? { ...withDestinations, result: resultOf(round.reveal, nowMs) } : withDestinations;
}
