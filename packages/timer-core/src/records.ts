/**
 * 完成記録の生成
 * 要件（`docs/plans/tdd-mob-pro-timer/spec.md`）: FR-028
 */

import type { AgentWaitRecord, AgentWaitState, CompletionRecord, ServerClock } from "./aggregate.js";
import { elapsedMs, rotationEntryId } from "./aggregate.js";
import type { RotationEntry } from "./aggregate.js";
import type { ExtensionRecord, ExtensionState } from "./extension.js";
import { extensionRecordOf } from "./extension-turn.js";

/**
 * 記録の ID を作る関数。`now` を受けて `時刻36進-連番36進5桁` を返す。
 *
 * ランダムではなく単調増加にする（テスト可能性のため now + 連番）。
 */
export type RecordIdGenerator = (now: number) => string;

/**
 * 記録の ID の生成器を作る（#364）。連番は生成器ごとにクロージャへ持つ。
 *
 * かつてはモジュールの状態（`let counter`）だった。ドメインはモジュールの状態を持たない
 * （`scripts/audit-domain-side-effects.mjs`）ので、状態は呼び出し側が持つ —— 同期サーバーは
 * プロセスに 1 つ作る（`apps/tasuki-sync/src/application/handlers.ts`）。
 * **ID の形は変えない。** 利用者の端末が記録を保存するときの ID になる。
 */
export function createRecordIdGenerator(): RecordIdGenerator {
  let counter = 0;
  return (now) => {
    counter = (counter + 1) % 100000;
    return `${now.toString(36)}-${counter.toString(36).padStart(5, "0")}`;
  };
}

/**
 * 完成記録の材料になる集約の断面。
 *
 * `rotation` は**長さしか見ない**ので要素の型を問わない。サーバー側の集約
 * （`RotationEntry[]`）と wire の投影（`string[]`）のどちらでも受けるためである。
 * （#91 PR 3 より前は `apps/timer-web` も wire の投影を渡して端末で記録を組み立てていた。
 * いまは端末はサーバーの記録をそのまま保存し、呼び出し元は同期サーバーだけである。）
 */
interface RecordSource {
  session: {
    rotation: readonly unknown[];
    driverCounts: readonly number[];
    totalSwitches: number;
    /** 延長のルールと足した回数（#742）。無い古い形の断面では記録に extension を載せない */
    extension?: ExtensionState | undefined;
    /** エージェント待ち（#938）。完了の時点で待ちは締め済み（evolve の完成） */
    agentWait?: AgentWaitState | undefined;
  };
  clock: ServerClock;
}

/**
 * 完成記録を生成する
 * 所要時間は稼働区間のみ積算（停止中は含まない）SC-004
 */
export function buildCompletionRecord(
  agg: RecordSource,
  /**
   * 完了した時点のお題のタイトル。お題なしなら null（#91・spec T9）。
   * timer-core はお題の文脈を知らないので、呼び出し側（同期サーバーのアプリ層）が値として渡す。
   */
  topicTitle: string | null,
  /** ローテーション順の表示名。名簿は timer-core の外にあるので呼び出し側が解決して渡す（#95 D15） */
  memberNames: readonly string[],
  now: number,
  /** 記録の ID の生成器（{@link createRecordIdGenerator}） */
  nextId: RecordIdGenerator,
  roomId?: string,
): CompletionRecord {
  const totalElapsedMs = elapsedMs(agg.clock, now);
  const rotationLen = agg.session.rotation.length;

  return {
    id: nextId(now),
    ...(roomId !== undefined && { roomId }),
    topicTitle,
    elapsedSeconds: Math.round(totalElapsedMs / 1000),
    members: [...memberNames],
    totalSwitches: agg.session.totalSwitches,
    completedAt: now,
    // 振り返り用: ドライバー別回数（rotation と同順）と周回数。
    driverCounts: [...agg.session.driverCounts],
    rounds: rotationLen > 0 ? Math.floor(agg.session.totalSwitches / rotationLen) : 0,
    ...extensionPart(agg, now),
    ...agentWaitPart(agg.session.agentWait),
  };
}

/** 記録の `agentWait`。一度も待っていなければ載せない（#938） */
function agentWaitPart(state: AgentWaitState | undefined): { agentWait?: AgentWaitRecord } {
  if (state === undefined || state.count === 0) return {};
  return { agentWait: { count: state.count, totalSeconds: Math.round(state.totalMs / 1000) } };
}

/** 席（`RotationEntry`）の並びなら、その識別子。wire の投影（文字列）など席でない要素があれば undefined */
function seatIds(rotation: readonly unknown[]): string[] | undefined {
  const isSeat = (e: unknown): e is RotationEntry =>
    typeof e === "object" && e !== null && "kind" in e && (e.kind === "member" || e.kind === "proxy");
  return rotation.every(isSeat) ? rotation.map(rotationEntryId) : undefined;
}

/** 記録の `extension`。集約に無い・輪の要素が席でないときは載せない（#742） */
function extensionPart(agg: RecordSource, now: number): { extension?: ExtensionRecord } {
  const ids = seatIds(agg.session.rotation);
  if (agg.session.extension === undefined || ids === undefined) return {};
  return { extension: extensionRecordOf(agg.session.extension, agg.clock, now, ids) };
}
