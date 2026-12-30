/**
 * 投票の同期フック（#573）。
 *
 * **この画面の同期フックはこの 1 本だけである**（`docs/adr/0015` MUST 2）。画面（`.tsx`）は
 * `@tasuki/sync-client` を直接 import せず、ここが返す値と操作だけを使う。
 *
 * - 接続・参加・失敗の扱い・混雑のやり直しは `@tasuki/web-kit/sync` の `useToolRoomSync` が持つ。
 *   ここが持つのは、`vote` フレーム（受け手ごとの見え方）・お題の一覧（`topic` フレーム。候補にするため・#423）とコマンドだけ。
 *   状態は受けた形のまま持つ（加工・補完しない）
 * - **送ったコマンドの返事（結果を映した `vote` フレームか失敗）が来るまで `sending` を立てる。** 画面は同じボタンを二重に押させない
 *   （ダイスの「振る」の直しと同じ）。名簿の変化や他の人の操作で届いたフレームでは下ろさない（見分けは `pending-reply.ts`）。
 *   返事が来ないまま切れて入り直したら（`room.joined`）下ろす（固まらない）
 * - 操作の失敗の文は、**自分が次の操作を送ったとき**に下ろす（`useToolRoomSync` の `send` が消す）。
 *   他の人の操作で届いたフレームでは消さない（読む前に消さない。checkin-web と同じ考え方）
 * - 切断中に押された操作は入り直しより先に届いて `NOT_IN_ROOM` になるので、画面は押させない（`joined` を見る）
 * - サーバーの失敗（`VOTE_ALREADY_OPEN` ほか）は、フレームの `message` を画面にそのまま出す（文言の正本は vote-core）
 */
import { useMemo, useRef, useState } from 'react';
import { takeawayPutCommand, type RoomCall } from '@tasuki/room-core';
import { buildSyncUrl } from '@tasuki/sync-client';
import { useToolRoomSync, type ToolRoomView } from '@tasuki/web-kit/sync';
import type { TopicListItem } from '@tasuki/topic-core';
import type { PollView, VoteCommand, VoteView } from '@tasuki/vote-core';
import type { OpenInput } from '../draft';
import { isReplyTo, pendingFor, type Pending, type SentCommand } from '../pending-reply';
import { parseVoteRoomCall, parseVoteTakeawayReceipt, parseVoteWebMessage } from '../server-message';

/** 同期サーバーへの URL。**入口は玄関と同じ `/ws` で、ツールはクエリが宣言する**。 */
export function voteSyncUrl(location: { protocol: string; host: string }): string {
  return buildSyncUrl(location, 'vote');
}

export interface VoteSync extends ToolRoomView<RoomCall> {
  /** 自分に見える投票の状態（最初の `vote` フレームまで null） */
  readonly vote: VoteView | null;
  /** お題の一覧（古いサーバーや、届く前は空） */
  readonly topics: readonly TopicListItem[];
  /** 送ってから返事（`vote` フレームか失敗）がまだ届いていない（同じボタンを二重に押させない） */
  readonly sending: boolean;
  /** 投票を始める（前後の空白は呼ぶ側が落としてある） */
  openPoll(input: OpenInput): void;
  /** 票を入れる（入れ直しも同じ）。`seq` は見ている投票の番号 */
  castVote(seq: number, choices: readonly number[]): void;
  /** 開票する。`seq` は見ている投票の番号 */
  closePoll(seq: number): void;
  /** 開票した順をお題の一覧に戻す（#423） */
  applyOrder(seq: number): void;
  /** 自分の「順を戻す」の返事を受けた回数（2 回目も知らせを作り直すため） */
  readonly applyReply: number;
}

export function useVoteSync(roomCode: string): VoteSync {
  const [vote, setVote] = useState<VoteView | null>(null);
  const [topics, setTopics] = useState<readonly TopicListItem[]>([]);
  /** いま見えている投票（送った時点の見え方から返事の手がかりを作る） */
  const pollRef = useRef<PollView | null>(null);
  /** 自分の操作を送ってから、その返事（結果を映したフレームか失敗）をまだ受けていない。手がかりつき */
  const pendingRef = useRef<Pending | null>(null);
  /** 画面が見る「送信中」（二重押しを止める）。返事（vote フレーム・失敗）か入り直し（`room.joined`）で下りる */
  const [sending, setSending] = useState(false);
  const [applyReply, setApplyReply] = useState(0);

  const room = useToolRoomSync({
    roomCode,
    syncUrl: voteSyncUrl,
    parseCall: parseVoteRoomCall,
    takeaway: { encode: takeawayPutCommand, parseReceipt: parseVoteTakeawayReceipt },
    parse: parseVoteWebMessage,
    onFrame: (msg, handlers) => {
      switch (msg.type) {
        case 'vote':
          setVote(msg.state);
          pollRef.current = msg.state.poll;
          // 名簿の変化・他の人の操作でも届くので、自分のコマンドの結果を映したときだけ返事とみなす（#573 の /code-review）。
          // 失敗の表示も、自分の次の操作が通ったときだけ下ろす（他の人の操作で届いた分では下ろさない）
          if (pendingRef.current !== null && isReplyTo(pendingRef.current, msg.state.poll)) {
            handlers.clearError();
            if (pendingRef.current.command === 'apply') setApplyReply((n) => n + 1);
            pendingRef.current = null;
            setSending(false);
          }
          return;
        case 'topic':
          setTopics(msg.state.list.items);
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
            ...(input.dots === undefined ? {} : { dots: input.dots }),
            ...(input.optionKeys === undefined ? {} : { optionKeys: [...input.optionKeys] }),
          },
          { command: 'open' },
        ),
      castVote: (seq: number, choices: readonly number[]) =>
        sendCommand({ command: 'vote.cast', seq, choices: [...choices] }, { command: 'cast', seq, choices }),
      closePoll: (seq: number) => sendCommand({ command: 'vote.close', seq }, { command: 'close', seq }),
      applyOrder: (seq: number) => sendCommand({ command: 'vote.applyOrder', seq }, { command: 'apply', seq }),
    };
  }, [send]);

  return useMemo(
    () => ({
      ...room,
      vote,
      topics,
      sending,
      applyReply,
      ...actions,
    }),
    [room, vote, topics, sending, applyReply, actions],
  );
}
