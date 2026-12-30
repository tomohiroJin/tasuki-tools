/**
 * ログを Markdown の表にする（#725・設計 §12.5）。純粋。時刻と時間帯は引数で受ける（`Date` を読まない）。
 *
 * - 列は `順 | 振った人 | 名前 | 式 | 出目 | 修正値 | 合計 | 集計`。出目は色の名前ごとに `ルビー 4 3・サファイア 6` の形
 * - **未公開の伏せた行は、出目を「伏せて振った」にし、合計と集計を空にする**（値は `export-rows.ts` が落としている。本人の端末でも）
 * - 名前・式は `escapeName` で逃がす（表の区切り `|`・改行・バッククォート・`<` が表や書式を壊さない）
 * - 日付は `@tasuki/web-kit/pure` の `formatDateTime`（checkin・roulette の Markdown と同じ手順）
 */
import { formatDateTime } from '@tasuki/web-kit/pure';
import { formatStat } from '@tasuki/dice-core';
import { COLOR_NAMES } from '../copy';
import { MD_COLUMNS, MD_HEADING, SECRET_ROLL_TEXT, modifierLabel, statsText } from '../copy-result';
import type { ExportDie, ExportRow } from './export-rows';

/**
 * 名前を Markdown の本文として安全にする（`apps/checkin-web/src/reveal-markdown.ts` の写し。決定 2）。
 * 強調・リンク・見出し・HTML・表に読まれる記号を逃がし、改行は空白にする。
 * 行頭の `-` `+` と「数字 + `)`」は箇条書き・番号付きの列に読まれるので逃がす。
 */
export function escapeName(name: string): string {
  return name
    .replace(/\s*[\r\n\u2028\u2029]+\s*/g, ' ')
    .trim()
    .replace(/[\\`*_[\]<>#~&!.:@|]/g, '\\$&')
    .replace(/^[-+]/, '\\$&')
    .replace(/^(\d+)\)/, '$1\\)');
}

/** 出目の欄。続く同じ色のダイスは 1 つの名前にまとめる（`ルビー 4 3・サファイア 6`） */
function diceCell(dice: readonly ExportDie[]): string {
  const groups: { color: string; values: number[] }[] = [];
  for (const die of dice) {
    if (die.value === undefined) continue;
    const color = COLOR_NAMES[die.color];
    const last = groups[groups.length - 1];
    if (last !== undefined && last.color === color) last.values.push(die.value);
    else groups.push({ color, values: [die.value] });
  }
  return groups.map((g) => `${g.color} ${g.values.join(' ')}`).join('・');
}

function rowOf(row: ExportRow): string {
  const hidden = row.state === 'hidden';
  const cells = [
    String(row.seq),
    escapeName(row.roller),
    escapeName(row.name ?? ''),
    escapeName(row.expr),
    hidden ? SECRET_ROLL_TEXT : diceCell(row.dice),
    row.modifier !== 0 ? modifierLabel(row.modifier) : '',
    hidden || row.total === undefined ? '' : String(row.total),
    hidden ? '' : row.summary.map((s) => statsText(s.sides, s.count, formatStat(s.mean), formatStat(s.median), s.max, s.min)).join('／'),
  ];
  return `| ${cells.join(' | ')} |`;
}

export function logMarkdown(rows: readonly ExportRow[], at: { wallMs: number; tzOffsetMin: number }): string {
  return [
    `## ${MD_HEADING}（${formatDateTime(at.wallMs, at.tzOffsetMin)}）`,
    '',
    `| ${MD_COLUMNS.join(' | ')} |`,
    `| ${MD_COLUMNS.map(() => '---').join(' | ')} |`,
    ...rows.map(rowOf),
  ].join('\n');
}
