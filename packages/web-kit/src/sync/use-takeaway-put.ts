/**
 * 持ち帰りに入れる同期の部品（#741・`docs/adr/0040`）。道具の画面の「持ち帰りに入れる」が使う口と、その状態。
 *
 * - **溜めない。** 送るのは `sendIfOpen`（その場で送れるときだけ送る）。繋ぎ直しの後に古い中身が流れて
 *   新しい中身を上書きしない・押した人にその場で結果が分かる
 * - 送った枠は `sending`。サーバーの受け取り（`takeaway.receipt`）が届くと結果の状態に、返事の前に接続が閉じたら `failed`
 * - web-kit は wire を読まない（`audit-dependency-direction`）。命令の組み立てと上限の判定は道具の側から関数（`encode`）で受ける
 *   （room-core の `takeawayPutCommand`。上限の外なら `null`）
 * - timer・poker は `useToolRoomSync` を使わないので、自前の同期フックの中でこれを直接使う
 */
import { useCallback, useMemo, useState } from 'react';
import type { TakeawayPort, TakeawayPutStatus } from '../room/takeaway-view.js';

export interface TakeawayPutOptions {
  /** その場で送れるときだけ送る。送れたら true（`SyncConnection#sendIfOpen`）。 */
  readonly sendIfOpen: (payload: Record<string, unknown>) => boolean;
  /** 命令を作る。契約の上限の外なら null（room-core の `takeawayPutCommand`）。 */
  readonly encode: (slot: string, markdown: string) => Record<string, unknown> | null;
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
  const { sendIfOpen, encode } = options;

  const put = useCallback(
    (slot: string, markdown: string): void => {
      const command = encode(slot, markdown);
      if (command === null) {
        setStatuses((s) => ({ ...s, [slot]: 'too-large' }));
        return;
      }
      setStatuses((s) => ({ ...s, [slot]: sendIfOpen(command) ? 'sending' : 'failed' }));
    },
    [encode, sendIfOpen],
  );

  const onReceipt = useCallback((receipt: TakeawayReceiptView): void => {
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
  }, []);

  const onClosed = useCallback((): void => {
    setStatuses((s) => {
      if (!Object.values(s).includes('sending')) return s;
      const next: Record<string, TakeawayPutStatus> = {};
      for (const [slot, status] of Object.entries(s)) next[slot] = status === 'sending' ? 'failed' : status;
      return next;
    });
  }, []);

  const port = useMemo<TakeawayPort>(
    () => ({ put, statusOf: (slot) => statuses[slot] ?? 'idle' }),
    [put, statuses],
  );
  return { port, onReceipt, onClosed };
}
