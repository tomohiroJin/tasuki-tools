/**
 * 画面の中でその場で確かめる部品の、開閉とフォーカス（#856 B3）。
 *
 * - 確かめを開いたら、安全な側（やめる。`noRef`）へフォーカスを移す
 * - `returnFocusToOpener` を呼ぶと、確かめが閉じている描画で、元のボタン（`openRef`）へ 1 回だけ戻す
 *
 * 見た目と「はい」の動きは持たない。形が同じなら `InlineConfirm` を使う。
 * 「はい」の後の戻し方を自分で決める所（うちわけの「記録を消す」）は、このフックだけを使う。
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';

export function useInlineConfirm() {
  const [asking, setAsking] = useState(false);
  const [returnFocus, setReturnFocus] = useState(false);
  const openRef = useRef<HTMLButtonElement>(null);
  const noRef = useRef<HTMLButtonElement>(null);
  const textId = useId();

  useEffect(() => {
    if (asking) noRef.current?.focus();
  }, [asking]);
  useEffect(() => {
    // 押せないボタンにはフォーカスが乗らない。すぐに受けられないときは戻すのをやめる
    // （待ち続けると、押せるようになった後に、使っていない人の元のボタンへフォーカスが飛ぶ）
    if (!asking && returnFocus) {
      if (openRef.current !== null && !openRef.current.disabled) openRef.current.focus();
      setReturnFocus(false);
    }
  }, [asking, returnFocus]);

  const open = useCallback(() => setAsking(true), []);
  const close = useCallback(() => setAsking(false), []);
  const returnFocusToOpener = useCallback(() => setReturnFocus(true), []);
  /** 閉じて、元のボタンへ戻す（「やめる」の動き） */
  const cancel = useCallback(() => {
    setAsking(false);
    setReturnFocus(true);
  }, []);

  return { asking, textId, openRef, noRef, open, close, returnFocusToOpener, cancel };
}
