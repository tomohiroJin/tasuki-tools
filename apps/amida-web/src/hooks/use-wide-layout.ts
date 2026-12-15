import { useEffect, useState } from 'react';

/** 64rem 以上（ノート・デスクトップ）。CSS の `@media (width >= 64rem)` と同じ境目（結果の段の持ち帰りの帯の置き場がこれで変わる） */
const QUERY = '(min-width: 64rem)';

function read(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(QUERY).matches;
}

/**
 * 広い幅（64rem 以上）か。結果の段の持ち帰りの帯を、広い幅では枠の下の帯の中、狭い幅では枠の下に置くのに使う（#784・設計 §9.2）。
 * CSS だけで切り替えると、同じ部品が DOM に 2 つ残る（読み上げ・検索に 2 つ出る）ので、描くのは 1 か所だけにする。
 * 測れない環境（試験）は狭い幅として扱う。
 */
export function useWideLayout(): boolean {
  const [wide, setWide] = useState(read);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(QUERY);
    const onChange = (): void => setWide(media.matches);
    onChange();
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);
  return wide;
}
