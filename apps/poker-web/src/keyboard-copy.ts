/**
 * キーボード操作（#743）の見積もりの文言。純粋な定数と関数だけ。
 * 隠しモードの文言は遅延の塊に入れるため、ここには置かない（`card-table-key-copy.ts`）。
 *
 * 画面の字は書体の base 層に収める（`tests/keyboard-copy-fits-font-base.test.ts`）。
 * 「近」は 2026-12-08 に base 層へ足した（開くボタンの字は決めどおり「キーボードの近道」）。
 * 「☕」などは base 層に無いので使わない。
 */
import type { Card } from '@tasuki/poker-core';
import { NEXT_ITEM, REVOTE } from './estimate-copy';

/** 一覧を開くボタンの字と、一覧の見出し */
export const KEYBOARD_OPEN = 'キーボードの近道';
/** 入・切の切り替え（`aria-pressed`） */
export const KEYBOARD_TOGGLE = 'キーで操作する';
export const KEYBOARD_NOTE = '入力の欄にいる間と、ダイアログが開いている間は使えません。';

export const REASON_OFFLINE = 'いまは操作できません（接続していません）';
export const REASON_SPECTATING = '見学中は投票できません';
export const REASON_AFTER_REVEAL = '公開のあとはカードを選べません';
export const REASON_ALREADY_REVEALED = 'もう公開しています';
export const REASON_NOT_REVEALED = 'まだ公開していません';

/** 一覧の行 */
export interface KeyRow {
  readonly keys: string;
  readonly label: string;
}

export const ESTIMATE_KEY_ROWS: readonly KeyRow[] = [
  { keys: '1〜9・0', label: 'カードを選ぶ（前から順に）' },
  { keys: 'R', label: '票を公開する' },
  { keys: 'V', label: REVOTE },
  { keys: 'N', label: NEXT_ITEM },
];

/** キーで札を出したときの読み上げ（☕ は字を描くと拡張の層を取りに行くので「コーヒー」と書く） */
export function votedSpeech(card: Card): string {
  switch (card.kind) {
    case 'number':
      return `「${card.value}」を選びました`;
    case 'question':
      return '「?」を選びました';
    case 'coffee':
      return '「コーヒー」を選びました';
  }
}
