/**
 * **字を大きくしていて**、要素の幅がその字の大きさに対して足りないかを測る（#941）。
 *
 * メディアクエリの rem は利用者がページの字を大きくしても変わらないことがあるので、実際の字の大きさ
 * （ルート要素の計算値）で割る。字を大きくすると要素の高さが変わるので、`ResizeObserver` で測り直せる。
 * ふつうの字（16px）以下では、幅によらず足りているものとする。字を大きくしても、画面の段組みを切り替える
 * メディアクエリの幅は変わらないので、同じ「rem で数えた幅」でも段が増えることがある。
 * 測れない環境（`ResizeObserver` が無い・幅が 0）でも、足りているものとする。
 */
import { useCallback, useState } from "react";

const DEFAULT_ROOT_FONT_PX = 16;

export function useNarrowInRem(limitRem: number): readonly [(element: HTMLElement | null) => (() => void) | undefined, boolean] {
  const [narrow, setNarrow] = useState(false);
  const ref = useCallback(
    (element: HTMLElement | null) => {
      if (element === null || typeof ResizeObserver === "undefined") return undefined;
      const observer = new ResizeObserver(() => {
        const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || DEFAULT_ROOT_FONT_PX;
        setNarrow(rem > DEFAULT_ROOT_FONT_PX && element.clientWidth > 0 && element.clientWidth / rem < limitRem);
      });
      observer.observe(element);
      return () => observer.disconnect();
    },
    [limitRem],
  );
  return [ref, narrow];
}
