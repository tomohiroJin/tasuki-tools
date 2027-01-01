/**
 * 動かす・並べ直す・ぶら下げて足すと、ほかの人の操作の知らせの画面の状態（#956・PR 3・設計 §9）。
 *
 * - **移り先は、送る時の最新の一覧から数える。** 返事を待つ間の押下は積み、返事のたびに 1 つ送る
 *   （古い並びから数えると、違う場所へ行く）。断られたら続きは捨てる
 * - 返事を待つ控えは `use-memo-edit.ts` が持つ
 * - ぶら下げる先は、**次に足す時点で、直前に自分が足した 1 件**（返事待ちならその番号。返事が届いたら id に替える）。
 *   消えたら外す（自分が消した時は黙って外し、ほかの 1 件を直している時は直し終えてから伝える）
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MemoAckOutcome, MemoItem, MemoNotice } from '@tasuki/memo-core';
import { BUSY, CHILD_PARENT_GONE, MOVE_FAILED, SORT_FAILED, SORTED, sortedBy, UNSORTED, ALREADY_SORTED } from '../copy';
import type { Arranging, QueuedMove } from '../edit';
import { moveOf, targetParentOf, type MoveAction, type SortAction } from '../move';
import { isRearranged } from '../view';
import type { useMemoEdit } from './use-memo-edit';
import type { MemoSync } from './use-memo-sync';

/** ほかの人が並べ直した知らせを、受け皿に出す時間 */
export const TOAST_MS = 5_000;

interface ArrangeScreen {
  readonly sync: MemoSync;
  readonly edit: ReturnType<typeof useMemoEdit>;
  /** 状態の行に理由を出す */
  readonly explain: (text: string) => void;
  readonly calm: () => void;
  readonly reveal: () => void;
}

export function useMemoArrange() {
  const screen = useRef<ArrangeScreen | null>(null);
  /** 自分の並べ直しの結果（状態の行） */
  /** `items` は、結果が出た時の一覧（そこから並びが替わったら下ろす） */
  const [sorted, setSorted] = useState<{ text: string; undo: boolean; items: readonly MemoItem[] } | null>(null);
  const [toast, setToast] = useState<{ n: number; text: string } | null>(null);
  const [notices, setNotices] = useState<readonly (Pick<MemoNotice, 'name' | 'action'> & { n: number })[]>([]);
  /** 見える所へ送る 1 件 */
  const [shownRow, setShownRow] = useState<{ id: string; n: number } | null>(null);
  /** ぶら下げる先（切り替えが切れていれば null）。番号は返事待ちの 1 件 */
  const [childOf, setChildOf] = useState<string | number | null>(null);
  /** 切り替えを入れた直後は、先の名前をほかの結果より先に出す */
  const [childFront, setChildFront] = useState(false);
  /** 自分の並べ直しが通った時の一覧（送り位置を変えない相手） */
  const [ownSort, setOwnSort] = useState<{ items: readonly MemoItem[]; n: number } | null>(null);
  const counter = useRef(0);

  const next = (): number => (counter.current += 1);

  useEffect(() => {
    if (toast === null) return;
    const timer = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  /** 移り先を最新の一覧から数えて送る。押せない時は理由を出して false */
  const send = ({ id, action }: QueuedMove, from: Element | null, queue: readonly QueuedMove[]): boolean => {
    const { sync, edit, explain, reveal } = screen.current!;
    const move = moveOf(sync.latest(), id, action);
    if (move === null) return false;
    if ('blocked' in move) {
      explain(move.blocked);
      reveal();
      return false;
    }
    const seq = sync.change({ command: 'memo.move', id, ...move.move });
    edit.wait({ kind: 'move', seq, id, from, queue });
    return true;
  };

  const move = (id: string, action: MoveAction): void => {
    screen.current!.calm();
    if (!screen.current!.edit.enqueue({ id, action })) send({ id, action }, null, []);
  };

  const sort = (action: SortAction): void => {
    const { sync, edit, calm } = screen.current!;
    if (edit.arranging()) return;
    calm();
    const seq = sync.change(action === 'unsort' ? { command: 'memo.unsort' } : { command: 'memo.sort', by: action });
    edit.wait({ kind: action === 'unsort' ? 'unsort' : 'sort', seq, id: '', from: null });
  };

  const arranged = (op: Arranging, outcome: MemoAckOutcome): void => {
    const { edit, explain, calm, reveal } = screen.current!;
    const ok = outcome === 'moved' || outcome === 'sorted' || outcome === 'unsorted' || outcome === 'unchanged';
    if (!ok) {
      // 消すを送った後に届いた、その 1 件の動きの断りは出さない
      if (op.kind === 'move' && edit.removing(op.id)) return;
      explain(outcome === 'RATE_LIMITED' ? BUSY : op.kind === 'move' ? MOVE_FAILED : SORT_FAILED);
      reveal();
      return;
    }
    if (op.kind === 'move') {
      setShownRow({ id: op.id, n: next() });
      // 押せなくなった分は飛ばして、次を送る
      for (const [i, queued] of op.queue.entries()) {
        if (send(queued, op.from, op.queue.slice(i + 1))) return;
      }
      return;
    }
    // サーバーは一覧を配ってすぐ返事を返すので、いまの一覧が自分の分の結果である
    const items = screen.current!.sync.latest();
    if (outcome !== 'unchanged') setOwnSort({ items, n: next() });
    setSorted(
      outcome === 'unchanged'
        ? { text: ALREADY_SORTED, undo: false, items }
        : { text: op.kind === 'sort' ? SORTED : UNSORTED, undo: true, items },
    );
    setChildFront(false);
    edit.forgetUndone();
    // 新しい結果が出る。前の「元に戻す」の理由は下ろす
    edit.forgetUndoFailure();
    calm();
    reveal();
  };

  const notice = ({ name, action }: MemoNotice): void => {
    const n = next();
    setNotices((list) => [...list.slice(-19), { n, name, action }]);
    if (action === 'move') return;
    // 並びはもう自分の操作の結果ではない
    setSorted(null);
    setToast({ n, text: sortedBy(name, action) });
  };

  return {
    /** 描くたびに、画面の持ち物を渡す */
    bind: (value: ArrangeScreen) => {
      screen.current = value;
    },
    sorted,
    forget: () => setSorted(null),
    /** 切り替えの先の名前を、新しい結果より後ろへ回す（切り替えは入れたまま） */
    yieldChild: () => setChildFront(false),
    toast: toast?.text ?? null,
    notices,
    notice,
    arranged,
    move,
    sort,
    ownSort,
    shownRow,
    show: (id: string) => setShownRow({ id, n: next() }),
    childOf,
    childFront,
    /** 足すコマンドの結果。待っていた先を id に替える（足せなければ切る） */
    addSettled: (seq: number | null, id: string | null) =>
      setChildOf((current) => (typeof current === 'number' && (seq === null || current === seq) ? id : current)),
    toggleChild: (target: string | number) => {
      screen.current!.calm();
      setChildOf((current) => (current === null ? target : null));
      setChildFront(true);
    },
    dropChild: () => setChildOf(null),
  };
}

/**
 * 状態の行は、あとから起きたことを先に出す。「ぶら下げる」を入れた後に新しい結果（消した・戻した・受け皿に残った）が
 * 出たら、先の名前を後ろへ回す。**結果の出どころごとに呼ばず、ここで受ける。** 並べ直した結果は返事の所で回す。
 */
export function useResultFirst(
  { yieldChild }: Pick<ReturnType<typeof useMemoArrange>, 'yieldChild'>,
  { removed, undone }: Pick<ReturnType<typeof useMemoEdit>, 'removed' | 'undone'>,
  unsent: MemoSync['unsent'],
) {
  const failed = unsent.filter((item) => item.failure !== null).length;
  const before = useRef({ removed, undone, failed });
  useLayoutEffect(() => {
    const was = before.current;
    before.current = { removed, undone, failed };
    if ((removed !== null && removed !== was.removed) || (undone && !was.undone) || failed > was.failed) yieldChild();
  });
}

/**
 * 並べ直しの結果と「戻す」は、並びが結果の出た時から替わったら下ろす（戻すと、替わった分まで失われる）。
 * **誰の操作か・知らせが届いたかによらず、一覧だけを見る。** 描く前に下ろすので、古い「戻す」は押せない。
 */
export function useSortedWhileUnmoved(
  { sorted, forget }: Pick<ReturnType<typeof useMemoArrange>, 'sorted' | 'forget'>,
  items: MemoSync['items'],
) {
  const last = useRef({ sorted, items: sorted?.items ?? null });
  useLayoutEffect(() => {
    if (sorted === null || items === null) return;
    const before = last.current.sorted === sorted ? last.current.items : sorted.items;
    if (isRearranged(before ?? sorted.items, items)) forget();
    else last.current = { sorted, items };
  });
}

/**
 * ぶら下げる先と、足した子を見える所へ送る判断。切り替えを出すのは、直していなくて先がある時だけ。
 */
export function useChildTarget(
  arrange: ReturnType<typeof useMemoArrange>,
  sync: Pick<MemoSync, 'items' | 'ownIds' | 'unsent'>,
  edit: Pick<ReturnType<typeof useMemoEdit>, 'editing' | 'removed' | 'waiting'>,
  explain: (text: string) => void,
) {
  const items: readonly MemoItem[] = sync.items ?? [];
  const lastId = [...sync.ownIds].at(-1);
  const pending = sync.unsent.filter((u) => u.failure === null).at(-1);
  const { childOf, dropChild, show } = arrange;

  /** 先の指し方（切っている間は、入れたらなる先） */
  const wanted = childOf ?? (pending === undefined ? lastId : (pending.parent ?? pending.seq));
  const targetOf = (): { ref: string | number; name: string } | undefined => {
    if (typeof wanted === 'number') {
      const own = sync.unsent.find((u) => u.seq === wanted);
      return own && { ref: wanted, name: own.keyword || own.body };
    }
    const found = targetParentOf(items, wanted);
    return found && { ref: found.id, name: found.keyword || found.body };
  };
  const target = targetOf();

  /** 直している間に先が消えた。直し終えて切り替えが見える時に伝える */
  const lost = useRef(false);
  const idle = edit.editing === null;

  useLayoutEffect(() => {
    if (typeof childOf !== 'string' || sync.items === null || targetParentOf(sync.items, childOf) !== undefined) return;
    dropChild();
    const mine = edit.removed?.id === childOf || edit.waiting.some((op) => op.kind === 'remove' && op.id === childOf);
    if (mine) return;
    if (idle) explain(CHILD_PARENT_GONE);
    else lost.current = true;
    // 一覧が届いた時にだけ判断する
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sync.items]);

  useLayoutEffect(() => {
    if (!idle || !lost.current) return;
    lost.current = false;
    explain(CHILD_PARENT_GONE);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idle]);

  const shownId = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    if (lastId === undefined || lastId === shownId.current) return;
    const added = items.find((item) => item.id === lastId);
    if (added === undefined) return;
    shownId.current = lastId;
    // 末尾に足した 1 件は、一覧が末尾へ送る
    if (added.parentId !== null) show(lastId);
  });

  return {
    /** 切り替えを出せる先 */
    target: idle ? target : undefined,
    /** 足す 1 件の親（切り替えが切れていれば undefined） */
    parent: idle && childOf !== null ? target?.ref : undefined,
  };
}
