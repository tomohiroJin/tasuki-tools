/**
 * 見積もりの画面のキーボードの近道（#743。`pages/RoomPage.tsx` から出した）。
 * 入・切の状態・操作の知らせ・キーから操作への配線を持つ。
 * 判定は `../estimate-keys.ts`（純粋）、`document` の聞き手は `./use-shortcut-keys.ts`。
 */
import { useRef, useState, type MutableRefObject } from 'react';
import { estimateKeyAction } from '../estimate-keys';
import { votedSpeech } from '../keyboard-copy';
import { isOffline } from '../room-view';
import type { ShortcutKey } from '../shortcut-keys';
import { loadKeyboardEnabled, saveKeyboardEnabled } from '../storage/keyboard-pref';
import { useShortcutKeys } from './use-shortcut-keys';
import type { PokerSync } from './useSync';

export interface EstimateShortcuts {
  /** 近道が入か */
  readonly enabled: boolean;
  /** 入・切を替える */
  readonly toggle: () => void;
  /** 操作の結果・拒んだ理由を読み上げる */
  readonly announce: (text: string) => void;
  /** 読み上げる知らせ（文と通し番号） */
  readonly notice: { readonly text: string; readonly seq: number };
  /** 「次のアイテムへ」の関数を、点数を持つ帯が置く */
  readonly nextItemRef: MutableRefObject<(() => void) | null>;
}

export function useEstimateShortcuts(
  sync: Pick<PokerSync, 'snapshot' | 'status' | 'error' | 'vote' | 'reveal' | 'revote'>,
  roomId: string,
): EstimateShortcuts {
  // 入・切は端末に覚える（書けなくても画面の状態は替える）。
  // 判定は純粋関数（`estimate-keys.ts`）。操作はボタンと同じ関数を呼ぶ。「次のアイテムへ」だけは帯が持つ点数を添えるため、帯が関数を ref へ置く
  const [keyboardOn, setKeyboardOn] = useState(() => loadKeyboardEnabled());
  // 知らせは文と通し番号で持つ。同じ文が続いても要素を付け直し（`key={seq}`）、読み上げ器が毎回読めるようにする
  const [keyNotice, setKeyNoticeState] = useState({ text: '', seq: 0 });
  const setKeyNotice = (text: string): void => setKeyNoticeState((prev) => ({ text, seq: prev.seq + 1 }));
  const nextItemRef = useRef<(() => void) | null>(null);
  const toggleKeyboard = (): void => {
    const next = !keyboardOn;
    setKeyboardOn(next);
    saveKeyboardEnabled(next);
  };
  const keySnapshot = sync.snapshot;
  const keyPhase =
    sync.error?.code === 'room-not-found' || !keySnapshot || keySnapshot.roomId !== roomId
      ? 'absent'
      : keySnapshot.table
        ? 'table'
        : keySnapshot.round.status === 'voting'
          ? 'voting'
          : 'revealed';
  const onShortcut = (key: ShortcutKey): boolean => {
    const action = estimateKeyAction(key, {
      phase: keyPhase,
      offline: isOffline(sync.status),
      spectating: keySnapshot?.participants.find((p) => p.id === keySnapshot.you)?.spectator === true,
    });
    if (action === null) return false;
    if (action.type === 'refuse') {
      setKeyNotice(action.reason);
    } else if (action.type === 'vote') {
      sync.vote(action.card);
      setKeyNotice(votedSpeech(action.card));
    } else {
      setKeyNotice('');
      if (action.type === 'reveal') sync.reveal();
      else if (action.type === 'revote') sync.revote();
      else nextItemRef.current?.();
    }
    return true;
  };
  useShortcutKeys({ enabled: keyboardOn, onKey: onShortcut });

  return { enabled: keyboardOn, toggle: toggleKeyboard, announce: setKeyNotice, notice: keyNotice, nextItemRef };
}
