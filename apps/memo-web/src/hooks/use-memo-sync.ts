/**
 * メモの同期フック（#956）。**この画面の同期フックはこの 1 本だけである**（`docs/adr/0015` MUST 2）。
 *
 * - 接続・参加・失敗の扱い・混雑のやり直しは `@tasuki/web-kit/sync` の `useToolRoomSync` が持つ。
 *   ここが持つのは、一覧（`memo`）・返事（`memo.ack`）・自分が足した id と、足すコマンドである
 * - 自分が足した分は、返事の `id` で見分ける（表示名はルームの中で重なりうる）
 * - 送った 1 件は控え（`unsent.ts`）に持ち、返事が来るまで捨てない。{@link SENDING_SLOW_MS} たっても返事が無ければ画面に出す。切れたら、返事待ちの全部に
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
import { acked, failPending, markSlow, sending, without, type Unsent } from '../unsent';

/** 返事がこれだけ来なければ「送っています」と出す */
export const SENDING_SLOW_MS = 3_000;

/** 同期サーバーへの URL。**入口は玄関と同じ `/ws` で、ツールはクエリが宣言する**。 */
export function memoSyncUrl(location: { protocol: string; host: string }): string {
  return buildSyncUrl(location, 'memo');
}

export interface MemoSync extends ToolRoomView<RoomCall> {
  /** 一覧（最初の `memo` フレームまで null） */
  readonly items: readonly MemoItem[] | null;
  /** この画面から足した 1 件の id（増えるだけの同じ集合。読み上げから除く） */
  readonly ownIds: ReadonlySet<string>;
  /** 足せたと分かっていない 1 件 */
  readonly unsent: readonly Unsent[];
  /** 1 件を送る（`joined` のときだけ呼ぶ） */
  add(keyword: string, body: string): void;
  /** 控えを片付ける */
  discard(seq: number): void;
}

export function useMemoSync(roomCode: string): MemoSync {
  const [items, setItems] = useState<readonly MemoItem[] | null>(null);
  const [ownIds] = useState(() => new Set<string>());
  const [unsent, setUnsent] = useState<readonly Unsent[]>([]);
  const seqRef = useRef(0);
  const slowTimers = useRef(new Set<ReturnType<typeof setTimeout>>());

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
          if (msg.outcome === 'added') ownIds.add(msg.id);
          setUnsent((list) => acked(list, msg.seq, msg.outcome));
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

  const { send, joined } = room;

  useEffect(() => {
    if (!joined) setUnsent((list) => failPending(list, UNCONFIRMED));
  }, [joined]);

  const add = useCallback(
    (keyword: string, body: string) => {
      seqRef.current += 1;
      const command: MemoCommand = { command: 'memo.add', seq: seqRef.current, keyword, body };
      setUnsent((list) => sending(list, command.seq, keyword, body));
      const slow = setTimeout(() => {
        slowTimers.current.delete(slow);
        setUnsent((list) => markSlow(list, command.seq));
      }, SENDING_SLOW_MS);
      slowTimers.current.add(slow);
      send(command);
    },
    [send],
  );
  const discard = useCallback((seq: number) => setUnsent((list) => without(list, seq)), []);

  useEffect(() => {
    const timers = slowTimers.current;
    return () => {
      for (const timer of timers) clearTimeout(timer);
    };
  }, []);

  return useMemo(() => ({ ...room, items, ownIds, unsent, add, discard }), [room, items, ownIds, unsent, add, discard]);
}
