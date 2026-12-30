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
/** ログを誰の振りにするかの切り替え（#899） */
export const LOG_SCOPE_LABEL = 'ログに出す振り';
export const LOG_SCOPE_ALL = '全員';
export const LOG_SCOPE_MINE = '自分';
/** 「自分」で、ほかの人の行はあるが自分の行が無いとき。前に振った分が上限（200 件）で消えた後にも出るので、「まだ」と言わない */
export const LOG_MINE_EMPTY = 'ログに自分の振りはありません';
export const SECRET_ROLL_TEXT = '伏せて振った';
/** 自分の伏せた未公開の振りの印（出目は本人には見える） */
export const SECRET_MARK = '伏せ中';
export const TOTAL_LABEL = '合計';
// ── ログのリセット（#909）。消えるのは全員分なので「自分」に絞っていても同じ文 ─────────
export const LOG_CLEAR_BUTTON = 'リセット';
export const LOG_CLEAR_CONFIRM_TEXT = '全員のログを消します。元に戻せません';
export const LOG_CLEAR_YES = 'リセットする';
export const LOG_CLEAR_NO = 'やめる';
export const LOG_CLEARED = 'ログをリセットしました';
/**
 * 件数の上限の知らせ（#896）。件数は呼ぶ側が渡す。**1 行に収まる短さにする**: 見出しの行の下の 1 行ぶんの場所に出すので、
 * 2 行になると一覧が押し下がる。書き出しとリセットのボタンはすぐ上に見えているので、できることは名前だけ言う
 */
export const logNearLimitText = (limit: number): string => `もうすぐ ${limit} 件。コピーで残せます`;
export const logFullText = (limit: number): string => `直近 ${limit} 件まで。リセットできます`;
/** スクロールする領域の名前。外側の区画の名前（`LOG_HEADING`）とは別にする（名前がちょうど「ログ」の region は 1 つ） */
export const LOG_SCROLL_LABEL = 'ログの一覧';

// ── 伏せ振りの公開 ───────────────────────────────────────────
export const REVEAL_BUTTON = 'みんなに見せる';
/** 直前の札の、見える字（読み上げの名前は `REVEAL_BUTTON`） */
export const REVEAL_BUTTON_SHORT = '見せる';
export const REVEAL_CONFIRM_TEXT = '見せると、伏せた状態には戻せません';
export const REVEAL_CONFIRM_YES = '見せる';
export const REVEAL_CONFIRM_NO = 'やめる';

/** 修正値の表記（`+1`・`-2`）。0 は出さない呼び出し側の判断 */
export const modifierLabel = (modifier: number): string => (modifier >= 0 ? `+${modifier}` : `${modifier}`);

/**
 * 1 回の振りの中の集計の 1 行（面ごと）。`mean`・`median` は `formatStat` の文字列を渡す。
 * 出す場所は、出目が見えている行だけ（他人の伏せた未公開の行には出さない）
 */
export const statsText = (sides: number | string, count: number, mean: string, median: string, max: number, min: number): string =>
  `D${sides} ${count} 個: 平均 ${mean}・中央値 ${median}・最大 ${max}・最小 ${min}`;

// ── 当たりの印（ログの行・カットインの題）──────────────────────
export const CUTIN_DOUBLES = 'ゾロ目';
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
 * Markdown の表の列（順・振った人・名前・式・出目・修正値・合計・集計）
 */
export const MD_COLUMNS = ['順', '振った人', '名前', '式', '出目', '修正値', '合計', '集計'] as const;

/** 盤・ログの 1 件の見出し（振った人と式。ログは、振りに名前があれば式の前に入れる） */
export const rollLabel = (name: string, expr: string, rollName?: string): string =>
  rollName === undefined ? `${name} ${expr}` : `${name} ${rollName} ${expr}`;

// ── 直前の札・ログのタブとシート・内訳（#769）──────────────────────
export const LAST_LABEL = '直前の結果';
export const LAST_KICKER = '直前';
export const LAST_EMPTY = 'まだ振っていません';
/** タブ・ボタンの字。件数は、いま見えている行の数 */
export const logTabLabel = (count: number): string => `ログ ${count}`;
export const DETAILS_SUMMARY = '内訳';

/**
 * ログを持ち帰りに入れる帯（#766）。ログから離れた主の列にあるので、何を入れるか（ログ）を見出しで言う（読み上げの名前も同じ）。
 * ログは「自分」に絞れる（#899）が帯は全員分なので、見出しで「全員の」と言う（絞りで文を変えないので、帯の高さは動かない）。
 * 帯のボタンの字（「持ち帰りに入れる」）は部品の約束（他の道具と揃う）で、ここでは変えない
 */
export const LOG_TAKEAWAY_HEADING = '全員のログを持ち帰りに入れる';
/** ログが空で押せないときの理由（押せない理由を、離れた位置の帯のすぐ下で言う） */
export const LOG_TAKEAWAY_EMPTY = 'ログがまだ空です。振ると入れられます。';
