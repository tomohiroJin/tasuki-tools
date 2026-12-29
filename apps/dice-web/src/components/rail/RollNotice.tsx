/**
 * 式の誤りと「前のダイスが止まるまで振れません」の知らせ。置き場の要素は文言が無くても残し、文言だけを入れ替える。
 * 置く場所は幅で替わる（`DiceRail`）。欄との結び付け（`errorId`）は呼ぶ側が持つ。
 * 送信が誤りで終わった時は、知らせを見える所まで送る（文字を大きくした低い画面では、見出しの行が下端の帯の裏になる）。
 */
import { useEffect, useRef } from 'react';
import { ROLLING_HINT } from '../../copy-input';
import type { RollDraft } from '../../hooks/use-roll-draft';

export function RollNotice({ roll, errorId }: { roll: RollDraft; errorId: string }) {
  const textRef = useRef<HTMLParagraphElement>(null);
  // 置き場が幅の切り替えで作り直されても、前の送信では送らない
  const seen = useRef(roll.rejected);
  useEffect(() => {
    if (roll.rejected === seen.current) return;
    seen.current = roll.rejected;
    // 見える範囲の外にあるときだけ、最小の量で送る（帯のぶんは `html` の `scroll-padding-block-end` が持つ）。動きは足さない
    textRef.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [roll.rejected]);
  return (
    <div className="dice-notice" data-slot="dice-notice">
      {roll.error !== null ? (
        <p ref={textRef} id={errorId} className="dice-notice-text ui-note ui-note--error" role="alert">
          {roll.error}
        </p>
      ) : (
        roll.rolling && <p className="dice-notice-text dice-hint ui-note">{ROLLING_HINT}</p>
      )}
    </div>
  );
}
