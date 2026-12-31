/**
 * 待ちに入る・終わるで操作が入れ替わった直後の押し間違いを防ぐ（#938）。
 *
 * 「待ちを終える」のあった場所には「一時停止」と「エージェント待ち」が現れ、その逆も起きる。
 * 続けて押した指が別の操作を動かさないように、切り替わりから少しの間は押下を受けない。
 * `disabled` にはしない（そこにあったフォーカスが body へ落ちる）。
 */
import { useLayoutEffect, useRef } from "react";
import { AGENT_WAIT_PRESS_GUARD_MS } from "./agent-wait-view.js";

/** 返す関数で操作を包むと、`waiting` が切り替わった直後の押下を捨てる。 */
export function usePressGuard(waiting: boolean): (action: (() => void) | undefined) => () => void {
  const previous = useRef(waiting);
  const ignoreUntil = useRef(0);
  // 描いた直後、次の押下より前に締める
  useLayoutEffect(() => {
    if (previous.current === waiting) return;
    previous.current = waiting;
    ignoreUntil.current = Date.now() + AGENT_WAIT_PRESS_GUARD_MS;
  }, [waiting]);
  return (action) => () => {
    if (Date.now() >= ignoreUntil.current) action?.();
  };
}
