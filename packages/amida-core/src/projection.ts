/**
 * 受け手へ配る写し（#735・設計 §6.2）。**伏せた行き先と、開く前の対応が wire へ出ないことの要**。
 *
 * - `destinations`（名前の並び）は選ぶ段から、どちらの設定でも載せる（名前は用意の段で全員に届いており、秘密でない。#784）
 * - 選ぶ段では `result` のキーを作らない。**`slots`（τ）は伏せない回だけ**載せる（#784）。伏せる回は `slots` も列 → 行き先の
 *   `permutation` も、全部の縦線が埋まるまで状態にも無く、キーごと作らない（`undefined` も代入しない。#764）。
 *   横線（`ladder`）は選ぶ段から配る（公開の情報。#764）
 * - 経過は送る時点の `elapsedMs`（整数に切り捨て、0〜`durationMs` に収める）。絶対時刻は配らない
 */
import type { AmidaState, RevealResult, Round } from "./amida.js";
import { quotaOf } from "./amida.js";
import type { AmidaDraft } from "./draft.js";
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
  /** 行き先の名前の並び。選ぶ段からどちらの設定でも載る */
  destinations: (string | null)[];
  /** τ（`slots[下の位置]` = 行き先の番号）。**伏せない回だけ**キーがある（選ぶ段から。画面が縦線の下に行き先を並べる） */
  slots?: number[];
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

  const base: Omit<RoundView, "destinations" | "slots" | "result"> = {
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
  const withDestinations: RoundView = { ...base, destinations: [...round.destinations] };
  const withSlots: RoundView = !round.hidden && round.slots !== null ? { ...withDestinations, slots: [...round.slots] } : withDestinations;
  return round.phase === "revealed" ? { ...withSlots, result: resultOf(round.reveal, nowMs) } : withSlots;
}

export interface DraftView {
  rows: { id: string; name: string; count: number }[];
  excluded: string[];
  /** ゲスト（ルームにいない人）。足した順 */
  guests: { id: string; name: string }[];
  hidden: boolean;
  rev: number;
  editedBy: { id: string; name: string } | null;
}

/**
 * 用意の写し（フレームの `draft`）。**用意の段（回が無いとき）だけ**載せる。回があれば undefined（フレームにキーを作らない）。
 * 受け手で変わらない（用意は全員で共有する）。配列は状態と共有しない。
 */
export function toDraftView(s: AmidaState): DraftView | undefined {
  if (s.round !== null) return undefined;
  const d: AmidaDraft = s.draft;
  return {
    rows: d.rows.map((r) => ({ id: r.id, name: r.name, count: r.count })),
    excluded: [...d.excluded],
    guests: d.guests.map((g) => ({ id: g.id, name: g.name })),
    hidden: d.hidden,
    rev: d.rev,
    editedBy: d.editedBy === null ? null : { id: d.editedBy.id, name: d.editedBy.name },
  };
}
