/**
 * 見積もりの近道の判定（#743）。**純粋関数**。ボタンで押せない状態では何も送らず、理由を返す。
 * 隠しモードの間と入室前は null（隠しモードの近道は `card-table-keys.ts`）。
 */
import { FIBONACCI_DECK, type Card } from '@tasuki/poker-core';
import {
  REASON_AFTER_REVEAL,
  REASON_ALREADY_REVEALED,
  REASON_NOT_REVEALED,
  REASON_OFFLINE,
  REASON_SPECTATING,
} from './keyboard-copy';
import type { ShortcutKey } from './shortcut-keys';

export interface EstimateKeyState {
  /** absent = 入室前・ルームなし */
  readonly phase: 'absent' | 'voting' | 'revealed' | 'table';
  readonly offline: boolean;
  readonly spectating: boolean;
}

export type EstimateKeyAction =
  | { readonly type: 'vote'; readonly card: Card }
  | { readonly type: 'reveal' }
  | { readonly type: 'revote' }
  | { readonly type: 'next' }
  | { readonly type: 'refuse'; readonly reason: string };

const DIGITS: ReadonlySet<ShortcutKey> = new Set(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']);
const REFUSE = (reason: string): EstimateKeyAction => ({ type: 'refuse', reason });

/** `1`〜`9` は前から 1〜9 枚目、`0` は 10 枚目 */
function deckIndexOf(key: ShortcutKey): number {
  return key === '0' ? 9 : Number(key) - 1;
}

export function estimateKeyAction(key: ShortcutKey, state: EstimateKeyState): EstimateKeyAction | null {
  if (state.phase !== 'voting' && state.phase !== 'revealed') return null;
  const isDigit = DIGITS.has(key);
  if (!isDigit && key !== 'r' && key !== 'v' && key !== 'n') return null;
  if (state.offline) return REFUSE(REASON_OFFLINE);
  const voting = state.phase === 'voting';
  if (isDigit) {
    if (!voting) return REFUSE(REASON_AFTER_REVEAL);
    if (state.spectating) return REFUSE(REASON_SPECTATING);
    const card = FIBONACCI_DECK[deckIndexOf(key)];
    return card === undefined ? null : { type: 'vote', card };
  }
  if (key === 'r') return voting ? { type: 'reveal' } : REFUSE(REASON_ALREADY_REVEALED);
  if (!voting) return key === 'v' ? { type: 'revote' } : { type: 'next' };
  return REFUSE(REASON_NOT_REVEALED);
}

/** 札の位置（0 始まり）に出す番号。範囲の外は null */
export function deckKeyHint(index: number): string | null {
  if (!Number.isInteger(index) || index < 0 || index > 9) return null;
  return index === 9 ? '0' : String(index + 1);
}
