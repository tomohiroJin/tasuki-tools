/**
 * フォーカスを持ったまま消えるボタンを拾う（#956）。取り外しの時の blur は React に届かないので、
 * 描いた後に「持っていたのに body に居る」なら、持ったまま消えたとする。**呼ぶ部品は、ボタンが消えても残ること**。
 * 返すのは、ボタンに付ける属性（押し続けの Enter も受けない）。
 */
import { useLayoutEffect, useRef } from 'react';
import { ignoreRepeatedEnter } from '../press-events';

export function useHeldFocus<K>(onLost: (key: K) => void) {
  const held = useRef<K | null>(null);
  useLayoutEffect(() => {
    const key = held.current;
    if (key === null || document.activeElement !== document.body) return;
    held.current = null;
    onLost(key);
  });
  return (key: K) => ({
    onKeyDown: ignoreRepeatedEnter,
    onFocus: () => {
      held.current = key;
    },
    onBlur: () => {
      held.current = null;
    },
  });
}
