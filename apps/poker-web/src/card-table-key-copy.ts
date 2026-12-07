// 隠しモードのキーボード操作の文言（#743）。テーブルの部品と一緒に遅延読み込みの塊へ入る
// （**`CardTable.tsx` と `card-table-keys.ts` 以外から import しない**。初回の塊に入れない）。
//
// 書体の base 層に収まる字だけで書く（`tests/keyboard-copy-fits-font-base.test.ts`）。
// 接続していないときの理由は見積もりと同じ字（`keyboard-copy.ts` の `REASON_OFFLINE`。初回の塊にあるので、そちらを読む）。
import type { PlayingCard } from '@tasuki/poker-core';
import { cardSpeech } from './card-table-copy';
import type { KeyRow } from './keyboard-copy';

export const TABLE_REASON_SHOWN = '全員の手が開きました';
export const TABLE_REASON_NOT_PLAYER = 'この手には加わっていません';
export const TABLE_REASON_EXCHANGED = 'チェンジは済んでいます';
export const TABLE_REASON_NOT_SHOWN = '全員の手が開いてから押せます';
export const TABLE_REASON_WAITING = '結果を待っています';

/** 隠しモードの一覧の行。`Esc` は割り当てない（1 キーで全員のゲームを閉じない） */
export const TABLE_KEY_ROWS: readonly KeyRow[] = [
  { keys: '1〜5', label: 'チェンジするカードを選ぶ・外す' },
  { keys: 'Enter', label: '選んだカードでチェンジする（選ばなければこのまま）' },
  { keys: 'K', label: 'このまま' },
  { keys: 'A', label: 'もう一度' },
];

/** キーで手のカードを選んだ・外したときの読み上げ（`スペードのAを選びました`） */
export function pickSpeech(card: PlayingCard, picked: boolean): string {
  return `${cardSpeech(card)}を${picked ? '選びました' : '外しました'}`;
}
