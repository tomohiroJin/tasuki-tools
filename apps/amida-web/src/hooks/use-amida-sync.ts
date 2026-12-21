/**
 * あみだくじの同期フック（#735）。
 *
 * **この画面の同期フックはこの 1 本だけである**（`docs/adr/0015` MUST 2）。画面（`.tsx`）は
 * `@tasuki/sync-client` を直接 import せず、ここが返す値と操作だけを使う。
 *
 * - 接続・参加・失敗の扱い・混雑のやり直しは `@tasuki/web-kit/sync` の `useToolRoomSync` が持つ（dice と同じ）。
 *   ここが持つのは、`amida` フレーム（全体のスナップショット）とコマンドだけ
 * - **様子と受け取った時刻は組で持ち、`amida` フレームを受けるたびに取り直す。** 開いた後のフレームは送る時点の経過（`elapsedMs`）を運ぶ
 * - 操作の失敗の文は、**自分が次の操作を送ったあとの最初の `amida` フレーム**で下ろす（他の人の操作で届いたフレームで、読む前に消さない）
 * - 送ってから返事（フレームか失敗）が届くまでは「送信中」。画面は押させない（二重押し）。入り直しでも下ろす。
 *   **用意の書き換え（`draft`）だけは送信中にしない**（返事を待たない・#784）
 * - エラーフレームの文言は amida-core の `amidaErrorMessageFor`（`server-message.ts` の `amidaErrorText`）
 */
import { useMemo, useRef, useState } from 'react';
import type { AmidaCommand } from '@tasuki/amida-core';
import { takeawayPutCommand, type DepartureReason, type RoomCall } from '@tasuki/room-core';
import type { TakeawayPort } from '@tasuki/web-kit/room';
import { buildSyncUrl, type ConnectionNoticeKind, type ConnectionStatus } from '@tasuki/sync-client';
import { useToolRoomSync } from '@tasuki/web-kit/sync';
import { DEFAULT_ERROR_TEXT, RETRY_EXHAUSTED_TEXT, RETRY_WAITING_TEXT } from '../copy';
import {
  amidaErrorText,
  parseAmidaRoomCall,
  parseAmidaTakeawayReceipt,
  parseAmidaWebMessage,
  type AmidaAck,
  type AmidaSnapshot,
} from '../server-message';

/** 同期サーバーへの URL。**入口は玄関と同じ `/ws` で、ツールはクエリが宣言する**。 */
export function amidaSyncUrl(location: { protocol: string; host: string }): string {
  return buildSyncUrl(location, 'amida');
}

const TEXTS = {
  defaultError: DEFAULT_ERROR_TEXT,
  retryWaiting: RETRY_WAITING_TEXT,
  retryExhausted: RETRY_EXHAUSTED_TEXT,
} as const;

/** 用意の書き換え（`amida.draft` の引数）。行き先の行・外した人・伏せる設定を丸ごと送る */
/** 受けた返事（`n` は受けた順。同じ番号・結果でも新しい返事と見分ける） */
export interface AmidaAckState extends AmidaAck {
  readonly n: number;
}

export interface DraftRequest {
  readonly rows: readonly { readonly id: string; readonly name: string; readonly count: number }[];
  readonly excluded: readonly string[];
  /** ゲスト（ルームにいない人・#786） */
  readonly guests: readonly { readonly id: string; readonly name: string }[];
  readonly hidden: boolean;
}

export interface AmidaSync {
  readonly status: ConnectionStatus;
  readonly notice: ConnectionNoticeKind;
  /** この接続で `room.joined` を受け取ったか（再接続で下りる） */
  readonly joined: boolean;
  readonly gone: boolean;
  readonly needsHub: boolean;
  readonly departed: DepartureReason | null;
  readonly inviteUrl: string;
  /** 自分の参加者 ID（参加の応答で分かる） */
  readonly selfId: string | null;
  /** あみだの様子（最初の `amida` フレームまで null） */
  readonly amida: AmidaSnapshot | null;
  /** その様子を受け取った時刻（`performance.now()`） */
  readonly receivedAt: number;
  /** 送ってから返事がまだ届いていない（押させない） */
  readonly sending: boolean;
  /** 用意の書き換えへの、いちばん新しい返事（番号つき）。同じ返事でも新しい値で来る（`n` が進む） */
  readonly ack: AmidaAckState | null;
  readonly error: string | null;
  readonly retryNotice: string | null;
  clearError(): void;
  readonly call: RoomCall | null;
  dismissCall(): void;
  /** 持ち帰りに入れる口（#741） */
  readonly takeaway: TakeawayPort;
  /** 用意を丸ごと置き換える。**返事を待たない**（送信中にしない。打つたびに欄が押せなくなるため）。`seq` は送り手が付ける通し番号で、返事（`ack`）が運んでくる */
  draft(request: DraftRequest, seq: number): void;
  /** 共有の用意から始める。画面に出ていた用意の版（`rev`）と、割り振る人の ID を運ぶ */
  start(rev: number, members: readonly string[]): void;
  claim(line: number): void;
  unclaim(line: number): void;
  fill(): void;
  swap(a: number, b: number): void;
  reset(): void;
}

export function useAmidaSync(roomCode: string): AmidaSync {
  // 様子と受け取った時刻は**組で持つ**（別々に更新すると、新しい様子なのに古い時刻を読む窓ができる）。
  const [slot, setSlot] = useState<{ snapshot: AmidaSnapshot; receivedAt: number } | null>(null);
  /** 自分の操作を送ってから、その返事（フレームか失敗）をまだ受けていない */
  const awaitingReplyRef = useRef(false);
  /** 「始める」を送ったあと、回が始まる（または失敗が届く）まで待つ。ほかの人の用意のフレームでは下ろさない（二度押しで 2 通送らない） */
  const awaitingStartRef = useRef(false);
  const [awaiting, setAwaiting] = useState(false);
  /** 用意の書き換えへの、いちばん新しい返事 */
  const [ack, setAck] = useState<AmidaAckState | null>(null);
  const ackCount = useRef(0);

  const room = useToolRoomSync({
    roomCode,
    syncUrl: amidaSyncUrl,
    parseCall: parseAmidaRoomCall,
    takeaway: { encode: takeawayPutCommand, parseReceipt: parseAmidaTakeawayReceipt },
    parse: parseAmidaWebMessage,
    texts: TEXTS,
    onFrame: (msg, handlers) => {
      switch (msg.type) {
        case 'amida':
          setSlot({ snapshot: msg.state, receivedAt: performance.now() });
          // 失敗の表示は、自分の次の操作が通ったときだけ下ろす（他の人の操作で届いた分では下ろさない）
          if (awaitingStartRef.current && msg.state.round === null) return;
          if (awaitingReplyRef.current) handlers.clearError();
          awaitingReplyRef.current = false;
          awaitingStartRef.current = false;
          setAwaiting(false);
          return;
        case 'amida.ack':
          // 返事は番号で受ける（失敗のフレームは、用意の書き換えの返事とは数えない。理由を出すだけ）
          ackCount.current += 1;
          setAck({ ...msg.ack, n: ackCount.current });
          return;
        case 'room.joined':
          // 返事が来ないまま切れて入り直したら、送信中のまま固まらない（切断中に送った操作は届かない）
          awaitingReplyRef.current = false;
          awaitingStartRef.current = false;
          setAwaiting(false);
          handlers.joined(msg);
          return;
        case 'error':
          awaitingReplyRef.current = false;
          awaitingStartRef.current = false;
          setAwaiting(false);
          handlers.failed(msg.code, amidaErrorText(msg.code, msg.message));
          return;
        default:
          return;
      }
    },
  });

  const { send } = room;

  const commands = useMemo(() => {
    const dispatch = (command: AmidaCommand): void => {
      awaitingReplyRef.current = true;
      setAwaiting(true);
      send(command as unknown as Record<string, unknown>);
    };
    return {
      // 用意の書き換えは返事（フレーム）を待たない。`awaiting` を立てると、打つたびに入力の欄が押せなくなる（設計 §5.2）
      draft: (request: DraftRequest, seq: number) =>
        send({
          command: 'amida.draft',
          seq,
          rows: request.rows.map((row) => ({ id: row.id, name: row.name, count: row.count })),
          excluded: [...request.excluded],
          guests: request.guests.map((guest) => ({ id: guest.id, name: guest.name })),
          hidden: request.hidden,
        } satisfies AmidaCommand as unknown as Record<string, unknown>),
      start: (rev: number, members: readonly string[]) => {
        awaitingStartRef.current = true;
        dispatch({ command: 'amida.start', rev, members: [...members] });
      },
      claim: (line: number) => dispatch({ command: 'amida.claim', line }),
      unclaim: (line: number) => dispatch({ command: 'amida.unclaim', line }),
      fill: () => dispatch({ command: 'amida.fill' }),
      swap: (a: number, b: number) => dispatch({ command: 'amida.swap', a, b }),
      reset: () => dispatch({ command: 'amida.reset' }),
    };
  }, [send]);

  return useMemo(
    () => ({
      status: room.status,
      notice: room.notice,
      joined: room.joined,
      gone: room.gone,
      needsHub: room.needsHub,
      departed: room.departed,
      inviteUrl: room.inviteUrl,
      selfId: room.selfId,
      amida: slot?.snapshot ?? null,
      receivedAt: slot?.receivedAt ?? 0,
      sending: awaiting,
      error: room.error,
      ack,
      retryNotice: room.retryNotice,
      clearError: room.clearError,
      call: room.call,
      dismissCall: room.dismissCall,
      takeaway: room.takeaway,
      ...commands,
    }),
    [room, slot, awaiting, ack, commands],
  );
}
