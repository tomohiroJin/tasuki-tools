/**
 * 隠しモードの近道の判定（#743）。**純粋関数**。遅延の塊（`CardTable.tsx` だけが読む）。
 * ボタンで押せない状態では何も送らず、理由を返す。`Esc` は割り当てない。
 */
import { REASON_OFFLINE } from './keyboard-copy';
import {
  TABLE_REASON_EXCHANGED,
  TABLE_REASON_NOT_PLAYER,
  TABLE_REASON_NOT_SHOWN,
  TABLE_REASON_SHOWN,
  TABLE_REASON_WAITING,
} from './card-table-key-copy';
import type { ShortcutKey } from './shortcut-keys';

export interface TableKeyState {
  /** 全員の手が開いた */
  readonly shown: boolean;
  /** 自分の手がある（`yourHand !== null`） */
  readonly player: boolean;
  /** チェンジできる（`CardTable` の `canExchange` と同じ式） */
  readonly canExchange: boolean;
  /** 接続が開いていない（`CardTable` の `disabled`） */
  readonly offline: boolean;
  /** 送った操作の返事を待つ（`sentFor === stateKey`） */
  readonly waiting: boolean;
}

export type TableKeyAction =
  | { readonly type: 'toggle'; readonly index: number }
  | { readonly type: 'exchange' }
  | { readonly type: 'keep' }
  | { readonly type: 'again' }
  | { readonly type: 'refuse'; readonly reason: string };

const REFUSE = (reason: string): TableKeyAction => ({ type: 'refuse', reason });

/** 手の位置（0〜4）を選ぶ数字 */
const PICK_KEYS: readonly ShortcutKey[] = ['1', '2', '3', '4', '5'];

export function tableKeyAction(key: ShortcutKey, state: TableKeyState): TableKeyAction | null {
  const pickIndex = PICK_KEYS.indexOf(key);
  const isExchangeKey = pickIndex >= 0 || key === 'enter' || key === 'k';
  if (!isExchangeKey && key !== 'a') return null;
  if (state.offline) return REFUSE(REASON_OFFLINE);
  if (state.waiting) return REFUSE(TABLE_REASON_WAITING);
  if (key === 'a') return state.shown ? { type: 'again' } : REFUSE(TABLE_REASON_NOT_SHOWN);
  if (state.shown) return REFUSE(TABLE_REASON_SHOWN);
  if (!state.player) return REFUSE(TABLE_REASON_NOT_PLAYER);
  if (!state.canExchange) return REFUSE(TABLE_REASON_EXCHANGED);
  if (pickIndex >= 0) return { type: 'toggle', index: pickIndex };
  return key === 'enter' ? { type: 'exchange' } : { type: 'keep' };
}
