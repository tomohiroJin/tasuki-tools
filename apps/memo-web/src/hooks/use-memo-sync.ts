/**
 * メモの同期フック（#956）。**この画面の同期フックはこの 1 本だけである**（`docs/adr/0015` MUST 2）。
 *
 * - 接続・参加・失敗の扱い・混雑のやり直しは `@tasuki/web-kit/sync` の `useToolRoomSync` が持つ。
 *   ここが持つのは、一覧（`memo`）・返事（`memo.ack`）・自分の表示名（名簿）と、足すコマンドである
 * - 送った 1 件は控え（`unsent.ts`）に持ち、返事が来るまで捨てない。切れたら、返事待ちの全部に
 *   「足せたか分からない」を付ける。後から返事が届けば、その番号の控えが消えるか理由が替わる
 * - 失敗の知らせ（`error`）が届いたら、返事待ちに付ける（境界で拒まれた 1 件には返事が来ない）
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RoomCall } from '@tasuki/room-core';
import { buildSyncUrl } from '@tasuki/sync-client';
import { useToolRoomSync, type ToolRoomView } from '@tasuki/web-kit/sync';
import type { MemoCommand, MemoItem } from '@tasuki/memo-core';
import { UNCONFIRMED } from '../copy';
import { parseMemoRoomCall, parseMemoWebMessage } from '../server-message';
import { acked, failPending, sending, without, type Unsent } from '../unsent';

/** 同期サーバーへの URL。**入口は玄関と同じ `/ws` で、ツールはクエリが宣言する**。 */
export function memoSyncUrl(location: { protocol: string; host: string }): string {
  return buildSyncUrl(location, 'memo');
}

export interface MemoSync extends ToolRoomView<RoomCall> {
  /** 一覧（最初の `memo` フレームまで null） */
  readonly items: readonly MemoItem[] | null;
  /** 自分の表示名（名簿が届くまで null） */
  readonly myName: string | null;
  /** 足せたと分かっていない 1 件 */
  readonly unsent: readonly Unsent[];
  /** 1 件を送る（`joined` のときだけ呼ぶ） */
  add(keyword: string, body: string): void;
  /** 控えを片付ける */
  discard(seq: number): void;
}

export function useMemoSync(roomCode: string): MemoSync {
  const [items, setItems] = useState<readonly MemoItem[] | null>(null);
  const [names, setNames] = useState<ReadonlyMap<string, string>>(new Map());
  const [unsent, setUnsent] = useState<readonly Unsent[]>([]);
  const seqRef = useRef(0);

  const room = useToolRoomSync({
    roomCode,
    syncUrl: memoSyncUrl,
    parseCall: parseMemoRoomCall,
    parse: parseMemoWebMessage,
    onFrame: (msg, handlers) => {
      switch (msg.type) {
        case 'memo':
          setItems(msg.state.items);
          return;
        case 'memo.ack':
          setUnsent((list) => acked(list, msg.seq, msg.outcome));
          return;
        case 'roster':
          setNames(new Map(msg.room.participants.map((p) => [p.participantId, p.displayName])));
          return;
        case 'room.joined':
          handlers.joined(msg);
          return;
        case 'error':
          setUnsent((list) => failPending(list, msg.message));
          handlers.failed(msg.code, msg.message);
          return;
        default:
          return;
      }
    },
  });

  const { send, joined, selfId } = room;

  useEffect(() => {
    if (!joined) setUnsent((list) => failPending(list, UNCONFIRMED));
  }, [joined]);

  const add = useCallback(
    (keyword: string, body: string) => {
      seqRef.current += 1;
      const command: MemoCommand = { command: 'memo.add', seq: seqRef.current, keyword, body };
      setUnsent((list) => sending(list, command.seq, keyword, body));
      send(command);
    },
    [send],
  );
  const discard = useCallback((seq: number) => setUnsent((list) => without(list, seq)), []);

  const myName = selfId === null ? null : (names.get(selfId) ?? null);

  return useMemo(() => ({ ...room, items, myName, unsent, add, discard }), [room, items, myName, unsent, add, discard]);
}
