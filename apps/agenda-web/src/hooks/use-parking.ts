/**
 * 「あとで話す」置き場の画面の状態（#942）。開閉・打ちかけの字・返事の待ち・読み上げを持つ。
 *
 * **画面が入れ替わっても持ち続けるので、ルームの画面（`AgendaRoom`）が持つ。**
 *
 * 返事の見分け: フレームは他の人の操作でも届くので、「新しい id で、送った字と同じ 1 件」が現れたら自分の分と読む。
 * 送ったら欄はすぐ空にし、失敗・切断のときは欄が空なら字を戻す（次を打ち始めていれば上書きしない）。
 */
import { useEffect, useRef, useState } from 'react';
import { agendaErrorMessageFor, checkParkingText, type ParkedItem } from '@tasuki/agenda-core';
import { useMediaQuery } from '@tasuki/web-kit/room';
import { PARKING_PLACED_ANNOUNCE, parkingAddedAnnounce, SUMMARY_SEPARATOR } from '../copy';

/** 段組みになる幅では開いた形、狭い幅ではたたんだ形で始める（`.ui-workspace` の段組みの境と同じ） */
const WIDE_QUERY = '(width >= 64rem)';

export interface ParkingState {
  readonly open: boolean;
  toggle(): void;
  readonly text: string;
  setText(text: string): void;
  /** 足せなかった理由（無ければ空） */
  readonly reason: string;
  /** 返事を待っている */
  readonly waiting: boolean;
  submit(): void;
  /** polite の領域で読み上げる文 */
  readonly announcement: string;
}

export function useParking({
  items,
  canOperate,
  failures,
  onPark,
}: {
  items: readonly ParkedItem[];
  canOperate: boolean;
  failures: number;
  onPark: (text: string) => void;
}): ParkingState {
  const wide = useMediaQuery(WIDE_QUERY);
  const [chosen, setChosen] = useState<boolean | null>(null);
  const [text, setTextState] = useState('');
  const [reason, setReason] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  /** 送って、まだ一覧に現れていない字 */
  const sentRef = useRef<string | null>(null);
  const knownRef = useRef<ReadonlySet<string> | null>(null);

  useEffect(() => {
    const known = knownRef.current;
    knownRef.current = new Set(items.map((i) => i.id));
    // 最初の一覧は読み上げない
    if (known === null) return;
    const added = items.filter((i) => !known.has(i.id));
    if (added.length === 0) return;
    const sent = sentRef.current;
    const mine = sent === null ? undefined : added.find((i) => i.text === sent);
    if (mine !== undefined) {
      sentRef.current = null;
      setWaiting(false);
      // 切断で戻した字が実は届いていたときは、欄から下ろす
      setTextState((t) => (t === sent ? '' : t));
    }
    const others = added.filter((i) => i !== mine);
    setAnnouncement(others.length === 0 ? PARKING_PLACED_ANNOUNCE : parkingAddedAnnounce(others.map((i) => i.text).join(SUMMARY_SEPARATOR)));
  }, [items]);

  /** 返事を待つのをやめ、欄が空なら送った字を戻す */
  const release = (): void => {
    const sent = sentRef.current;
    if (sent === null) return;
    setWaiting(false);
    setTextState((t) => (t === '' ? sent : t));
  };

  useEffect(() => {
    release();
    // 失敗は届かなかったと分かるので、後の同じ字を自分の分と読まない
    sentRef.current = null;
  }, [failures]);

  useEffect(() => {
    if (!canOperate) release();
  }, [canOperate]);

  const open = chosen ?? wide;
  return {
    open,
    toggle: () => setChosen(!open),
    text,
    setText: (next) => {
      setTextState(next);
      setReason('');
    },
    reason,
    waiting,
    submit: () => {
      if (!canOperate || waiting) return;
      const checked = checkParkingText(items.length, text);
      if (checked.isErr()) {
        setReason(agendaErrorMessageFor(checked.error));
        return;
      }
      sentRef.current = checked.value;
      setWaiting(true);
      setReason('');
      setTextState('');
      onPark(checked.value);
    },
    announcement,
  };
}
