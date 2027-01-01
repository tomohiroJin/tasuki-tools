/**
 * 持ち出す Markdown（#956・EARS 18・`docs/adr/0040` 決定 2）。React にも I/O にも依存しない純関数。
 *
 * - `## メモ` の下に、話題ごとの `### <題>`。順はお題の一覧の順、最後にルーム全体（画面の「足す先がいちばん下」には合わせない。
 *   読む人には、場に何が出ていたかは関係が無い）。話題の分が 1 件も無ければ、話題の見出しを出さない
 * - 1 件は `- キーワード … 内容`。子は 4 字下げ。時刻は入れない。書いた人は、押す人が選んだ時だけ末尾の「（名前）」
 * - 受けるのは保存済みの一覧だけ（直しかけ・足せていない分は、そもそも渡らない）
 */
import type { MemoItem } from '@tasuki/memo-core';
import { markdownText } from '@tasuki/web-kit/pure';
import { PAGE_HEADING, ROOM_SECTION, SEPARATOR } from './copy';
import { placed, sectionsOf, type Topic } from './sections';

/** 利用者の字を 1 行にする。逃がし方は timer のまとめと同じで、URL・`1.5`・`R&D` は読める形で残る */
function inline(text: string): string {
  return markdownText(text.trim());
}

/** 行の先頭に来た字が、箇条書きの中の見出し・入れ子の箇条書き・区切り線・番号にならないようにする */
function atStart(line: string): string {
  return line.replace(/^(?=#{1,6}(\s|$)|[-+](\s|$)|-(\s*-){2,}\s*$)/, '\\').replace(/^(\d+)([.)])(?=\s|$)/, '$1\\$2');
}

/** 見出しの末尾の「#」は、見出しの閉じとして消える */
function heading(title: string): string {
  return inline(title).replace(/(^|\s)(#+)$/, '$1\\$2');
}

function line(item: MemoItem, names: boolean): string {
  const text = [item.keyword, item.body].map(inline).filter((part) => part !== '').join(` ${SEPARATOR} `);
  const by = names ? `（${inline(item.by)}）` : '';
  return `${item.parentId === null ? '' : '    '}- ${atStart(text)}${by}`;
}

export function memoMarkdown(items: readonly MemoItem[], topics: readonly Topic[], { names }: { readonly names: boolean }): string {
  const sections = sectionsOf(placed(items, topics), topics, null).filter((section) => section.items.length > 0);
  const titled = sections.some((section) => section.key !== null);
  const parts = [`## ${PAGE_HEADING}`];
  for (const section of sections) {
    if (titled) parts.push(`### ${section.title === null ? ROOM_SECTION : heading(section.title)}`);
    parts.push(section.items.map((item) => line(item, names)).join('\n'));
  }
  return parts.join('\n\n');
}
