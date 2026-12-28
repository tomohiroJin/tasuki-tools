import { useEffect, useState } from 'react';
import { useCopyText } from './use-copy-text.js';

/**
 * コピーと、失敗したときに手で選ぶ欄を出すかの判定。
 *
 * `manualOpen`: 欄は、失敗した試みで開き、成功した試みで閉じる。文が変わって `state` が `idle` に戻っても、開いたまま残す
 * （選んでいる途中で欄が消えない。中身はそのときの文に差し替わる）。
 * 失敗した描画は `state` から直接開く（効果を待たない）。失敗の表示は 2 秒で消さない（`keepFailure`）。
 *
 * 開いているかは呼んだ部品が持つので、部品が外れると閉じる。外れても残したいときは、`useCopyText` を使って外で持つ。
 */
export function useManualCopy(text: string) {
  const { copy, state } = useCopyText(text, { keepFailure: true });
  const [manualKept, setManualKept] = useState(false);
  useEffect(() => {
    if (state === 'failed') setManualKept(true);
    else if (state === 'done') setManualKept(false);
  }, [state]);
  const manualOpen = state === 'failed' || (manualKept && state === 'idle');
  return { copy, state, manualOpen } as const;
}
