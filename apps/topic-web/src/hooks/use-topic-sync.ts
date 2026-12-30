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
 * 足したときは受け取り（`topic.list.receipt`）が返る。失敗か入り直しでも待ちを解けるように、
 * `addReply`・`editReply` として画面へ渡す（届くたびに新しい object。画面は同一性で受ける）。
 */
import { useMemo, useRef, useState } from 'react';
import { takeawayPutCommand, type RoomCall } from '@tasuki/room-core';
import { buildSyncUrl } from '@tasuki/sync-client';
import { useToolRoomSync, type ToolRoomView } from '@tasuki/web-kit/sync';
import type { Category, Difficulty, Language, ListRejectedLine, TopicCommand, TopicList, TopicState } from '@tasuki/topic-core';
import { parseTopicRoomCall, parseTopicTakeawayReceipt, parseTopicWebMessage } from '../server-message';
import { failsAdd } from '../topic-list-view';

/** 同期サーバーへの URL。**入口は玄関と同じ `/ws` で、ツールはクエリが宣言する**。 */
export function topicSyncUrl(location: { protocol: string; host: string }): string {
  return buildSyncUrl(location, 'topic');
}

/** 足した返事。`refused` が null なら失敗か入り直し（控えた行を全部戻す）。 */
export interface AddReply {
  readonly refused: readonly ListRejectedLine[] | null;
  readonly list: TopicList;
}

/** 直した返事のうち失敗か入り直し。`message` は欄のそばに出す理由（無ければ null）。 */
export interface EditReply {
  readonly message: string | null;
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
  addTopics(titles: readonly string[]): void;
  editTopic(id: string, title: string): void;
  removeTopic(id: string): void;
  moveTopic(id: string, toIndex: number): void;
  clearTopics(): void;
  raiseTopic(id: string): void;
}

export function useTopicSync(roomCode: string): TopicSync {
  const [topicState, setTopicState] = useState<TopicState | null>(null);
  const [addReply, setAddReply] = useState<AddReply | null>(null);
  const [editReply, setEditReply] = useState<EditReply | null>(null);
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
            setAddReply({ refused: null, list: msg.state.list });
            setEditReply({ message: null });
          }
          return;
        case 'topic.list.receipt':
          setAddReply({ refused: msg.rejected, list: listRef.current });
          return;
        case 'room.joined':
          rejoinedRef.current = true;
          handlers.joined(msg);
          return;
        case 'error':
          // 直すのを拒んだ理由は、打っている欄のそばにだけ出す（上の帯と二重に読み上げない）
          if (msg.code === 'TOPIC_LIST_REJECTED') {
            setEditReply({ message: msg.message });
            return;
          }
          handlers.failed(msg.code, msg.message);
          if (failsAdd(msg.code)) {
            setAddReply({ refused: null, list: listRef.current });
            setEditReply({ message: null });
          }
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
      addTopics: (titles: readonly string[]) => sendCommand({ command: 'topic.list.add', titles: [...titles] }),
      editTopic: (id: string, title: string) => sendCommand({ command: 'topic.list.edit', id, title }),
      removeTopic: (id: string) => sendCommand({ command: 'topic.list.remove', id }),
      moveTopic: (id: string, toIndex: number) => sendCommand({ command: 'topic.list.move', id, toIndex }),
      clearTopics: () => sendCommand({ command: 'topic.list.clear' }),
      raiseTopic: (id: string) => sendCommand({ command: 'topic.list.raise', id }),
    };
  }, [send]);

  return useMemo(
    () => ({
      ...room,
      topicState,
      addReply,
      editReply,
      ...actions,
    }),
    [room, topicState, addReply, editReply, actions],
  );
}
