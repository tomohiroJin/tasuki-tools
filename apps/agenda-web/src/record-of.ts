/**
 * 終了の一覧から端末の記録（#671）を作る純関数。文は「Markdown でコピー」（`summaryMarkdown`）と同じで、ここに別の計算を書かない。
 *
 * 記録に残すのは、見出し（会の名前）・文・残した時刻だけ。ルームのコード・ルーム名・接続の情報は使わない・残さない（`docs/adr/0011`）。
 * 同じ結果を二重に残さない判断は保存の層（`storage/records.ts` の `addRecord`）が持つ。
 */
import type { AgendaView } from '@tasuki/agenda-core';
import { RECORDS_UNTITLED } from './copy';
import { summaryMarkdown, type SummaryMoment } from './summary-markdown';

const MIN = 60_000;

/**
 * 端末の記録の 1 件。形はここ（純粋判断）が持ち、保存の層（`storage/records.ts`・端末 I/O）が読んで同じ名前で出し直す
 * （純粋判断は端末 I/O を読まない。層の向き・#723）。
 */
export interface AgendaRecord {
  /** 一覧の中での識別（消す対象を選ぶ）。残した時刻から作る */
  readonly id: string;
  /** 残した時刻（epoch ms）。並びにだけ使う */
  readonly savedAtMs: number;
  /** 一覧の 1 行に出す見出し（会の名前） */
  readonly title: string;
  /** 「Markdown でコピー」と同じ文 */
  readonly markdown: string;
}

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
