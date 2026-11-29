/**
 * 終了の一覧から端末の記録（#671）を作る純関数。文は「Markdown でコピー」（`summaryMarkdown`）と同じで、ここに別の計算を書かない。
 *
 * 識別（`recordIdOf`）は**写し（`AgendaView`）にある値だけ**で作る（会の名前・全体の経過・各ステップの所要）。
 * 終了した写しは経過が確定した値なので、画面を開き直しても同じ識別になり、記録が増えない。ルームのコードなど写しの外の値は使わない・残さない。
 */
import type { AgendaView } from '@tasuki/agenda-core';
import { RECORDS_UNTITLED } from './copy';
import type { AgendaRecord } from './storage/records';
import { summaryMarkdown, type SummaryMoment } from './summary-markdown';

const MIN = 60_000;

/** 同じ回を二重に残さないための識別。飛ばしたステップは所要が無いので `null` */
export function recordIdOf(view: AgendaView): string {
  return JSON.stringify([view.title, view.runElapsedMs, view.steps.map((step) => (step.skipped ? null : step.spentMs))]);
}

export function recordOf(view: AgendaView, at: SummaryMoment, savedAtMs: number): AgendaRecord {
  const title = view.title.trim();
  return {
    id: recordIdOf(view),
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
