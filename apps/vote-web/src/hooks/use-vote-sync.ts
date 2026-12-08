/**
 * 投票の同期フック（#573）。
 *
 * **この画面の同期フックはこの 1 本だけである**（`docs/adr/0015` MUST 2）。画面（`.tsx`）は
 * `@tasuki/sync-client` を直接 import せず、ここが返す値と操作だけを使う。
 *
 * - 接続・参加・失敗の扱い・混雑のやり直しは `@tasuki/web-kit/sync` の `useToolRoomSync` が持つ。
 *   ここが持つのは、`vote` フレーム（受け手ごとの見え方）とコマンドだけ。状態は受けた形のまま持つ（加工・補完しない）
 * - **送ったコマンドの返事（結果を映した `vote` フレームか失敗）が来るまで `sending` を立てる。** 画面は同じボタンを二重に押させない
 *   （ダイスの「振る」の直しと同じ）。名簿の変化や他の人の操作で届いたフレームでは下ろさない（見分けは `pending-reply.ts`）。
 *   返事が来ないまま切れて入り直したら（`room.joined`）下ろす（固まらない）
 * - 操作の失敗の文は、**自分が次の操作を送ったとき**に下ろす（`useToolRoomSync` の `send` が消す）。
 *   他の人の操作で届いたフレームでは消さない（読む前に消さない。checkin-web と同じ考え方）
 * - 切断中に押された操作は入り直しより先に届いて `NOT_IN_ROOM` になるので、画面は押させない（`joined` を見る）
 * - サーバーの失敗（`VOTE_ALREADY_OPEN` ほか）は、フレームの `message` を画面にそのまま出す（文言の正本は vote-core）
 */
import { useMemo, useRef, useState } from 'react';
import { takeawayPutCommand, type DepartureReason, type RoomCall } from '@tasuki/room-core';
import type { TakeawayPort } from '@tasuki/web-kit/room';
import { buildSyncUrl, type ConnectionNoticeKind, type ConnectionStatus } from '@tasuki/sync-client';
import { useToolRoomSync } from '@tasuki/web-kit/sync';
import type { PollView, VoteCommand, VoteView } from '@tasuki/vote-core';
import { DEFAULT_ERROR_TEXT, RETRY_EXHAUSTED_TEXT, RETRY_WAITING_TEXT } from '../copy';
import type { OpenInput } from '../draft';
import { isReplyTo, pendingFor, type Pending, type SentCommand } from '../pending-reply';
import { parseVoteRoomCall, parseVoteTakeawayReceipt, parseVoteWebMessage } from '../server-message';

/** 同期サーバーへの URL。**入口は玄関と同じ `/ws` で、ツールはクエリが宣言する**。 */
export function voteSyncUrl(location: { protocol: string; host: string }): string {
  return buildSyncUrl(location, 'vote');
}

const TEXTS = {
  defaultError: DEFAULT_ERROR_TEXT,
  retryWaiting: RETRY_WAITING_TEXT,
  retryExhausted: RETRY_EXHAUSTED_TEXT,
} as const;

export interface VoteSync {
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
  /** 自分に見える投票の状態（最初の `vote` フレームまで null） */
  readonly vote: VoteView | null;
  /** 送ってから返事（`vote` フレームか失敗）がまだ届いていない（同じボタンを二重に押させない） */
  readonly sending: boolean;
  readonly error: string | null;
  readonly retryNotice: string | null;
  clearError(): void;
  /** 呼びかけの知らせ（最新の 1 つ・#677）。無ければ null */
  readonly call: RoomCall | null;
  dismissCall(): void;
  /** 持ち帰りに入れる口（#741） */
  readonly takeaway: TakeawayPort;
  /** 投票を始める（前後の空白は呼ぶ側が落としてある） */
  openPoll(input: OpenInput): void;
  /** 票を入れる（入れ直しも同じ）。`seq` は見ている投票の番号 */
  castVote(seq: number, choices: readonly number[]): void;
  /** 開票する。`seq` は見ている投票の番号 */
  closePoll(seq: number): void;
}

export function useVoteSync(roomCode: string): VoteSync {
  const [vote, setVote] = useState<VoteView | null>(null);
  /** いま見えている投票（送った時点の見え方から返事の手がかりを作る） */
  const pollRef = useRef<PollView | null>(null);
  /** 自分の操作を送ってから、その返事（結果を映したフレームか失敗）をまだ受けていない。手がかりつき */
  const pendingRef = useRef<Pending | null>(null);
  /** 画面が見る「送信中」（二重押しを止める）。返事（vote フレーム・失敗）か入り直し（`room.joined`）で下りる */
  const [sending, setSending] = useState(false);

  const room = useToolRoomSync({
    roomCode,
    syncUrl: voteSyncUrl,
    parseCall: parseVoteRoomCall,
    takeaway: { encode: takeawayPutCommand, parseReceipt: parseVoteTakeawayReceipt },
    parse: parseVoteWebMessage,
    texts: TEXTS,
    onFrame: (msg, handlers) => {
      switch (msg.type) {
        case 'vote':
          setVote(msg.state);
          pollRef.current = msg.state.poll;
          // 名簿の変化・他の人の操作でも届くので、自分のコマンドの結果を映したときだけ返事とみなす（#573 の /code-review）。
          // 失敗の表示も、自分の次の操作が通ったときだけ下ろす（他の人の操作で届いた分では下ろさない）
          if (pendingRef.current !== null && isReplyTo(pendingRef.current, msg.state.poll)) {
            handlers.clearError();
            pendingRef.current = null;
            setSending(false);
          }
          return;
        case 'room.joined':
          // 返事が来ないまま切れて入り直したら、送信中のまま固まらない（切断中に送った操作は届かない）
          pendingRef.current = null;
          setSending(false);
          handlers.joined(msg);
          return;
        case 'error':
          pendingRef.current = null;
          setSending(false);
          handlers.failed(msg.code, msg.message);
          return;
        default:
          return;
      }
    },
  });

  const { send } = room;

  const actions = useMemo(() => {
    const sendCommand = (cmd: VoteCommand, sent: SentCommand): void => {
      pendingRef.current = pendingFor(sent, pollRef.current);
      setSending(true);
      send(cmd as unknown as Record<string, unknown>);
    };
    return {
      openPoll: (input: OpenInput) =>
        sendCommand(
          {
            command: 'vote.open',
            question: input.question,
            options: [...input.options],
            multiple: input.multiple,
            visibility: input.visibility,
          },
          { command: 'open' },
        ),
      castVote: (seq: number, choices: readonly number[]) =>
        sendCommand({ command: 'vote.cast', seq, choices: [...choices] }, { command: 'cast', seq, choices }),
      closePoll: (seq: number) => sendCommand({ command: 'vote.close', seq }, { command: 'close', seq }),
    };
  }, [send]);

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
      vote,
      sending,
      error: room.error,
      retryNotice: room.retryNotice,
      clearError: room.clearError,
      call: room.call,
      dismissCall: room.dismissCall,
      takeaway: room.takeaway,
      ...actions,
    }),
    [room, vote, sending, actions],
  );
}
