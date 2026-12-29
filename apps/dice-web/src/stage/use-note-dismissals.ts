/**
 * 閉じた知らせの記録（#898）。同期フックの層。
 *
 * **舞台（`StageHost`）の外で持つ**（`DiceRoom` が持つ）。舞台が作り直されても、同じページの中では同じ理由の知らせを出さないため。
 * 「動きを減らす」の分は端末にも覚える（`storage/stage-note.ts`）。
 */
import { useCallback, useState } from 'react';
import { isReducedMotionNoteDismissed, saveReducedMotionNoteDismissed } from '../storage/stage-note';
import type { FallbackReason } from './stage-mode';

export interface NoteDismissals {
  readonly dismissed: ReadonlySet<FallbackReason>;
  readonly dismiss: (reason: FallbackReason) => void;
}

export function useNoteDismissals(): NoteDismissals {
  const [dismissed, setDismissed] = useState<ReadonlySet<FallbackReason>>(() => new Set<FallbackReason>(isReducedMotionNoteDismissed() ? ['reducedMotion'] : []));
  const dismiss = useCallback((reason: FallbackReason) => {
    setDismissed((previous) => new Set(previous).add(reason));
    if (reason === 'reducedMotion') saveReducedMotionNoteDismissed();
  }, []);
  return { dismissed, dismiss };
}
