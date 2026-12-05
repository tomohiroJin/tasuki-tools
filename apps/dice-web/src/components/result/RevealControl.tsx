/**
 * 伏せた振りを公開する操作（#725・設計 §4.4）。「みんなに見せる」を押すと、その場で確かめる
 * （`apps/track-web/src/components/TakeHome.tsx` の `ClearControl` と同じ作り）。
 *
 * - 確かめを開いたら安全な側（やめる）へフォーカス。閉じたら元のボタンへ戻す
 * - 切断中・送信中（`canOperate` が偽）は押せない
 * - **出すかどうか（本人の・伏せた・未公開の・止まった行か）は呼ぶ側が決める**
 */
import { useEffect, useId, useRef, useState } from 'react';
import { REVEAL_BUTTON, REVEAL_CONFIRM_NO, REVEAL_CONFIRM_TEXT, REVEAL_CONFIRM_YES } from '../../copy-result';

export function RevealControl({ canOperate, onReveal }: { canOperate: boolean; onReveal: () => void }) {
  const [asking, setAsking] = useState(false);
  const [returnFocus, setReturnFocus] = useState(false);
  const openRef = useRef<HTMLButtonElement>(null);
  const noRef = useRef<HTMLButtonElement>(null);
  const textId = useId();

  useEffect(() => {
    if (asking) noRef.current?.focus();
  }, [asking]);
  useEffect(() => {
    // 押せないボタンにはフォーカスが乗らない。すぐに受けられないときは戻すのをやめる（待ち続けない）
    if (!asking && returnFocus) {
      if (openRef.current !== null && !openRef.current.disabled) openRef.current.focus();
      setReturnFocus(false);
    }
  }, [asking, returnFocus]);

  if (!asking) {
    return (
      <button ref={openRef} type="button" className="ui-button ui-button--secondary ui-button--sm dice-reveal" disabled={!canOperate} onClick={() => setAsking(true)}>
        {REVEAL_BUTTON}
      </button>
    );
  }
  return (
    <div className="dice-reveal-confirm" role="group" aria-labelledby={textId}>
      <p id={textId} className="dice-hint">
        {REVEAL_CONFIRM_TEXT}
      </p>
      <div className="dice-reveal-actions">
        <button
          ref={noRef}
          type="button"
          className="ui-button ui-button--secondary ui-button--sm"
          onClick={() => {
            setAsking(false);
            setReturnFocus(true);
          }}
        >
          {REVEAL_CONFIRM_NO}
        </button>
        <button
          type="button"
          className="ui-button ui-button--sm"
          disabled={!canOperate}
          onClick={() => {
            setAsking(false);
            setReturnFocus(true);
            onReveal();
          }}
        >
          {REVEAL_CONFIRM_YES}
        </button>
      </div>
    </div>
  );
}
