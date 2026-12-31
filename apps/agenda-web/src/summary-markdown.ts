/**
 * 終了の一覧を Markdown にする（#676）。画面の部品から切り離した純関数（#671 の端末の記録も同じ形を使う）。
 *
 * 値は画面の一覧（`SummaryTable`）と同じ計算から作る（行は agenda-core の `summaryOf`・書き方は `agenda-view.ts` の
 * `clockStyleOf`・`durationClock`・`signedDuration`・`summaryTotals`）。ここに別の計算を書かない。
 * 日時は呼ぶ側が渡す（壁時計の ms と UTC からの進み・分）。端末の時計も時間帯もここでは読まない。
 */
import { summaryOf, type AgendaView, type ParkedItem } from '@tasuki/agenda-core';
import { formatDateTime } from '@tasuki/web-kit/pure';
import { clockStyleOf, durationClock, signedDuration, summaryTotals } from './agenda-view';
import {
  DRIFT_LABEL,
  PAGE_HEADING,
  PARKING_HEADING,
  PLANNED_LABEL,
  ROUNDS_UNIT,
  SKIP_BUTTON,
  SPENT_LABEL,
  SUMMARY_EXTENSION_LABEL,
  SUMMARY_STEP_LABEL,
  SUMMARY_TOTAL_LABEL,
  extensionCell,
  minutesText,
  roundHeading,
} from './copy';

const MIN = 60_000;

/** 書き出した日時。`tzOffsetMin` は UTC からの進み（分。日本時間は 540） */
export interface SummaryMoment {
  readonly wallMs: number;
  readonly tzOffsetMin: number;
}

/** 「2026-11-23 14:05」（分未満は切り捨て）。暦の計算は `@tasuki/web-kit/pure`（`Date` を使わない。#723） */
const dateTimeText = ({ wallMs, tzOffsetMin }: SummaryMoment): string => formatDateTime(wallMs, tzOffsetMin);

/**
 * 会の名前・ステップ名を Markdown の本文として安全にする。改行は空白 1 つにし、表の区切り（`|`）と、
 * 強調・リンク・見出し・HTML・自動リンクに読まれる記号を逃がす（poker の記録と同じ文字の集まり + `|`）。
 */
export function escapeSummaryText(text: string): string {
  return text.replace(/\s*[\r\n\u2028\u2029]+\s*/g, ' ').replace(/[\\\x60*_[\]<>#~&!.:@|]/g, '\\$&');
}

/** 表の 1 行。空の欄は空白 1 つ（`| |`）で書く */
const row = (cells: readonly string[]): string => `|${cells.map((cell) => (cell === '' ? ' ' : ` ${cell} `)).join('|')}|`;

/** 置き場の 1 行。行頭の字で入れ子の箇条書き（`-`・`+`・`1)`）にならないように逃がす（`1.` は記号の逃がしが受け持つ） */
const parkingLine = (item: ParkedItem): string =>
  `- ${escapeSummaryText(item.text).replace(/^[-+]/, '\\$&').replace(/^(\d+)\)/, '$1\\)')}`;

/** 「あとで話す」の節の行（#942）。一覧だけの持ち帰りは `##`、終了の一覧の末尾は `###` */
const parkingSection = (items: readonly ParkedItem[], heading: '##' | '###'): string[] => [
  `${heading} ${PARKING_HEADING}`,
  '',
  ...items.map(parkingLine),
];

/** 置き場だけの Markdown（会を終えずに持ち帰る） */
export const parkingMarkdown = (items: readonly ParkedItem[]): string => parkingSection(items, '##').join('\n');

export function summaryMarkdown(view: AgendaView, at: SummaryMoment): string {
  const summary = summaryOf(view);
  const style = clockStyleOf(view);
  const totals = summaryTotals(summary.rows);
  const withRounds = view.rounds >= 2;
  const lead = (cell: string): string[] => (withRounds ? [cell] : []);

  const header = row([...lead(ROUNDS_UNIT), SUMMARY_STEP_LABEL, PLANNED_LABEL, SUMMARY_EXTENSION_LABEL, SPENT_LABEL, DRIFT_LABEL]);
  const align = `|${withRounds ? '---|' : ''}---|---:|---:|---:|---:|`;
  const rows = summary.rows.map((r) =>
    row([
      ...lead(roundHeading(r.round)),
      escapeSummaryText(r.name),
      minutesText(r.plannedMs / MIN),
      r.extensionMs > 0 ? extensionCell(r.extensionMs / MIN) : '',
      r.skipped ? SKIP_BUTTON : durationClock(r.spentMs, style),
      signedDuration(r.diffMs, style),
    ]),
  );
  const total = row([
    ...lead(''),
    SUMMARY_TOTAL_LABEL,
    minutesText(totals.plannedMs / MIN),
    totals.extensionMs > 0 ? extensionCell(totals.extensionMs / MIN) : '',
    durationClock(totals.spentMs, style),
    signedDuration(summary.driftMs, style),
  ]);

  const title = view.title.trim() === '' ? '' : escapeSummaryText(view.title);
  return [
    `## ${PAGE_HEADING}（${dateTimeText(at)}）`,
    '',
    ...(title === '' ? [] : [`### ${title}`, '']),
    header,
    align,
    ...rows,
    total,
    ...(view.parking.length === 0 ? [] : ['', ...parkingSection(view.parking, '###')]),
  ].join('\n');
}
