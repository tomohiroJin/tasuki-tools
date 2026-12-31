/**
 * polite の領域に入れる文。**前と同じ文は、一度空にしてから入れ直す**（文が変わらないと読み上げない支援技術がある）。
 * 進行の合図（`useRunSignals`）と置き場（`useParking`）が使う。
 */
import { useCallback, useEffect, useState } from 'react';

export function useAnnouncer(): { announcement: string; announce: (text: string) => void } {
  const [announcement, setAnnouncement] = useState('');
  /** 空にした後に入れる文 */
  const [pending, setPending] = useState<string | null>(null);
  const announce = useCallback(
    (text: string): void => {
      if (text === announcement) {
        setAnnouncement('');
        setPending(text);
      } else {
        setPending(null);
        setAnnouncement(text);
      }
    },
    [announcement],
  );

  // 空にした描画が DOM に載ってから、待たせた文を入れる
  useEffect(() => {
    if (pending === null || announcement !== '') return;
    setAnnouncement(pending);
    setPending(null);
  }, [pending, announcement]);

  return { announcement, announce };
}
