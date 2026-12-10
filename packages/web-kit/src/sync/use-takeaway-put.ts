/**
 * 持ち帰りに入れる同期の部品（#741・`docs/adr/0040`）。道具の画面の「持ち帰りに入れる」が使う口と、その状態。
 *
 * - **溜めない。** 送るのは `sendIfOpen`（その場で送れるときだけ送る）。繋ぎ直しの後に古い中身が流れて
 *   新しい中身を上書きしない・押した人にその場で結果が分かる
 * - 送った枠は `sending`。サーバーの受け取り（`takeaway.receipt`）が届くと結果の状態に、返事の前に接続が閉じたら `failed`。
 *   **返事が一定時間（{@link TAKEAWAY_RECEIPT_TIMEOUT_MS}）来なくても `failed`**（古い同期サーバーは受け取りを返さない）
 * - web-kit は wire を読まない（`audit-dependency-direction`）。命令の組み立てと上限の判定は道具の側から関数（`encode`）で受ける
 *   （room-core の `takeawayPutCommand`。上限の外なら `null`）
 * - timer・poker は `useToolRoomSync` を使わないので、自前の同期フックの中でこれを直接使う
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { TakeawayPort, TakeawayPutStatus } from '../room/takeaway-view.js';

/**
 * 受け取りの返事を待つ時間（ms）。これを過ぎても届かない枠は `failed`（「入れられませんでした」）に倒す。
 * 古い同期サーバーは `takeaway.put` を道具の言葉として拒み、受け取りを返さない。`sending` のまま固まって
 * ボタンも押せない状態を、利用者に見せない（#741 のレビュー）。
 */
export const TAKEAWAY_RECEIPT_TIMEOUT_MS = 10_000;

export interface TakeawayPutOptions {
  /** その場で送れるときだけ送る。送れたら true（`SyncConnection#sendIfOpen`）。 */
  readonly sendIfOpen: (payload: Record<string, unknown>) => boolean;
  /** 命令を作る。契約の上限の外なら null（room-core の `takeawayPutCommand`）。 */
  readonly encode: (slot: string, markdown: string) => Record<string, unknown> | null;
  /** 返事を待つ時間（ms）。省略時は {@link TAKEAWAY_RECEIPT_TIMEOUT_MS}。試験では短くするか、偽の時計（`vi.useFakeTimers`）で進める。 */
  readonly receiptTimeoutMs?: number;
  /** このルームのコード。口に載せて、入れた後の「持ち帰りを開く」のリンクに使う（#766）。 */
  readonly roomCode?: string;
}

/** サーバーの受け取りのうち、この部品が読む項目。 */
export interface TakeawayReceiptView {
  readonly slot?: string | undefined;
  readonly result: string;
}

export interface TakeawayPut {
  readonly port: TakeawayPort;
  /** 受け取りの返事が届いた。 */
  onReceipt(receipt: TakeawayReceiptView): void;
  /** 接続が閉じた（返事を待っている枠は届かない）。 */
  onClosed(): void;
}

/** 受け取りの結果を状態にする。知らない値は `failed`（後から値を足しても古い画面が止まらない）。 */
function statusOfResult(result: string): TakeawayPutStatus {
  switch (result) {
    case 'stored':
      return 'stored';
    case 'too-large':
      return 'too-large';
    case 'full':
      return 'full';
    case 'too-soon':
      return 'too-soon';
    default:
      return 'failed';
  }
}

type Statuses = Readonly<Record<string, TakeawayPutStatus>>;

export function useTakeawayPut(options: TakeawayPutOptions): TakeawayPut {
  const [statuses, setStatuses] = useState<Statuses>({});
  /** 枠ごとに最後に入れた（入れようとした）中身。部品が「入れた中身と今の中身」を比べる（#766 の 4 回目）。 */
  const [contents, setContents] = useState<Readonly<Record<string, string>>>({});
  const { sendIfOpen, encode, receiptTimeoutMs = TAKEAWAY_RECEIPT_TIMEOUT_MS, roomCode } = options;
  /** 枠ごとの「返事を待つ時間切れ」の予約。入れ直し・返事・閉じるで外す。 */
  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const cancelTimer = useCallback((slot: string): void => {
    const id = timers.current.get(slot);
    if (id === undefined) return;
    clearTimeout(id);
    timers.current.delete(slot);
  }, []);

  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const id of pending.values()) clearTimeout(id);
      pending.clear();
    };
  }, []);

  const put = useCallback(
    (slot: string, markdown: string): void => {
      cancelTimer(slot);
      setContents((c) => (c[slot] === markdown ? c : { ...c, [slot]: markdown }));
      const command = encode(slot, markdown);
      if (command === null) {
        setStatuses((s) => ({ ...s, [slot]: 'too-large' }));
        return;
      }
      const sent = sendIfOpen(command);
      setStatuses((s) => ({ ...s, [slot]: sent ? 'sending' : 'failed' }));
      if (!sent) return;
      timers.current.set(
        slot,
        setTimeout(() => {
          timers.current.delete(slot);
          setStatuses((s) => (s[slot] === 'sending' ? { ...s, [slot]: 'failed' } : s));
        }, receiptTimeoutMs),
      );
    },
    [encode, sendIfOpen, cancelTimer, receiptTimeoutMs],
  );

  const onReceipt = useCallback((receipt: TakeawayReceiptView): void => {
    if (receipt.slot === undefined) for (const slot of [...timers.current.keys()]) cancelTimer(slot);
    else cancelTimer(receipt.slot);
    setStatuses((s) => {
      const next: Record<string, TakeawayPutStatus> = { ...s };
      if (receipt.slot === undefined) {
        // 形が壊れた命令への返事は枠を持たない。返事を待っている枠はすべて入らなかったことにする。
        for (const [slot, status] of Object.entries(s)) if (status === 'sending') next[slot] = 'failed';
        return next;
      }
      if (s[receipt.slot] !== 'sending') return s;
      next[receipt.slot] = statusOfResult(receipt.result);
      return next;
    });
  }, [cancelTimer]);

  const onClosed = useCallback((): void => {
    for (const slot of [...timers.current.keys()]) cancelTimer(slot);
    setStatuses((s) => {
      if (!Object.values(s).includes('sending')) return s;
      const next: Record<string, TakeawayPutStatus> = {};
      for (const [slot, status] of Object.entries(s)) next[slot] = status === 'sending' ? 'failed' : status;
      return next;
    });
  }, [cancelTimer]);

  const port = useMemo<TakeawayPort>(
    () => ({
      ...(roomCode === undefined ? {} : { roomCode }),
      put,
      statusOf: (slot) => statuses[slot] ?? 'idle',
      putContentOf: (slot) => contents[slot],
    }),
    [put, statuses, contents, roomCode],
  );
  return { port, onReceipt, onClosed };
}
