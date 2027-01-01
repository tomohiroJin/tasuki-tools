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
 * - **ぶら下げる先の返事がまだの 1 件は、送らずに待たせる**（番号で先を指せないため）。先が足せたら順に送り、
 *   足せなければ送らずに理由を付ける。待たせた後ろの分も、順を保つために一緒に待つ
 * - 接続の状態は、状態の行に出す 1 つの文にして返す（{@link MemoSync.connectionLine}）
 * - 直す・消す・戻すの返事は、送った番号を添えて画面へ渡す（{@link ChangeResult}）。切れた・失敗の知らせが届いた時は、
 *   返事待ちの全部が分からなくなったとして番号なしで渡す
 * - ほかの人の編集中の印（`memo.editing`）を持つ
 * - ほかの人が動かした・並べ直した知らせ（`memo.notice`）と、話題が消えて移った件数（`memo.released`）は、そのまま画面へ渡す
 * - 持ち帰り（`takeaway.put` と受け取り）は共通の口（`takeaway`）をそのまま使う
 * - お題の一覧と、場に出ている話題を持つ（区切りに使う。お題は全道具の接続へ届き、入った時にも届く）
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { connectionNoticeLine, type TakeawayPort } from '@tasuki/web-kit/room';
import { takeawayPutCommand, type RoomCall } from '@tasuki/room-core';
import { buildSyncUrl } from '@tasuki/sync-client';
import { retryNoticeLine, useToolRoomSync, type ToolRoomSync, type ToolRoomView } from '@tasuki/web-kit/sync';
import { type MemoRejectedOutcome, type MemoAckOutcome, type MemoCommand, type MemoEditor, type MemoItem, type MemoNotice, type MemoReleased } from '@tasuki/memo-core';
import { CHILD_NOT_ADDED, CHILD_NOT_SENT, REJOINING, UNCONFIRMED, UNCONFIRMED_CHANGE } from '../copy';
import type { Topic } from '../sections';
import { parseMemoRoomCall, parseMemoTakeawayReceipt, parseMemoWebMessage } from '../server-message';
import { acked, adopted, failPending, failSome, markSlow, sending, without, type Unsent } from '../unsent';

/** 返事がこれだけ来なければ「送っています」と出す */
export const SENDING_SLOW_MS = 3_000;

/** 同期サーバーへの URL。**入口は玄関と同じ `/ws` で、ツールはクエリが宣言する**。 */
export function memoSyncUrl(location: { protocol: string; host: string }): string {
  return buildSyncUrl(location, 'memo');
}

/** 断られた 1 件を画面が引き取る（欄へ戻す）。引き取ったら true */
export type TakeBack = (item: Unsent, code: MemoRejectedOutcome) => boolean;

/** 直す・消す・戻す・動かす・並べ直すの結果。番号が無いのは、返事待ちの全部が分からなくなった時（`reason` はその理由） */
export type ChangeResult =
  | { readonly seq: number; readonly outcome: Exclude<MemoAckOutcome, 'added'> }
  | { readonly seq: null; readonly reason: string };

export type Change =
  | { readonly command: 'memo.edit'; readonly id: string; readonly keyword: string; readonly body: string }
  | { readonly command: 'memo.remove' | 'memo.restore'; readonly id: string }
  | {
      readonly command: 'memo.move';
      readonly id: string;
      readonly parentId: string | null;
      readonly afterId: string | null;
      readonly topicId: string | null;
    }
  | { readonly command: 'memo.sort'; readonly by: 'time' | 'keyword'; readonly topicId: string | null }
  | { readonly command: 'memo.unsort'; readonly topicId: string | null };

/** 状態の行に出す接続の状態（無ければ null）。上ほど先: 切断 → 混雑の待ち → 入り直し中 → 表示が古い */
function connectionLineOf({ notice, retryNotice, joined }: Pick<ToolRoomSync, 'notice' | 'retryNotice' | 'joined'>): string | null {
  if (notice === 'reconnecting' || notice === 'unreachable') return connectionNoticeLine(notice);
  if (retryNotice !== null) return retryNoticeLine(retryNotice);
  if (!joined) return REJOINING;
  return notice === 'stale' ? connectionNoticeLine(notice) : null;
}

export interface MemoSync extends ToolRoomView<RoomCall> {
  /** 持ち帰りに入れる口（#741） */
  readonly takeaway: TakeawayPort;
  /** 状態の行に出す接続の状態（無ければ null） */
  readonly connectionLine: string | null;
  /** 一覧（最初の `memo` フレームまで null） */
  readonly items: readonly MemoItem[] | null;
  /** 直前の並びに戻せる区切り（話題の `id`。null はルーム全体） */
  readonly unsortable: readonly (string | null)[];
  /** お題の一覧（届く順。区切りの順） */
  readonly topics: readonly Topic[];
  /** 場に出ている話題の `id`（無ければ null） */
  readonly stage: string | null;
  /** いま届いている最新の一覧と場の話題（描く前でも） */
  latestTopics(): { readonly topics: readonly Topic[]; readonly stage: string | null };
  /** いま届いている最新の一覧（描く前でも。移り先はここから数える） */
  latest(): readonly MemoItem[];
  /** この画面から足した 1 件の id（増えるだけの同じ集合。読み上げから除く） */
  readonly ownIds: ReadonlySet<string>;
  /** 足せたと分かっていない 1 件 */
  readonly unsent: readonly Unsent[];
  /**
   * 1 件を送る（`joined` のときだけ呼ぶ）。`parent` を渡すと、その子にする
   * （番号は返事待ちの 1 件。返事が届くまで送らずに待つ）。`topicId` は押した時に見えていた先の区切り
   */
  add(keyword: string, body: string, topicId: string | null, parent?: string | number): void;
  /** 控えを片付ける */
  discard(seq: number): void;
  /** ほかの人の編集中の印 */
  readonly editors: readonly MemoEditor[];
  /** 直す・消す・戻す・動かす・並べ直すを送り、その番号を返す（`joined` のときだけ呼ぶ） */
  change(change: Change): number;
  /** 直し始めた（`id`）・終えた（null）を知らせる */
  announceEditing(id: string | null): void;
}

type AddCommand = Extract<MemoCommand, { command: 'memo.add' }>;

/** 足すコマンドと先。`wait` はこの番号の返事が来たら送る（0 はすぐ） */
interface Held {
  readonly command: AddCommand;
  readonly parent: string | number | undefined;
  readonly wait: number;
}

/** 直す側の返事の種類（足すコマンドには返らない） */
const CHANGED: ReadonlySet<MemoAckOutcome> = new Set(['saved', 'removed', 'restored', 'moved', 'sorted', 'unsorted', 'unchanged']);

export function useMemoSync(
  roomCode: string,
  takeBack: TakeBack,
  onChange: (result: ChangeResult) => void,
  onNotice: (notice: MemoNotice) => void,
  /** 足すコマンドの結果（足せなければ `id` は null。番号が null なら、返事待ちの全部が分からなくなった） */
  onAdd: (seq: number | null, id: string | null) => void,
  onReleased: (released: MemoReleased) => void,
  /** 場の話題が替わった（入った時の最初の 1 通は含まない。繋ぎ直しの前後で替わっていれば含む） */
  onStage: (topics: readonly Topic[], stage: string | null) => void,
): MemoSync {
  const [unsortable, setUnsortable] = useState<readonly (string | null)[]>([]);
  const [agenda, setAgenda] = useState<{ topics: readonly Topic[]; stage: string | null }>({ topics: [], stage: null });
  const agendaRef = useRef(agenda);
  /** お題の枠を一度でも受けたか */
  const agendaSeen = useRef(false);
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

  /** 先の返事を待たせている分（送る順） */
  const held = useRef<readonly Held[]>([]);
  /** 足せた番号と、その id */
  const added = useRef(new Map<number, string>());
  const sendRef = useRef<(command: MemoCommand) => void>(() => {});
  const onAddRef = useRef(onAdd);
  onAddRef.current = onAdd;

  const dispatch = ({ command, parent }: Held): void => {
    const parentId = typeof parent === 'number' ? added.current.get(parent) : parent;
    sendRef.current({ ...command, ...(parentId !== undefined && { parentId }) });
  };

  /** `seq` を待っていた分を送る */
  const release = (seq: number): void => {
    const ready = held.current.filter((h) => h.wait === seq);
    held.current = held.current.filter((h) => h.wait !== seq);
    ready.forEach(dispatch);
  };

  /** `seq` が足せなかった。下の分は送らない（違う先へは入れない）。ほかは送る */
  const abandon = (seq: number): void => {
    const below = held.current.filter((h) => h.parent === seq);
    held.current = held.current.filter((h) => h.parent !== seq);
    if (below.length > 0) setUnsent((list) => failSome(list, new Set(below.map((h) => h.command.seq)), CHILD_NOT_ADDED));
    release(seq);
    for (const h of below) {
      onAddRef.current(h.command.seq, null);
      abandon(h.command.seq);
    }
  };

  /** 返事が来なくなった。待たせた分は送っていない */
  const giveUp = (reason: string): void => {
    const waiting = new Set(held.current.map((h) => h.command.seq));
    held.current = [];
    setUnsent((list) => failPending(failSome(list, waiting, CHILD_NOT_SENT), reason));
    onAddRef.current(null, null);
  };

  const room = useToolRoomSync({
    roomCode,
    syncUrl: memoSyncUrl,
    parseCall: parseMemoRoomCall,
    takeaway: { encode: takeawayPutCommand, parseReceipt: parseMemoTakeawayReceipt },
    parse: parseMemoWebMessage,
    onFrame: (msg, handlers) => {
      switch (msg.type) {
        case 'memo':
          latestRef.current = msg.state.items;
          setItems(msg.state.items);
          setUnsortable(msg.state.unsortable);
          return;
        case 'topic':
          if (agendaSeen.current && msg.stage !== agendaRef.current.stage) onStage(msg.topics, msg.stage);
          agendaSeen.current = true;
          agendaRef.current = { topics: msg.topics, stage: msg.stage };
          setAgenda(agendaRef.current);
          return;
        case 'memo.released':
          onReleased(msg);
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
          if (msg.outcome === 'added') {
            const { seq, id } = msg;
            ownIds.add(id);
            added.current.set(seq, id);
            setUnsent((list) => adopted(list, seq, id));
            onAddRef.current(seq, id);
            release(seq);
          }
          if (CHANGED.has(outcome)) return;
          const rejected = outcome as 'added' | MemoRejectedOutcome;
          if (rejected !== 'added') {
            onAddRef.current(msg.seq, null);
            abandon(msg.seq);
            const item = unsentRef.current.find((u) => u.seq === msg.seq);
            if (item !== undefined && takeBack(item, rejected)) {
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
          giveUp(msg.message);
          // 失敗の文は受け皿に出る。状態の行は 1 行に収まる短い文にする
          onChange({ seq: null, reason: UNCONFIRMED_CHANGE });
          handlers.failed(msg.code, msg.message);
          return;
        default:
          return;
      }
    },
  });

  const { send, joined } = room;

  sendRef.current = send;
  const giveUpRef = useRef(giveUp);
  giveUpRef.current = giveUp;

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (joined) return;
    giveUpRef.current(UNCONFIRMED);
    onChangeRef.current({ seq: null, reason: UNCONFIRMED_CHANGE });
  }, [joined]);

  const add = useCallback(
    (keyword: string, body: string, topicId: string | null, parent?: string | number) => {
      seqRef.current += 1;
      addSeqs.current.add(seqRef.current);
      const command: AddCommand = { command: 'memo.add', seq: seqRef.current, keyword, body, topicId };
      setUnsent((list) => sending(list, command.seq, keyword, body, parent, topicId));
      const slow = setTimeout(() => {
        slowTimers.current.delete(slow);
        setUnsent((list) => markSlow(list, command.seq));
      }, SENDING_SLOW_MS);
      slowTimers.current.add(slow);
      // 先の返事がまだなら待つ。待たせた分があれば、順を保って後ろに並ぶ
      const own = typeof parent === 'number' && !added.current.has(parent) ? parent : 0;
      const wait = Math.max(held.current.at(-1)?.wait ?? 0, own);
      const next = { command, parent, wait };
      if (wait > 0) held.current = [...held.current, next];
      else dispatch(next);
    },
    // `dispatch` は ref だけを読む
    [],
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
  const latestTopics = useCallback(() => agendaRef.current, []);
  const { topics, stage } = agenda;
  const connectionLine = connectionLineOf(room);

  return useMemo(
    () => ({ ...room, connectionLine, items, unsortable, topics, stage, latestTopics, latest, ownIds, unsent, add, discard, editors, change, announceEditing }),
    [room, connectionLine, items, unsortable, topics, stage, latestTopics, latest, ownIds, unsent, add, discard, editors, change, announceEditing],
  );
}
