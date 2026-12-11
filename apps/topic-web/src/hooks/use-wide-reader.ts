import { useSyncExternalStore } from 'react';

/** 読む面が脇の列で画面に留まる幅（部品 `layout.css` の 64rem と同じ）。 */
const WIDE_QUERY = '(min-width: 64rem)';

function subscribe(notify: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
  const mql = window.matchMedia(WIDE_QUERY);
  mql.addEventListener('change', notify);
  return () => mql.removeEventListener('change', notify);
}

function snapshot(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  return window.matchMedia(WIDE_QUERY).matches;
}

/**
 * 読む面が 64rem 以上か。マッチメディアが無い環境（単体の試験）では広いとして扱う。
 * 持ち帰りの帯を札の中（広い）に置くか札の下（狭い）に置くかの切り替えに使う（#766 の 6 回目）。
 */
export function useWideReader(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => true);
}
