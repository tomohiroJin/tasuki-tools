/**
 * 「あとで話す」置き場の画面の状態（#942）。開閉・打ちかけの字・返事の待ち・読み上げを持つ。
 *
 * **画面が入れ替わっても持ち続けるので、ルームの画面（`AgendaRoom`）が持つ。**
 *
 * ## 返事の待ち
 *
 * 送っても欄の字は消さず、返事を待つ間の入力は捨てる（字を「戻す」処理を持たないため）。欄を `readOnly` にはしない
 * （フォーカスのある欄を読み取り専用にすると、モバイルのブラウザがキーボードを閉じるおそれがある）。待ちが終わるのは次のどれか。
 *
 * - 自分の 1 件（送った字と同じ字の、送る前に無かった id）が盤に現れた → 欄を空にする
 * - 置く命令に返りうる失敗が届いた → 字を残し、理由を欄のそばに出す。ほかの失敗では終えない。
 *   `PARKING_*` のほかはどの命令にも返りうるので、送ったことは忘れない（打ち切りと同じ扱い）
 * - 切断した → 待ったまま、入り直した後の**最初の盤**で決める（あれば空に、無ければ字を残して置けなかったと知らせる）
 * - `PARKING_REPLY_TIMEOUT_MS` のあいだ何も来ない（切れている間は数えない） → 字を残し、確かめられないと知らせる。
 *   送ったことは忘れない（打ち切り）。後から自分の 1 件が届いたら、欄が送ったままなら空にする
 *
 * 盤と失敗は `watchReplies` で 1 通ずつ読む（描画の値だと、1 度に届いた 2 通の先の 1 通が見えない）。
 */
import { useEffect, useRef, useState } from 'react';
import { checkParkingText, agendaErrorMessageFor, type ParkedItem } from '@tasuki/agenda-core';
import { useMediaQuery } from '@tasuki/web-kit/room';
import { PARKING_NOT_PLACED, PARKING_PLACED_ANNOUNCE, PARKING_UNCONFIRMED, parkingAddedAnnounce, SUMMARY_SEPARATOR } from '../copy';
import type { AgendaReply } from './use-agenda-sync';
import { useAnnouncer } from './use-announcer';

/** 段組みになる幅では開いた形、狭い幅ではたたんだ形で始める（`.ui-workspace` の段組みの境と同じ）。見るのは開いた時だけ（回転や拡大で、打っている欄を閉じない） */
const WIDE_QUERY = '(width >= 64rem)';

/** 返事がどうしても来ないときに待ちを解くまでの時間 */
export const PARKING_REPLY_TIMEOUT_MS = 10_000;

/** 置く命令への返事になりうる失敗（`PARKING_*` のほかに、命令の形や接続で断られるもの） */
const REFUSALS = new Set([
  'PARKING_BLANK',
  'PARKING_TOO_LONG',
  'PARKING_CONTROL',
  'PARKING_FULL',
  'INVALID_JSON',
  'INVALID_COMMAND',
  'MESSAGE_TOO_LARGE',
  'RATE_LIMITED',
  'INTERNAL_ERROR',
  'NOT_IN_ROOM',
]);

interface Pending {
  /** 送った字（前後の空白を落とした形） */
  readonly text: string;
  /** 送った時の欄の字 */
  readonly typed: string;
  /** 送る前からあった id */
  readonly known: ReadonlySet<string>;
  /** 送った後に切れた（次に届く盤で決める） */
  readonly cut: boolean;
  /** 打ち切った（欄は打てる。届いたら受け取る） */
  readonly expired: boolean;
}

/** 返事を待っている（打ち切った後は待たない） */
const inFlight = (pending: Pending | null): boolean => pending !== null && !pending.expired;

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
  watchReplies,
  onPark,
}: {
  items: readonly ParkedItem[];
  canOperate: boolean;
  watchReplies: (listener: (reply: AgendaReply) => void) => () => void;
  onPark: (text: string) => void;
}): ParkingState {
  const wide = useMediaQuery(WIDE_QUERY);
  const [open, setOpen] = useState(wide);
  const [text, setText] = useState('');
  const [reason, setReason] = useState('');
  const [waiting, setWaiting] = useState(false);
  const { announcement, announce } = useAnnouncer();
  const pendingRef = useRef<Pending | null>(null);
  /** 自分が置いた 1 件の id（ほかの人の追加と分けて読み上げる） */
  const mineRef = useRef<string | null>(null);
  const knownRef = useRef<ReadonlySet<string> | null>(null);
  const announceRef = useRef(announce);
  announceRef.current = announce;

  const settle = (): void => {
    pendingRef.current = null;
    setWaiting(false);
  };

  /** 待ちは解くが、送ったことは覚えておく（後から届いたら受け取る） */
  const expire = (why: string): void => {
    if (pendingRef.current === null) return;
    pendingRef.current = { ...pendingRef.current, expired: true };
    setWaiting(false);
    setReason(why);
  };

  const onReplyRef = useRef<(reply: AgendaReply) => void>(() => undefined);
  onReplyRef.current = (reply) => {
    const pending = pendingRef.current;
    if (reply.type === 'error') {
      // 切れた後の失敗は入り直しのもの。結果は最初の盤で決まる
      if (pending === null || pending.cut || !REFUSALS.has(reply.code)) return;
      if (reply.code.startsWith('PARKING_')) {
        settle();
        setReason(reply.message);
      } else {
        expire(reply.message);
      }
      return;
    }
    if (pending === null) return;
    const mine = reply.parking.find((i) => i.text === pending.text && !pending.known.has(i.id));
    if (mine !== undefined) {
      mineRef.current = mine.id;
      settle();
      // 打ち切った後に書き換えた字は残す（待っている間の欄は送ったままなので、空になる）
      setText((current) => (current === pending.typed ? '' : current));
      setReason('');
      announceRef.current(PARKING_PLACED_ANNOUNCE);
    } else if (pending.cut) {
      settle();
      setReason(PARKING_NOT_PLACED);
    }
  };
  useEffect(() => watchReplies((reply) => onReplyRef.current(reply)), [watchReplies]);

  useEffect(() => {
    if (canOperate || pendingRef.current === null) return;
    pendingRef.current = { ...pendingRef.current, cut: true };
  }, [canOperate]);

  useEffect(() => {
    if (!waiting || !canOperate) return;
    const timer = setTimeout(() => expire(PARKING_UNCONFIRMED), PARKING_REPLY_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [waiting, canOperate]);

  useEffect(() => {
    const known = knownRef.current;
    knownRef.current = new Set(items.map((i) => i.id));
    // 最初の一覧は読み上げない
    if (known === null) return;
    const others = items.filter((i) => !known.has(i.id) && i.id !== mineRef.current);
    if (others.length > 0) announceRef.current(parkingAddedAnnounce(others.map((i) => i.text).join(SUMMARY_SEPARATOR)));
  }, [items]);

  return {
    open,
    toggle: () => setOpen((o) => !o),
    text,
    setText: (next) => {
      // 待つ間の入力は捨てる。送った字と欄の字を揃えておく
      if (inFlight(pendingRef.current)) return;
      setText(next);
      setReason('');
    },
    reason,
    waiting,
    submit: () => {
      if (!canOperate || inFlight(pendingRef.current)) return;
      const checked = checkParkingText(items.length, text);
      if (checked.isErr()) {
        setReason(agendaErrorMessageFor(checked.error));
        return;
      }
      pendingRef.current = { text: checked.value, typed: text, known: new Set(items.map((i) => i.id)), cut: false, expired: false };
      setWaiting(true);
      setReason('');
      onPark(checked.value);
    },
    announcement,
  };
}
