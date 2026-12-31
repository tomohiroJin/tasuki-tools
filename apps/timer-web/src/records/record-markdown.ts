import type { CompletionRecord } from "@tasuki/timer-core";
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

function escapeMarkdownText(text: string): string {
  return text
    // 単語中の下線は強調にならない。表示名や URL をそのまま保つ。
    .replace(/(?<=[\p{L}\p{N}])(_+)(?=[\p{L}\p{N}])|[<>[\]*_`~\\]/gu, (symbol, wordUnderscores: string | undefined) =>
      wordUnderscores ?? `\\${symbol}`,
    )
    // R&D などの & は保ち、Markdown で文字参照として読まれる形だけを保護する。
    .replace(/&(?=(?:[a-z][a-z0-9]*|#[0-9]+|#x[0-9a-f]+);)/gi, "\\&");
}

function urlWithoutTrailingPunctuation(token: string): string {
  let depth = 0;
  let end = 0;
  for (let i = 0; i < token.length; i++) {
    const char = token[i];
    if (char === "(") depth++;
    if (char === ")") {
      if (depth === 0) break;
      depth--;
    }
    if (depth === 0) end = i + 1;
  }
  return token.slice(0, end).replace(/[.,;:!?]+$/, "");
}

function markdownText(text: string): string {
  const line = text.replace(/\s*[\r\n\u2028\u2029]+\s*/g, " ");
  // 自動リンクの構文で囲み、エスケープや隣の本文がリンクの行き先に入るのを防ぐ。
  // 空白と日本語の句読点を境界にし、対応する丸括弧は URL 内に残す。
  let markdown = "";
  let plainTextStart = 0;
  for (const match of line.matchAll(/(?<![a-z0-9])https?:\/\/[^\s\p{Cc}<>"'`\\「」『』（）【】、。！？；：]+/giu)) {
    const url = urlWithoutTrailingPunctuation(match[0]);
    if (!URL.canParse(url)) continue;
    // URL として消費しなかった部分は、続く本文とまとめてエスケープする。
    markdown += escapeMarkdownText(line.slice(plainTextStart, match.index)) + `<${url}>`;
    plainTextStart = match.index + url.length;
  }
  return markdown + escapeMarkdownText(line.slice(plainTextStart));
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
