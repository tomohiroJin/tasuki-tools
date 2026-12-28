import { useEffect, useState } from 'react';

function matches(query: string): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
}

/**
 * 媒体の問い合わせ（幅・動きを減らす設定など）に当てはまるか。実行中の変化を購読する（#856 B1）。
 * `matchMedia` を持たない環境（jsdom など）では false。
 */
export function useMediaQuery(query: string): boolean {
  const [matched, setMatched] = useState(() => matches(query));
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(query);
    const onChange = (): void => setMatched(media.matches);
    media.addEventListener('change', onChange);
    // 初回の読みから購読までの間に届いた change は落ちるので、購読の直後に読み直す（#769・#860）
    onChange();
    return () => media.removeEventListener('change', onChange);
  }, [query]);
  return matched;
}
