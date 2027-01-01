/**
 * メモの同期フック（#956）。**この画面の同期フックはこの 1 本だけである**（`docs/adr/0015` MUST 2）。
 *
 * - 接続・参加・失敗の扱い・混雑のやり直しは `@tasuki/web-kit/sync` の `useToolRoomSync` が持つ。
 *   ここが持つのは、一覧（`memo`）・返事（`memo.ack`）・自分が足した id と、足すコマンドである
 * - 自分が足した分は、返事の `id` で見分ける（表示名はルームの中で重なりうる）
 * - 送った 1 件は控え（`unsent.ts`）に持ち、返事が来るまで捨てない。{@link SENDING_SLOW_MS} たっても返事が無ければ画面に出す。切れたら、返事待ちの全部に
 *   「足せたか分からない」を付ける。後から返事が届けば、その番号の控えが消えるか理由が替わる
 * - 失敗の知らせ（`error`）が届いたら、返事待ちに付ける（境界で拒まれた 1 件には返事が来ない）
 * - 断られた返事が届いたら、まず画面に引き取れるかを聞く（{@link TakeBack}）。引き取れば控えに残さない。
 *   聞くのは返事が届いたこの時だけで、切断などで後から理由が付いた 1 件は聞かない（足せていたら二重になる）
 * - 接続の状態は、状態の行に出す 1 つの文にして返す（{@link MemoSync.connectionLine}）
 * - 直す・消す・戻すの返事は、送った番号を添えて画面へ渡す（{@link ChangeResult}）。切れた・失敗の知らせが届いた時は、
 *   返事待ちの全部が分からなくなったとして番号なしで渡す
 * - ほかの人の編集中の印（`memo.editing`）を持つ
 * - ほかの人が動かした・並べ直した知らせ（`memo.notice`）は、そのまま画面へ渡す
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { connectionNoticeLine } from '@tasuki/web-kit/room';
import type { RoomCall } from '@tasuki/room-core';
import { buildSyncUrl } from '@tasuki/sync-client';
import { retryNoticeLine, useToolRoomSync, type ToolRoomSync, type ToolRoomView } from '@tasuki/web-kit/sync';
import { memoErrorMessageFor, type MemoRejectedOutcome, type MemoAckOutcome, type MemoCommand, type MemoEditor, type MemoItem, type MemoNotice } from '@tasuki/memo-core';
import { REJOINING, UNCONFIRMED, UNCONFIRMED_CHANGE } from '../copy';
import { parseMemoRoomCall, parseMemoWebMessage } from '../server-message';
import { acked, failPending, markSlow, sending, without, type Unsent } from '../unsent';

/** 返事がこれだけ来なければ「送っています」と出す */
export const SENDING_SLOW_MS = 3_000;

/** 同期サーバーへの URL。**入口は玄関と同じ `/ws` で、ツールはクエリが宣言する**。 */
export function memoSyncUrl(location: { protocol: string; host: string }): string {
  return buildSyncUrl(location, 'memo');
}

/** 断られた 1 件を画面が引き取る（欄へ戻す）。引き取ったら true */
export type TakeBack = (item: Unsent, reason: string) => boolean;

/** 直す・消す・戻す・動かす・並べ直すの結果。番号が無いのは、返事待ちの全部が分からなくなった時（`reason` はその理由） */
export type ChangeResult =
  | { readonly seq: number; readonly outcome: Exclude<MemoAckOutcome, 'added'> }
  | { readonly seq: null; readonly reason: string };

export type Change =
  | { readonly command: 'memo.edit'; readonly id: string; readonly keyword: string; readonly body: string }
  | { readonly command: 'memo.remove' | 'memo.restore'; readonly id: string }
  | { readonly command: 'memo.move'; readonly id: string; readonly parentId: string | null; readonly afterId: string | null }
  | { readonly command: 'memo.sort'; readonly by: 'time' | 'keyword' }
  | { readonly command: 'memo.unsort' };

/** 状態の行に出す接続の状態（無ければ null）。上ほど先: 切断 → 混雑の待ち → 入り直し中 → 表示が古い */
function connectionLineOf({ notice, retryNotice, joined }: Pick<ToolRoomSync, 'notice' | 'retryNotice' | 'joined'>): string | null {
  if (notice === 'reconnecting' || notice === 'unreachable') return connectionNoticeLine(notice);
  if (retryNotice !== null) return retryNoticeLine(retryNotice);
  if (!joined) return REJOINING;
  return notice === 'stale' ? connectionNoticeLine(notice) : null;
}

export interface MemoSync extends ToolRoomView<RoomCall> {
  /** 状態の行に出す接続の状態（無ければ null） */
  readonly connectionLine: string | null;
  /** 一覧（最初の `memo` フレームまで null） */
  readonly items: readonly MemoItem[] | null;
  /** 直前の並びに戻せる */
  readonly canUnsort: boolean;
  /** いま届いている最新の一覧（描く前でも。移り先はここから数える） */
  latest(): readonly MemoItem[];
  /** この画面から足した 1 件の id（増えるだけの同じ集合。読み上げから除く） */
  readonly ownIds: ReadonlySet<string>;
  /** 足せたと分かっていない 1 件 */
  readonly unsent: readonly Unsent[];
  /** 1 件を送る（`joined` のときだけ呼ぶ）。`parentId` を渡すと、その子にする */
  add(keyword: string, body: string, parentId?: string): void;
  /** 控えを片付ける */
  discard(seq: number): void;
  /** ほかの人の編集中の印 */
  readonly editors: readonly MemoEditor[];
  /** 直す・消す・戻す・動かす・並べ直すを送り、その番号を返す（`joined` のときだけ呼ぶ） */
  change(change: Change): number;
  /** 直し始めた（`id`）・終えた（null）を知らせる */
  announceEditing(id: string | null): void;
}

/** 直す側の返事の種類（足すコマンドには返らない） */
const CHANGED: ReadonlySet<MemoAckOutcome> = new Set(['saved', 'removed', 'restored', 'moved', 'sorted', 'unsorted', 'unchanged']);

export function useMemoSync(
  roomCode: string,
  takeBack: TakeBack,
  onChange: (result: ChangeResult) => void,
  onNotice: (notice: MemoNotice) => void,
): MemoSync {
  const [canUnsort, setCanUnsort] = useState(false);
  const latestRef = useRef<readonly MemoItem[]>([]);
  const [editors, setEditors] = useState<readonly MemoEditor[]>([]);
  // 自分が送った足すコマンドの番号（返事が、足すのか直すのかを分ける）
  const addSeqs = useRef(new Set<number>());
  const [items, setItems] = useState<readonly MemoItem[] | null>(null);
  const [ownIds] = useState(() => new Set<string>());
  const [unsent, setUnsent] = useState<readonly Unsent[]>([]);
  // 返事が届いた時に、その番号の字を引くための写し
  const unsentRef = useRef(unsent);
  unsentRef.current = unsent;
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
          latestRef.current = msg.state.items;
          setItems(msg.state.items);
          setCanUnsort(msg.state.canUnsort);
          return;
        case 'memo.notice':
          onNotice(msg);
          return;
        case 'memo.editing':
          setEditors(msg.editors);
          return;
        case 'memo.ack': {
          if (!addSeqs.current.has(msg.seq)) {
            if (msg.outcome !== 'added') onChange({ seq: msg.seq, outcome: msg.outcome });
            return;
          }
          const { outcome } = msg;
          if (msg.outcome === 'added') ownIds.add(msg.id);
          if (CHANGED.has(outcome)) return;
          const rejected = outcome as 'added' | MemoRejectedOutcome;
          if (rejected !== 'added') {
            const item = unsentRef.current.find((u) => u.seq === msg.seq);
            if (item !== undefined && takeBack(item, memoErrorMessageFor(rejected))) {
              setUnsent((list) => without(list, msg.seq));
              return;
            }
          }
          setUnsent((list) => acked(list, msg.seq, rejected));
          return;
        }
        case 'room.joined':
          handlers.joined(msg);
          return;
        case 'error':
          setUnsent((list) => failPending(list, msg.message));
          onChange({ seq: null, reason: msg.message });
          handlers.failed(msg.code, msg.message);
          return;
        default:
          return;
      }
    },
  });

  const { send, joined } = room;

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (joined) return;
    setUnsent((list) => failPending(list, UNCONFIRMED));
    onChangeRef.current({ seq: null, reason: UNCONFIRMED_CHANGE });
  }, [joined]);

  const add = useCallback(
    (keyword: string, body: string, parentId?: string) => {
      seqRef.current += 1;
      addSeqs.current.add(seqRef.current);
      const command: MemoCommand = { command: 'memo.add', seq: seqRef.current, keyword, body, ...(parentId !== undefined && { parentId }) };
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
  const change = useCallback(
    (request: Change) => {
      seqRef.current += 1;
      const seq = seqRef.current;
      const command: MemoCommand = { ...request, seq };
      send(command);
      return seq;
    },
    [send],
  );
  const announceEditing = useCallback(
    (id: string | null) => {
      const command: MemoCommand = { command: 'memo.editing', id };
      send(command);
    },
    [send],
  );

  useEffect(() => {
    const timers = slowTimers.current;
    return () => {
      for (const timer of timers) clearTimeout(timer);
    };
  }, []);

  const latest = useCallback(() => latestRef.current, []);
  const connectionLine = connectionLineOf(room);

  return useMemo(
    () => ({ ...room, connectionLine, items, canUnsort, latest, ownIds, unsent, add, discard, editors, change, announceEditing }),
    [room, connectionLine, items, canUnsort, latest, ownIds, unsent, add, discard, editors, change, announceEditing],
  );
}
