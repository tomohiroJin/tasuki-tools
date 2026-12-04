/**
 * 画面の文言（#725）。**書体の base 層に収める**（`tests/copy-fits-font-base.test.ts` が測る）。
 * 画面（`.tsx`）に文言を直書きしない。名前などを差し込む関数は純粋に保つ。
 */
import type { DiceColor, DiceSides } from '@tasuki/dice-core';

export const PAGE_HEADING = 'ダイス';

/** 操作の失敗の一言を閉じる */
export const CLOSE_BUTTON = '閉じる';

/** 参加の失敗のうち、サーバーの文言を持たない（または空の）ときの既定。 */
export const DEFAULT_ERROR_TEXT = '操作を完了できませんでした';

// 混雑で参加を拒まれたとき。**poker の「混み合っています」を写さない**（「混」「雑」が base 層外）
export const RETRY_WAITING_TEXT = '参加を待っています。自動で入り直しています…';
export const RETRY_EXHAUSTED_TEXT = '参加できません。時間をおいてから再読込してください';

// ── 振る ─────────────────────────────────────────────────────
export const NOTATION_LABEL = '式';
export const NOTATION_PLACEHOLDER = '2D6+3';
export const NOTATION_HINT = '例: 2D6+3（D のあとが面の数）';
// 「伏」「転」「盤」は base 層の外なので、ひらがな・別の語で言い換える（書体を作り直さない）
export const SECRET_LABEL = 'ふせて振る';
export const ROLL_BUTTON = '振る';
export const ROLLING_HINT = '前のダイスが止まるまで振れません';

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
export const ROLLING_TEXT = 'ころがっています…';
export const TOTAL_LABEL = '合計';

/** ダイスの色の名前。色だけに頼らず、札・ログに名前でも出す */
export const COLOR_NAMES: Readonly<Record<DiceColor, string>> = {
  ruby: 'ルビー',
  sapphire: 'サファイア',
  emerald: 'エメラルド',
  amethyst: 'アメジスト',
  amber: 'アンバー',
  clear: 'クリア',
};

/** 面の数の表記（`D6`）。英字なので base 層の外に出ない */
export const sidesLabel = (sides: DiceSides): string => `D${sides}`;

/** 修正値の表記（`+1`・`-2`）。0 は出さない呼び出し側の判断 */
export const modifierLabel = (modifier: number): string => (modifier >= 0 ? `+${modifier}` : `${modifier}`);

/** 札・ログの 1 個分の読み上げ用の名前 */
export const dieLabel = (sides: DiceSides, colorName: string): string => `${sidesLabel(sides)} ${colorName}`;

/** 盤・ログの 1 件の見出し（名前と式） */
export const rollLabel = (name: string, expr: string): string => `${name} ${expr}`;
