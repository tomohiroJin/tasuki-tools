/**
 * ダイスの同期フック（#725）。
 *
 * **この画面の同期フックはこの 1 本だけである**（`docs/adr/0015` MUST 2）。画面（`.tsx`）は
 * `@tasuki/sync-client` を直接 import せず、ここが返す値と操作だけを使う。
 *
 * - 接続・参加・失敗の扱い・混雑のやり直しは `@tasuki/web-kit/sync` の `useToolRoomSync` が持つ。
 *   ここが持つのは、`dice` フレーム（受け手ごとの見え方）とコマンドだけ
 * - **見え方と受け取った時刻は組で持ち、`dice` フレームを受けるたびに取り直す。** フレームは送る時点の
 *   経過（`elapsedMs`）を運ぶので、古い基準に新しい時間を足さない
 * - 操作の失敗の文は、**自分が次の操作を送ったあとの最初の `dice` フレーム**で下ろす
 *   （他の人の振りで届いたフレームで、読む前に消さない。checkin-web と同じ考え方）
 * - 切断中に押された操作は入り直しより先に届いて `NOT_IN_ROOM` になるので、画面は押させない（`joined` を見る）
 * - サーバーは「自分の振りが転がっている間の振り」（`DICE_STILL_ROLLING`）と「振りすぎ」（`RATE_LIMITED`）を
 *   エラーフレームで返す。文言はフレームの `message` を画面にそのまま出す
 */
import { useMemo, useRef, useState } from 'react';
import type { DiceCommand, DiceView, RollSpec } from '@tasuki/dice-core';
import { takeawayPutCommand, type DepartureReason, type RoomCall } from '@tasuki/room-core';
import type { TakeawayPort } from '@tasuki/web-kit/room';
import { buildSyncUrl, type ConnectionNoticeKind, type ConnectionStatus } from '@tasuki/sync-client';
import { useToolRoomSync } from '@tasuki/web-kit/sync';
import { DEFAULT_ERROR_TEXT, RETRY_EXHAUSTED_TEXT, RETRY_WAITING_TEXT } from '../copy';
import { parseDiceRoomCall, parseDiceTakeawayReceipt, parseDiceWebMessage } from '../server-message';

/** 同期サーバーへの URL。**入口は玄関と同じ `/ws` で、ツールはクエリが宣言する**。 */
export function diceSyncUrl(location: { protocol: string; host: string }): string {
  return buildSyncUrl(location, 'dice');
}

const TEXTS = {
  defaultError: DEFAULT_ERROR_TEXT,
  retryWaiting: RETRY_WAITING_TEXT,
  retryExhausted: RETRY_EXHAUSTED_TEXT,
} as const;

export interface DiceSync {
  readonly status: ConnectionStatus;
  readonly everConnected: boolean;
  readonly failedAttempts: number;
  readonly syncStale: boolean;
  /** 接続の告知の種類（文と帯は画面が `ConnectionBanner` で描く） */
  readonly notice: ConnectionNoticeKind;
  /** この接続で `room.joined` を受け取ったか（再接続で下りる） */
  readonly joined: boolean;
  /** ルームが見つからないと分かった */
  readonly gone: boolean;
  /** 玄関へ戻す必要がある（端末に復帰の組が無い・合言葉を求められた） */
  readonly needsHub: boolean;
  /** 抜けた・外された（玄関へ理由を運んで戻す） */
  readonly departed: DepartureReason | null;
  /** このルームの参加用 URL */
  readonly inviteUrl: string;
  /** 自分に見えるダイスの状態（最初の `dice` フレームまで null） */
  readonly dice: DiceView | null;
  /** その状態を受け取った時刻（`performance.now()`）。`dice` フレームを受けるたびに更新する */
  readonly receivedAt: number;
  /** 振ってから返事（`dice` フレームか失敗）がまだ届いていない（「振る」を押させない） */
  readonly sending: boolean;
  readonly error: string | null;
  readonly retryNotice: string | null;
  clearError(): void;
  /** 呼びかけの知らせ（最新の 1 つ・#677）。無ければ null */
  readonly call: RoomCall | null;
  dismissCall(): void;
  /** 持ち帰りに入れる口（#741） */
  readonly takeaway: TakeawayPort;
  /** 振る。`secret` が真なら伏せて振る */
  roll(spec: RollSpec, secret: boolean): void;
  /** 自分の伏せた振りを公開する（`dice.reveal`）。止まっていない振り・他人の振りはサーバーが拒む */
  reveal(rollId: string): void;
}

export function useDiceSync(roomCode: string): DiceSync {
  // 見え方と受け取った時刻は**組で持つ**（別々に更新すると、新しい見え方なのに古い時刻を読む窓ができる）。
  const [slot, setSlot] = useState<{ view: DiceView; receivedAt: number } | null>(null);
  /** 自分の操作を送ってから、その返事（フレームか失敗）をまだ受けていない */
  const awaitingReplyRef = useRef(false);
  /** 画面が見る「送信中」（二重押しを止める）。返事（dice フレーム・失敗）か入り直し（`room.joined`）で下りる */
  const [awaiting, setAwaiting] = useState(false);

  const room = useToolRoomSync({
    roomCode,
    syncUrl: diceSyncUrl,
    parseCall: parseDiceRoomCall,
    takeaway: { encode: takeawayPutCommand, parseReceipt: parseDiceTakeawayReceipt },
    parse: parseDiceWebMessage,
    texts: TEXTS,
    onFrame: (msg, handlers) => {
      switch (msg.type) {
        case 'dice':
          setSlot({ view: msg.state, receivedAt: performance.now() });
          // 失敗の表示は、自分の次の操作が通ったときだけ下ろす（他の人の振りで届いた分では下ろさない）
          if (awaitingReplyRef.current) handlers.clearError();
          awaitingReplyRef.current = false;
          setAwaiting(false);
          return;
        case 'room.joined':
          // 返事が来ないまま切れて入り直したら、送信中のまま固まらない（切断中に送った操作は届かない）
          awaitingReplyRef.current = false;
          setAwaiting(false);
          handlers.joined(msg);
          return;
        case 'error':
          awaitingReplyRef.current = false;
          setAwaiting(false);
          handlers.failed(msg.code, msg.message);
          return;
        default:
          return;
      }
    },
  });

  const { send } = room;

  const roll = useMemo(
    () =>
      (spec: RollSpec, secret: boolean): void => {
        awaitingReplyRef.current = true;
        setAwaiting(true);
        const command: DiceCommand = {
          command: 'dice.roll',
          terms: spec.terms.map((term) => ({ count: term.count, sides: term.sides, color: term.color })),
          modifier: spec.modifier,
          secret,
        };
        send(command as unknown as Record<string, unknown>);
      },
    [send],
  );

  // 伏せた振りを公開する。送信中の扱いは `roll` と同じ（返事の `dice` フレームか失敗で下りる）
  const reveal = useMemo(
    () =>
      (rollId: string): void => {
        awaitingReplyRef.current = true;
        setAwaiting(true);
        const command: DiceCommand = { command: 'dice.reveal', rollId };
        send(command as unknown as Record<string, unknown>);
      },
    [send],
  );

  return useMemo(
    () => ({
      status: room.status,
      everConnected: room.everConnected,
      failedAttempts: room.failedAttempts,
      syncStale: room.syncStale,
      notice: room.notice,
      joined: room.joined,
      gone: room.gone,
      needsHub: room.needsHub,
      departed: room.departed,
      inviteUrl: room.inviteUrl,
      dice: slot?.view ?? null,
      receivedAt: slot?.receivedAt ?? 0,
      sending: awaiting,
      error: room.error,
      retryNotice: room.retryNotice,
      clearError: room.clearError,
      call: room.call,
      dismissCall: room.dismissCall,
      takeaway: room.takeaway,
      roll,
      reveal,
    }),
    [room, slot, roll, reveal, awaiting],
  );
}
