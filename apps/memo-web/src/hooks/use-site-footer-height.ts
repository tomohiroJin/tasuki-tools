/**
 * サイトのフッターの高さを CSS の変数（`--memo-footer`）へ渡す（#956・設計 §11）。
 *
 * 画面 1 枚分（`.memo-page`）は「窓の高さ − フッター」で、持ち出しはその下に置く。フッターは幅と字の大きさで折り返して
 * 高さが替わる（幅 320px で 2 行）ので、決まった値では引けない。
 */
import { useLayoutEffect } from 'react';

export function useSiteFooterHeight(): void {
  useLayoutEffect(() => {
    // フッターは App の外（`main.tsx`）にある。無い環境（単体の試験）では何もしない
    const footer = document.querySelector<HTMLElement>('.ui-site-footer');
    if (footer === null || typeof ResizeObserver === 'undefined') return;
    const root = document.documentElement;
    const apply = (): void => root.style.setProperty('--memo-footer', `${footer.getBoundingClientRect().height}px`);
    const observer = new ResizeObserver(apply);
    observer.observe(footer);
    apply();
    return () => {
      observer.disconnect();
      root.style.removeProperty('--memo-footer');
    };
  }, []);
}
