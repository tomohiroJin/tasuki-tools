/**
 * 画面の共通の文言（#725）。**書体の base 層に収める**（`tests/copy-fits-font-base.test.ts` が測る）。
 * 画面（`.tsx`）に文言を直書きしない。名前などを差し込む関数は純粋に保つ。
 * 「振る」欄は `copy-input.ts`、盤とログは `copy-result.ts`、舞台は `copy-stage.ts`。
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

/** 札・ログの 1 個分の読み上げ用の名前 */
export const dieLabel = (sides: DiceSides, colorName: string): string => `${sidesLabel(sides)} ${colorName}`;
