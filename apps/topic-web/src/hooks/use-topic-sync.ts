/**
 * お題ツールの同期フック（#91 PR 2・spec §5.4）。
 *
 * **この画面の同期フックはこの 1 本だけである**（`docs/adr/0015` MUST 2）。画面（`.tsx`）は
 * `@tasuki/sync-client` を直接 import せず、ここが返す値と操作だけを使う。
 *
 * ## ルームへの入り方
 *
 * 名乗りは玄関に 1 つだけある（`docs/adr/0018`）。ここは**端末の復帰の組（玄関・timer・poker と
 * 同じ鍵）で `room.join` を送るだけ**で、組が無い・合言葉を求められたら玄関へ戻す（`needsHub`）。
 * 参加の応答と失敗はハブと同じ形で返る（`apps/tasuki-sync/src/application/topic-handlers.ts`）。
 *
 * ## 接続・参加・やり直しは共通の部品が持つ（#369）
 *
 * 接続・参加・失敗の扱い・混雑のやり直しはルーレットと同じなので、`@tasuki/web-kit/sync` の
 * `useToolRoomSync` が持つ。ここが持つのはお題のフレームとコマンドだけである。
 *
 * ## 送信キューとの付き合い方
 *
 * `SyncConnection` は確立前の送信をキューに溜め、再接続時に**`onReconnected` より先に**流す。
 * 切断中に押された操作は入り直しより先に届いて `NOT_IN_ROOM` になるので、画面は
 * `canOperate`（`topic-view.ts`）で押させない。
 *
 * ## 操作の失敗の表示を下ろすとき（#448）
 *
 * `topic` フレームは他の人の操作でも届く。届くたびに下ろすと、自分の失敗の文が読む前に消える。
 * 下ろすのは、自分が次の操作を送ったときだけ（`useToolRoomSync` の `send` が消す。投票の画面と同じ）。
 *
 * ## 一覧の返事
 *
 * 足した・直したときは受け取り（`topic.list.receipt`）が返り、`addReply`・`editReply` として画面へ渡す。
 * 失敗か入り直しは返事が来ないかもしれないので、`lostReply` で待ちを解く
 * （どれも届くたびに新しい object。画面は同一性で受ける）。
 */
import { useMemo, useRef, useState } from 'react';
import { takeawayPutCommand, type RoomCall } from '@tasuki/room-core';
import { buildSyncUrl } from '@tasuki/sync-client';
import { useToolRoomSync, type ToolRoomView } from '@tasuki/web-kit/sync';
import type { Category, Difficulty, Language, ListRejectedLine, ListRejectReason, TopicCommand, TopicList, TopicState } from '@tasuki/topic-core';
import { parseTopicRoomCall, parseTopicTakeawayReceipt, parseTopicWebMessage } from '../server-message';
import { failsList } from '../topic-list-view';

/** 同期サーバーへの URL。**入口は玄関と同じ `/ws` で、ツールはクエリが宣言する**。 */
export function topicSyncUrl(location: { protocol: string; host: string }): string {
  return buildSyncUrl(location, 'topic');
}

/** 足した返事。`refused` はサーバーが足せなかった行。 */
export interface AddReply {
  readonly refused: readonly ListRejectedLine[];
  readonly list: TopicList;
}

/** 直した返事。`reason` が null なら直せた。 */
export interface EditReply {
  readonly id: string;
  readonly reason: ListRejectReason | null;
}

/** 失敗か入り直し。返事を待っている操作は、もう待たない（足した行は、`list` に無いものを戻す）。 */
export interface LostReply {
  readonly list: TopicList;
}

export interface TopicSync extends ToolRoomView<RoomCall> {
  /** いまのお題の状態（最初の `topic` フレームまで null） */
  readonly topicState: TopicState | null;
  setTopic(title: string, body: string): void;
  clearTopic(): void;
  generate(mode: 'ai' | 'fallback', language: Language, difficulty: Difficulty, category: Category): void;
  unlock(key: string): void;
  readonly addReply: AddReply | null;
  readonly editReply: EditReply | null;
  readonly lostReply: LostReply | null;
  /** `atIndex` は入れる位置（省けば末尾） */
  addTopics(titles: readonly string[], atIndex?: number): void;
  editTopic(id: string, title: string, from: string): void;
  removeTopic(id: string): void;
  moveTopic(id: string, toIndex: number): void;
  clearTopics(ids: readonly string[]): void;
  raiseTopic(id: string): void;
}

export function useTopicSync(roomCode: string): TopicSync {
  const [topicState, setTopicState] = useState<TopicState | null>(null);
  const [addReply, setAddReply] = useState<AddReply | null>(null);
  const [editReply, setEditReply] = useState<EditReply | null>(null);
  const [lostReply, setLostReply] = useState<LostReply | null>(null);
  /** 最後に届いた一覧（受け取りは一覧のフレームの後に届く） */
  const listRef = useRef<TopicList>({ items: [], nextId: 1 });
  /** 入り直した後の最初の `topic` フレームで、返事の来なかった操作の待ちを解く（先に解くと、足せていた行まで戻す） */
  const rejoinedRef = useRef(false);

  const room = useToolRoomSync({
    roomCode,
    syncUrl: topicSyncUrl,
    parseCall: parseTopicRoomCall,
    takeaway: { encode: takeawayPutCommand, parseReceipt: parseTopicTakeawayReceipt },
    parse: parseTopicWebMessage,
    onFrame: (msg, handlers) => {
      switch (msg.type) {
        case 'topic':
          setTopicState(msg.state);
          listRef.current = msg.state.list;
          if (rejoinedRef.current) {
            rejoinedRef.current = false;
            setLostReply({ list: msg.state.list });
          }
          return;
        case 'topic.list.receipt':
          if (msg.op === 'add') setAddReply({ refused: msg.rejected, list: listRef.current });
          else setEditReply({ id: msg.id, reason: msg.reason });
          return;
        case 'room.joined':
          rejoinedRef.current = true;
          handlers.joined(msg);
          return;
        case 'error':
          handlers.failed(msg.code, msg.message);
          if (failsList(msg.code)) setLostReply({ list: listRef.current });
          return;
        default:
          return;
      }
    },
  });

  const { send } = room;
  const actions = useMemo(() => {
    const sendCommand = (cmd: TopicCommand): void => send(cmd as unknown as Record<string, unknown>);
    return {
      setTopic: (title: string, body: string) => sendCommand({ command: 'topic.set', title, body }),
      clearTopic: () => sendCommand({ command: 'topic.clear' }),
      generate: (mode: 'ai' | 'fallback', language: Language, difficulty: Difficulty, category: Category) =>
        sendCommand({ command: 'topic.generate', mode, language, difficulty, category }),
      unlock: (key: string) => sendCommand({ command: 'ai.unlock', key }),
      // 票数は、1 つでもある時だけ送る（古い同期サーバーは `votes` を拒む。票数があるのは新しいサーバーの時だけ）
      addTopics: (titles: readonly string[], atIndex?: number, votes?: readonly (number | null)[]) =>
        sendCommand({
          command: 'topic.list.add',
          titles: [...titles],
          ...(atIndex === undefined ? {} : { atIndex }),
          ...(votes?.some((n) => n !== null) ? { votes: [...votes] } : {}),
        }),
      editTopic: (id: string, title: string, from: string) => sendCommand({ command: 'topic.list.edit', id, title, from }),
      removeTopic: (id: string) => sendCommand({ command: 'topic.list.remove', id }),
      moveTopic: (id: string, toIndex: number) => sendCommand({ command: 'topic.list.move', id, toIndex }),
      clearTopics: (ids: readonly string[]) => sendCommand({ command: 'topic.list.clear', ids: [...ids] }),
      raiseTopic: (id: string) => sendCommand({ command: 'topic.list.raise', id }),
    };
  }, [send]);

  return useMemo(
    () => ({
      ...room,
      topicState,
      addReply,
      editReply,
      lostReply,
      ...actions,
    }),
    [room, topicState, addReply, editReply, lostReply, actions],
  );
}
