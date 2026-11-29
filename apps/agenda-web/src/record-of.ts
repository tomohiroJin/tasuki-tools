/**
 * 終了の一覧から端末の記録（#671）を作る純関数。文は「Markdown でコピー」（`summaryMarkdown`）と同じで、ここに別の計算を書かない。
 *
 * 記録に残すのは、見出し（会の名前）・文・残した時刻だけ。ルームのコード・ルーム名・接続の情報は使わない・残さない（`docs/adr/0011`）。
 * 同じ結果を二重に残さない判断は保存の層（`storage/records.ts` の `addRecord`）が持つ。
 */
import type { AgendaView } from '@tasuki/agenda-core';
import { RECORDS_UNTITLED } from './copy';
import type { AgendaRecord } from './storage/records';
import { summaryMarkdown, type SummaryMoment } from './summary-markdown';

const MIN = 60_000;

export function recordOf(view: AgendaView, at: SummaryMoment, savedAtMs: number): AgendaRecord {
  const title = view.title.trim();
  return {
    id: `r-${savedAtMs}`,
    savedAtMs,
    title: title === '' ? RECORDS_UNTITLED : title,
    markdown: summaryMarkdown(view, at),
  };
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** 一覧の日時「2026-11-23 14:05」。`tzOffsetMin` は UTC からの進み（分）。端末の時間帯は呼ぶ側が渡す */
export function whenTextOf(ms: number, tzOffsetMin: number): string {
  const d = new Date(ms + tzOffsetMin * MIN);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
}
