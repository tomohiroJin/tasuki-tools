/**
 * 端末（IndexedDB）に保存された完成記録を、いまの形へ畳む（#91・spec §5.5・E18）。
 *
 * #91 PR 3 より前の記録は `problemTitle`（必須）と `language` / `difficulty` を持つ。
 * いまの記録は `topicTitle`（null 可）を持つ。**`topicTitle` の有無で見分ける** ——
 * null を「無い」と取り違えると、お題なしの新しい記録を旧い記録として読んでしまう。
 */
import {
  EXTENSION_KINDS,
  EXTENSION_MINUTES,
  EXTENSION_PER_TURN,
  type AgentWaitRecord,
  type CompletionRecord,
  type ExtensionRecord,
} from "@tasuki/timer-core";

export function normalizeStoredRecord(raw: unknown): CompletionRecord | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || typeof r.completedAt !== "number") return null;
  if (typeof r.elapsedSeconds !== "number" || typeof r.totalSwitches !== "number") return null;
  // **要素の型が合わない配列は、記録ごと外す。** 要素だけを落とすと `members` と
  // `driverCounts` の添字がずれ、別人の回数が別人の名前の横に並ぶ（`ui/Summary.tsx`）。
  if (!isStringArray(r.members)) return null;
  if (r.driverCounts !== undefined && !isNumberArray(r.driverCounts)) return null;
  const topicTitle =
    "topicTitle" in r
      ? (typeof r.topicTitle === "string" ? r.topicTitle : null)
      : (typeof r.problemTitle === "string" ? r.problemTitle : null);
  return {
    id: r.id,
    ...(typeof r.roomId === "string" ? { roomId: r.roomId } : {}),
    topicTitle,
    elapsedSeconds: r.elapsedSeconds,
    members: [...r.members],
    totalSwitches: r.totalSwitches,
    completedAt: r.completedAt,
    ...(isNumberArray(r.driverCounts) ? { driverCounts: [...r.driverCounts] } : {}),
    ...(typeof r.rounds === "number" ? { rounds: r.rounds } : {}),
    ...extensionFrom(r.extension, r.members.length),
    ...agentWaitFrom(r.agentWait),
  };
}

/** 記録のエージェント待ち（#938）。形が合わないときは項目ごと外す（記録は残す） */
function agentWaitFrom(raw: unknown): { agentWait?: AgentWaitRecord } {
  if (typeof raw !== "object" || raw === null) return {};
  const { count, totalSeconds } = raw as Record<string, unknown>;
  if (!isNonNegative(count) || count < 1 || !isNonNegative(totalSeconds)) return {};
  return { agentWait: { count, totalSeconds } };
}

/**
 * 記録の延長のルール（#742）を、知っている項目だけで読む。無い・形が合わないときは項目ごと外す
 * （**記録は残す**。`counts` の長さが `members` と違うと別人の回数が並ぶので、そのときも `extension` だけを落とす）。
 */
function extensionFrom(raw: unknown, memberCount: number): { extension?: ExtensionRecord } {
  if (typeof raw !== "object" || raw === null) return {};
  const e = raw as Record<string, unknown>;
  const p = e.policy;
  if (typeof p !== "object" || p === null) return {};
  const policy = p as Record<string, unknown>;
  const kind = (EXTENSION_KINDS as readonly unknown[]).includes(policy.kind) ? (policy.kind as ExtensionRecord["policy"]["kind"]) : null;
  if (kind === null) return {};
  if (!(EXTENSION_MINUTES as readonly unknown[]).includes(policy.minutes)) return {};
  if (!(EXTENSION_PER_TURN as readonly unknown[]).includes(policy.perTurn)) return {};
  if (!isNumberArray(e.counts) || e.counts.length !== memberCount || e.counts.some((n) => !(n >= 0))) return {};
  if (!isNonNegative(e.totalCount) || !isNonNegative(e.totalSeconds) || !isNonNegative(e.overtimeSeconds)) return {};
  return {
    extension: {
      policy: { kind, minutes: policy.minutes as number, perTurn: policy.perTurn as number },
      counts: [...e.counts],
      totalCount: e.totalCount,
      totalSeconds: e.totalSeconds,
      overtimeSeconds: e.overtimeSeconds,
    },
  };
}

function isNonNegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

/**
 * IndexedDB から読んだ値の列を、いまの形の記録の列へ畳む（#91・E18）。
 * 読めない値は一覧から外す。`loadRecords` はこれを通して返す。
 */
export function recordsFromStore(raw: readonly unknown[]): CompletionRecord[] {
  return raw.map(normalizeStoredRecord).filter((r): r is CompletionRecord => r !== null);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((m) => typeof m === "string");
}

function isNumberArray(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((n) => typeof n === "number");
}
