/**
 * 場のお題を Markdown にする（#741・持ち帰りに入れる）。React にも I/O にも依存しない純関数。
 *
 * - 形は `## お題`・空行・`### <題>`・空行・本文。見出しの段は 2 段目から始める（持ち帰りの全文は、題を 1 段目、各道具の節を 2 段目にする）
 * - 本文の見出し（行頭の `#`〜`######` と空白）は **3 段下げる**（6 段で止める）。お題の本文に `# 見出し` があっても、
 *   貼った先の全文の見出しの木（`##` の節）を崩さない。フェンスコード（```` ``` ```` と `~~~`）の中は下げない（コードの中のコメントを書き換えない）
 * - 本文のほかの文字は**書き換えない**（HTML・リンクを含めて貼る先の解釈に任せる。画面では Markdown として描かず、玄関は読むだけの欄に出す）
 * - 題は 1 行にして、Markdown の記号を逃がす（記号の組は他の道具の書き出しと同じ。リンク・強調・見出し・表に読まれない）
 */
import type { Topic } from '@tasuki/topic-core';
import { TOPIC_MD_HEADING } from './copy';

/** 本文の見出しを下げる段数。 */
const HEADING_SHIFT = 3;
const MAX_HEADING_LEVEL = 6;

/** 題を Markdown の本文として安全にする。改行は空白 1 つ、記号は逃がす。 */
function escapeTitle(title: string): string {
  return title
    .replace(/\s*[\r\n\u2028\u2029]+\s*/g, ' ')
    .trim()
    .replace(/[\\`*_[\]<>#~&!.:@|]/g, '\\$&')
    .replace(/^[-+]/, '\\$&')
    .replace(/^(\d+)\)/, '$1\\)');
}

/** フェンスの開始・終了の行（字下げ 3 字まで・同じ字が 3 つ以上）。 */
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
/** 見出しの行（字下げ 3 字まで・`#` が 1〜6 個・その後ろが空白か行末）。 */
const HEADING = /^( {0,3})(#{1,6})(?=[ \t]|$)/;

/** 本文の見出しを下げる。フェンスの中は触らない。 */
function shiftHeadings(body: string): string {
  let fence: string | null = null;
  return body
    .split('\n')
    .map((line) => {
      const f = FENCE.exec(line);
      if (fence !== null) {
        // 開いた種類と同じ字で、開いた長さ以上の行で閉じる（閉じの行に説明は付けられない）
        if (f !== null && f[1]![0] === fence[0] && f[1]!.length >= fence.length && line.trim() === f[1]) fence = null;
        return line;
      }
      if (f !== null) {
        fence = f[1]!;
        return line;
      }
      const h = HEADING.exec(line);
      if (h === null) return line;
      const level = Math.min(MAX_HEADING_LEVEL, h[2]!.length + HEADING_SHIFT);
      return h[1]! + '#'.repeat(level) + line.slice(h[0].length);
    })
    .join('\n');
}

export function topicMarkdown(topic: Pick<Topic, 'title' | 'body'>): string {
  const head = `## ${TOPIC_MD_HEADING}\n\n### ${escapeTitle(topic.title)}`;
  const body = shiftHeadings(topic.body.replace(/\r\n?/g, '\n')).trimEnd();
  return body === '' ? head : `${head}\n\n${body}`;
}
