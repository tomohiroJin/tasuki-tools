/**
 * 狭い幅（40rem 未満）か。狭い幅の盤は最新の振り 1 つだけ（設計 §4.5）。
 * 幅の境目は `docs/adr/0025` 決定 1 の範囲構文。幅は実行中にも変わりうるので、変化を購読する。
 */
import { useEffect, useState } from 'react';

const QUERY = '(width < 40rem)';

function read(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(QUERY).matches;
}

export function useNarrowStage(): boolean {
  const [narrow, setNarrow] = useState(read);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(QUERY);
    const onChange = (): void => setNarrow(media.matches);
    media.addEventListener('change', onChange);
    // 初回の読みから購読までの間に届いた change は落ちるので、購読の直後に読み直す
    onChange();
    return () => media.removeEventListener('change', onChange);
  }, []);
  return narrow;
}
