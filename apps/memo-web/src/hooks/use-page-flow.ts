/**
 * 画面 1 枚分（`.memo-page`）が窓に収まらないかを、`data-flow` の印で持つ（#956・設計 §11）。返すのは ref。
 *
 * 収まる画面では、一覧と受け皿の端で送りをページへ渡さない（渡すと、持ち出しの分だけページが動いて入力欄がずれる）。
 * 収まらない画面（低い画面・字が大きい）はページを送って欄へ届くので、渡したままにする（`index.css`）。
 */
import { useCallback } from 'react';

export function usePageFlow(): (page: HTMLElement | null) => (() => void) | undefined {
  return useCallback((page: HTMLElement | null) => {
    if (page === null) return undefined;
    const footer = document.querySelector<HTMLElement>('.ui-site-footer');
    const apply = (): void => {
      const room = window.innerHeight - (footer?.getBoundingClientRect().height ?? 0);
      // 端数の分は収まっていると数える
      page.toggleAttribute('data-flow', page.getBoundingClientRect().height > room + 1);
    };
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(apply);
    observer?.observe(page);
    if (footer !== null) observer?.observe(footer);
    // 中身が画面より高い時は、窓を縮めても大きさが替わらない
    window.addEventListener('resize', apply);
    apply();
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', apply);
    };
  }, []);
}
