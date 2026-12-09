/**
 * 広い幅（64rem 以上）か。広い幅は盤の右に脇（タブとパターンの札）、積む幅は盤の下に選ぶ欄とログのシート（#769）。
 * 幅の境目は `docs/adr/0025` 決定 1 の範囲構文。幅は実行中にも変わりうるので、変化を購読する。
 * `matchMedia` を持たない環境（jsdom）では積む幅として扱う。
 */
import { useEffect, useState } from 'react';

const QUERY = '(width >= 64rem)';

function read(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(QUERY).matches;
}

export function useWideRail(): boolean {
  const [wide, setWide] = useState(read);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(QUERY);
    const onChange = (): void => setWide(media.matches);
    media.addEventListener('change', onChange);
    // 初回の読みから購読までの間に届いた change は落ちるので、購読の直後に読み直す
    onChange();
    return () => media.removeEventListener('change', onChange);
  }, []);
  return wide;
}
