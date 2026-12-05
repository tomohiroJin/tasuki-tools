/**
 * 盤とログ（振りの結果）の文言（#725）。**書体の base 層に収める**（`tests/copy-fits-font-base.test.ts` が測る）。
 * 画面（`.tsx`）に文言を直書きしない。名前などを差し込む関数は純粋に保つ（文字列と数だけを引数にとる）。
 * 共通の文言（見出し・色の名前・面の表記）は `copy.ts`。
 */

import type { DiceCutInKind } from '@tasuki/dice-core';

// ── 盤 ───────────────────────────────────────────────────────
export const STAGE_LABEL = 'ダイスの数字';
export const STAGE_EMPTY = 'まだ振られていません';
/** 転がっている間の札の数字の代わり（止まったら数字になる） */
export const PENDING_VALUE = '…';
/** 他人の伏せた未公開の振りの札 */
export const HIDDEN_VALUE = '？';

// ── ログ ─────────────────────────────────────────────────────
export const LOG_HEADING = 'ログ';
export const LOG_EMPTY = 'まだ振られていません';
export const SECRET_ROLL_TEXT = 'ふせて振った';
/** 自分の伏せた未公開の振りの印（出目は本人には見える） */
export const SECRET_MARK = 'ふせ中';
export const TOTAL_LABEL = '合計';
/** スクロールする領域の名前。外側の区画の名前（`LOG_HEADING`）とは別にする（名前がちょうど「ログ」の region は 1 つ） */
export const LOG_SCROLL_LABEL = 'ログの一覧';

// ── 伏せ振りの公開 ───────────────────────────────────────────
export const REVEAL_BUTTON = 'みんなに見せる';
export const REVEAL_CONFIRM_TEXT = '見せると、ふせた状態には戻せません';
export const REVEAL_CONFIRM_YES = '見せる';
export const REVEAL_CONFIRM_NO = 'やめる';

/** 修正値の表記（`+1`・`-2`）。0 は出さない呼び出し側の判断 */
export const modifierLabel = (modifier: number): string => (modifier >= 0 ? `+${modifier}` : `${modifier}`);

/**
 * 1 回の振りの中の集計の 1 行（面ごと）。`mean`・`median` は `formatStat` の文字列を渡す。
 * 出す場所は、出目が見えている行だけ（他人の伏せた未公開の行には出さない）
 */
export const statsText = (sides: number | string, count: number, mean: string, median: string, max: number, min: number): string =>
  `D${sides} ${count}つ: 平均 ${mean}・中間値 ${median}・最大 ${max}・最少 ${min}`;

// ── 当たりの印（ログの行・カットインの題）──────────────────────
// 「個」「央」「小」「目」は書体の base 層に無いので、「つ」「中間値」「最少」「同じ数」に言い換えている
export const CUTIN_DOUBLES = '同じ数';
export const CUTIN_ALL_MAX = '全部最大';
export const CUTIN_ALL_MIN = '全部 1';
/** 判定の種類（`dice-core` の `cutInKindOf`）ごとの文言 */
export const CUTIN_TITLES: Record<DiceCutInKind, string> = {
  'all-max': CUTIN_ALL_MAX,
  'all-min': CUTIN_ALL_MIN,
  doubles: CUTIN_DOUBLES,
};

/** カットインの上の小さな英字の見出し */
export const CUTIN_KICKER = 'DICE';

// ── 出力（Markdown でコピー・CSV で保存。うちわけの文言に揃える）──────
export const COPY_BUTTON = 'Markdown でコピー';
export const COPY_DONE = 'コピーしました';
export const COPY_FAILED = 'コピーできませんでした。下の欄から選んでコピーしてください。';
export const COPY_MANUAL_FIELD = 'ダイスのログの Markdown';
export const CSV_BUTTON = 'CSV で保存';
export const CSV_DONE = '保存しました';
/** Markdown の見出し（`## ダイスのログ（2026-12-05 14:05）`） */
export const MD_HEADING = 'ダイスのログ';
/**
 * Markdown の表の列（順・振った人・式・出た数・足す数・合計・集計）。
 * 「目」「修」は書体の base 層に無いので、「出目」は「出た数」、「修正値」は「足す数」に言い換えている
 */
export const MD_COLUMNS = ['順', '振った人', '式', '出た数', '足す数', '合計', '集計'] as const;

/** 盤・ログの 1 件の見出し（名前と式） */
export const rollLabel = (name: string, expr: string): string => `${name} ${expr}`;
