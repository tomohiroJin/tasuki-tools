/**
 * 動かす・並べ直す・ぶら下げて足すと、ほかの人の操作の知らせの画面の状態（#956・PR 3・設計 §9）。
 *
 * - **移り先は、送る時の最新の一覧から数える。** 返事を待つ間の押下は積み、返事のたびに 1 つ送る
 *   （古い並びから数えると、違う場所へ行く）。断られたら続きは捨てる
 * - 返事を待つ控えは `use-memo-edit.ts` が持つ
 * - ぶら下げる先は、切り替えを入れた時の 1 件。消えたら外す（自分が消した時は、黙って外す）
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MemoAckOutcome, MemoItem, MemoNotice } from '@tasuki/memo-core';
import { BUSY, CHILD_PARENT_GONE, MOVE_FAILED, SORT_FAILED, SORTED, sortedBy, UNSORTED, ALREADY_SORTED } from '../copy';
import type { Arranging, QueuedMove } from '../edit';
import { moveOf, targetParentOf, type MoveAction, type SortAction } from '../move';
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
  const [sorted, setSorted] = useState<{ text: string; undo: boolean } | null>(null);
  const [toast, setToast] = useState<{ n: number; text: string } | null>(null);
  const [notices, setNotices] = useState<readonly (Pick<MemoNotice, 'name' | 'action'> & { n: number })[]>([]);
  /** 見える所へ送る 1 件 */
  const [shownRow, setShownRow] = useState<{ id: string; n: number } | null>(null);
  /** ぶら下げる先（切り替えが切れていれば null） */
  const [childOf, setChildOf] = useState<string | null>(null);
  /** 切り替えを入れた直後は、先の名前をほかの結果より先に出す */
  const [childFront, setChildFront] = useState(false);
  const ownReorder = useRef(false);
  const [answered, setAnswered] = useState(0);
  const counter = useRef(0);

  const next = (): number => (counter.current += 1);

  /** 自分の並べ直しの返事を処理した後に、印を下ろす（一覧が届かなかった時のため） */
  useEffect(() => {
    ownReorder.current = false;
  }, [answered]);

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
    ownReorder.current = true;
    const seq = sync.change(action === 'unsort' ? { command: 'memo.unsort' } : { command: 'memo.sort', by: action });
    edit.wait({ kind: action === 'unsort' ? 'unsort' : 'sort', seq, id: '', from: null });
  };

  const arranged = (op: Arranging, outcome: MemoAckOutcome): void => {
    const { edit, explain, calm, reveal } = screen.current!;
    const ok = outcome === 'moved' || outcome === 'sorted' || outcome === 'unsorted' || outcome === 'unchanged';
    if (op.kind !== 'move') setAnswered((n) => n + 1);
    if (!ok) {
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
    setSorted(
      outcome === 'unchanged'
        ? { text: ALREADY_SORTED, undo: false }
        : { text: op.kind === 'sort' ? SORTED : UNSORTED, undo: true },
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
    toast: toast?.text ?? null,
    notices,
    notice,
    arranged,
    /** 返事が来なくなった。後から届く並べ替えを、自分の分と取り違えない */
    dropped: () => {
      ownReorder.current = false;
    },
    move,
    sort,
    ownReorder,
    shownRow,
    show: (id: string) => setShownRow({ id, n: next() }),
    childOf,
    childFront,
    toggleChild: (target: string) => {
      screen.current!.calm();
      setChildOf((current) => (current === null ? target : null));
      setChildFront(true);
    },
    dropChild: () => setChildOf(null),
  };
}

/**
 * ぶら下げる先と、足した子を見える所へ送る判断。切り替えを出すのは、直していなくて先がある時だけ。
 */
export function useChildTarget(
  arrange: ReturnType<typeof useMemoArrange>,
  sync: Pick<MemoSync, 'items' | 'ownIds'>,
  edit: Pick<ReturnType<typeof useMemoEdit>, 'editing' | 'removed' | 'waiting'>,
  explain: (text: string) => void,
) {
  const items: readonly MemoItem[] = sync.items ?? [];
  const lastId = [...sync.ownIds].at(-1);
  const { childOf, dropChild, show } = arrange;
  const target = targetParentOf(items, childOf ?? lastId);

  useLayoutEffect(() => {
    if (childOf === null || sync.items === null || targetParentOf(sync.items, childOf) !== undefined) return;
    dropChild();
    const mine = edit.removed?.id === childOf || edit.waiting.some((op) => op.kind === 'remove' && op.id === childOf);
    if (!mine) explain(CHILD_PARENT_GONE);
    // 一覧が届いた時にだけ判断する
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sync.items]);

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
    target: edit.editing === null ? target : undefined,
    /** 足す 1 件の親（切り替えが切れていれば undefined） */
    parentId: edit.editing === null && childOf !== null ? target?.id : undefined,
  };
}
