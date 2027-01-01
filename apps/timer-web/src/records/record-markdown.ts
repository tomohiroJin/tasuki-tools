import type { CompletionRecord } from "@tasuki/timer-core";
import { markdownText } from "@tasuki/web-kit/pure";
import { extensionCountAt, extensionSummary } from "./record-extension.js";

export const NO_TOPIC_LABEL = "お題なし";

export function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}分${String(seconds % 60).padStart(2, "0")}秒`;
}

/** エージェント待ちの 1 行（#938）。項目の無い記録（待たなかった会・古い記録）は null */
export function agentWaitLine(record: CompletionRecord): string | null {
  const wait = record.agentWait;
  return wait === undefined ? null : `エージェント待ち：${wait.count}回（合計${formatDuration(wait.totalSeconds)}）`;
}

export function formatRecordMarkdown(record: CompletionRecord): string {
  const participants = record.members.map((name, index) => {
    const count = record.driverCounts?.[index];
    const assignment = count === undefined ? "担当回数は未記録" : `担当${count}回`;
    // 時間を足した回数（#742）。足した人だけに添える
    const extended = extensionCountAt(record, index);
    return `  - 「${markdownText(name)}」（${assignment}${extended >= 1 ? `・延長${extended}回` : ""}）`;
  });
  const rounds = record.rounds === undefined ? "未記録" : `${record.rounds}周`;
  // 延長のルール（#742）。項目の無い古い記録は 0 行で、Markdown は今までと変わらない
  const ext = extensionSummary(record);
  const extensionLines = ext === null ? [] : [ext.rule, ext.extended, ext.overtime].filter((l): l is string => l !== null).map((l) => `- ${l}`);

  const waitLine = agentWaitLine(record);
  return [
    "セッションまとめ",
    "",
    `- お題：${markdownText(record.topicTitle ?? NO_TOPIC_LABEL)}`,
    `- 所要時間：${formatDuration(record.elapsedSeconds)}`,
    `- 交代回数：${record.totalSwitches}回`,
    `- 周回数：${rounds}`,
    ...extensionLines,
    ...(waitLine === null ? [] : [`- ${waitLine}`]),
    `- 参加者（${record.members.length}人）`,
    ...participants,
  ].join("\n");
}
