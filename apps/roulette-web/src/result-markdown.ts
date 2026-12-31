/**
 * 結果の Markdown（#676）。画面の部品から切り離した純関数。#671（端末の記録）も同じ「結果の形」（`RouletteResult`）を使う。
 *
 * 形: `## 進行役ルーレットの結果（YYYY-MM-DD HH:MM）` の下に `- 項目：値`。agenda・checkin・track の `## <見出し>（日時）` にそろえる
 * （timer のまとめは `##` の無い平文の見出しで日時なし、poker の記録は各行に時刻、と形は道具ごとに違う）。
 * **日時の意味: その端末で、その結果を最初に出した時刻。** wire は決まった時刻を持たないので本当の時刻は作れない。
 * 再読み込みした人・後から入った人では、その人が結果を出した時刻になる。
 * 時計はここで読まない（`wallMs`＝壁時計の ms・`tzOffsetMin`＝UTC からの進み・分 を呼ぶ側が渡す。`Date` を使わない）。
 * 外した人・ゲストの一覧は結果ではないので書かない。
 */
import type { RouletteMode } from '@tasuki/roulette-core';
import { formatDateTime } from '@tasuki/web-kit/pure';
import { MODE_GROUPS, MODE_ONCE, MODE_ORDER, MODE_PRESS, RESULT_MD_GROUPS, RESULT_MD_HEADING, RESULT_MD_MODE, RESULT_MD_ORDER, RESULT_MD_PICKED } from './copy';

/** 画面の結果の札が見せている内容（`resultOf` が画面の値から作る）。 */
export interface RouletteResult {
  /** 決め方 */
  mode: RouletteMode;
  /** 決まった人の名前。1 回で決める・押して止めるは止まった順、順番に回すは 1 番から、組に分けるは組の順。 */
  names: readonly string[];
  /** 組に分ける（#940）ときの組ごとの名前 */
  groups?: readonly (readonly string[])[];
  /** 回転の通し番号。次に回すと変わる（コピーの部品を作り直す鍵） */
  seq: number;
}

/** 決め方の名前。記録の見出し（`result-record.ts`）も使う */
export const MODE_NAME: Record<RouletteMode, string> = {
  once: MODE_ONCE,
  order: MODE_ORDER,
  press: MODE_PRESS,
  groups: MODE_GROUPS,
};

/**
 * 名前を Markdown の 1 行の本文として安全にする。改行・連続する空白は 1 つの空白にし、
 * 強調・リンク・見出し・表・HTML・番号つきの列の始まりに読まれる記号を逃がす。
 * 行頭の `-`・`+` は箇条書きの始まりになるので逃がす（途中の `-` は保つ）。
 * `.`・`:`・`@` は、GFM の自動リンクが逃がした文字を行き先に飲み込まないために逃がす（poker の記録と同じ）。
 */
export function escapeName(name: string): string {
  return name
    .replace(/\s+/gu, ' ')
    .trim()
    .replace(/[\\`*_[\]<>#~&!.:@|()]/g, '\\$&')
    .replace(/^[-+]/, '\\$&');
}

/** `YYYY-MM-DD HH:MM`（分未満は切り捨て）。暦の計算は `@tasuki/web-kit/pure`（agenda・checkin と同じもの。#723） */
export const stampText = (wallMs: number, tzOffsetMin: number): string => formatDateTime(wallMs, tzOffsetMin);

/** 結果を Markdown にする。 */
export function resultMarkdown(result: RouletteResult, wallMs: number, tzOffsetMin: number): string {
  const names = result.names.map(escapeName);
  const head = ['## ' + RESULT_MD_HEADING + '（' + stampText(wallMs, tzOffsetMin) + '）', '', '- ' + RESULT_MD_MODE + '：' + MODE_NAME[result.mode]];
  if (result.mode === 'groups') {
    const rows = (result.groups ?? []).map((g, i) => `  ${i + 1}. ${g.map(escapeName).join('、')}`);
    return [...head, '- ' + RESULT_MD_GROUPS + '：', ...rows].join('\n');
  }
  if (result.mode === 'order') {
    return [...head, '- ' + RESULT_MD_ORDER + '：', ...names.map((n, i) => `  ${i + 1}. ${n}`)].join('\n');
  }
  if (names.length === 1) return [...head, '- ' + RESULT_MD_PICKED + '：' + names[0]].join('\n');
  return [...head, '- ' + RESULT_MD_PICKED + '：', ...names.map((n, i) => `  ${i + 1}. ${n}`)].join('\n');
}
