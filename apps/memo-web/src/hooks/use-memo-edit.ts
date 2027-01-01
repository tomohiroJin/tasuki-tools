/**
 * 直す・消す・元に戻すの画面の状態（#956・`docs/adr/0045` 決定 5）。同期は `use-memo-sync.ts` が持ち、
 * ここは受け取った結果を画面の状態へ当てる。
 *
 * - **直すのは入力欄で行う**（行の中に欄を開かない）。足す欄の書きかけは呼び出し側が別に持つので、閉じれば戻る
 * - 保存・消すは、返事が来るまで閉じない。断られたら字を残す。保存を送った後に書き足していれば、閉じずに直し続ける
 * - 返事を待つ操作は相手の `id` を持ち（`Waiting`）、返事はその 1 件にだけ当てる。返事の分からなくなった操作は、次の一覧で確かめる
 * - 断られた「元に戻す」がまだ押せる時は、理由を操作の横に出す（`undoFailure`。欄の字の理由に回すと、ボタンが隠れる）
 * - 返事でフォーカスを移すのは、押した場所か body にある時だけ
 * - **フォーカスを移しても、一覧やページを勝手に送らない**（`preventScroll`）。送ってよいのは、自分が押した直後に
 *   移る先が見えない所にある場合だけ（「やめる」・保存や消すの返事）。ほかの人の操作や繋ぎ直しがきっかけなら送らない
 * - 消した 1 件は、次に消すか {@link REMOVED_TTL_MS} まで「元に戻す」を持つ
 * - 直している 1 件が消されたら（自分が消したのでなければ）`gone`。保存は「新しく足す」になる
 * - 直している間は、ほかの人に印を出すために知らせる（繋ぎ直した・戻された時は知らせ直す）
 * - 動かす・並べ直すの返事待ちもここの控えに置き、返事は `use-memo-arrange.ts` へ渡す（待つ仕組みを 2 つ作らない）
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { REMOVED_TTL_MS, type MemoAckOutcome, type MemoItem, type MemoRejectedOutcome } from '@tasuki/memo-core';
import { PREVIOUS_SAVE_FAILED, REMOVE_FAILED, SAVE_OR_CANCEL_FIRST, UNDO_FAILED } from '../copy';
import {
  afterSaved,
  changedByOther,
  draftOf,
  editReason,
  isBusy,
  isConfirmable,
  lostResult,
  sameText,
  undoFailed,
  type Arranging,
  type Draft,
  type QueuedMove,
  type Editing,
  type Waiting,
  type WaitingRemove,
  type WaitingSave,
} from '../edit';
import type { Switched } from '../press-guard';
import type { ChangeResult, MemoSync } from './use-memo-sync';

/** 後始末の要る出来事の知らせ先（画面が持つもの） */
export interface EditScreen {
  /** 足す欄の字 */
  readonly addDraft: () => Draft;
  /** 状態の行に理由を出す（`alert` は送る前の判定） */
  readonly explain: (text: string, alert: boolean) => void;
  /** 状態の行の理由を下ろす */
  readonly calm: () => void;
  /** 自分の操作の結果が出た（状態の行を窓の中へ送る） */
  readonly reveal: () => void;
  readonly focusKeyword: (preventScroll?: boolean) => void;
  /** 一覧の 1 件の「直す」へ。無ければキーワードの欄へ */
  readonly focusRow: (id: string, preventScroll: boolean) => void;
  /** いまの一覧 */
  readonly items: () => readonly MemoItem[] | null;
  /** 動かす・並べ直すの返事 */
  readonly arranged: (op: Arranging, outcome: MemoAckOutcome) => void;
  /** 自分の動かすの返事が分からなくなった（動いていたかもしれない） */
  readonly moveLost: () => void;
}

/** 状態と、返事が届いた瞬間にも読める写し */
function useStateRef<T>(initial: T) {
  const [value, setValue] = useState(initial);
  const ref = useRef(value);
  const set = (next: T): void => {
    ref.current = next;
    setValue(next);
  };
  return [value, set, ref] as const;
}

export const draftKey = ({ keyword, body }: Draft): string => JSON.stringify([keyword, body]);

export function useMemoEdit(screen: EditScreen) {
  const [editing, setEditing, editingRef] = useStateRef<Editing | null>(null);
  const [waiting, setWaiting, waitingRef] = useStateRef<readonly Waiting[]>([]);
  const [removed, setRemoved, removedRef] = useStateRef<{ readonly id: string; readonly content: Draft } | null>(null);
  const [undone, setUndone] = useState(false);
  /** 画面が替わった直後の印（二度押しの守り） */
  const switched = useRef<Switched | null>(null);
  const pendingFocus = useRef<{ to: 'keyword'; quiet?: boolean } | { to: 'row'; id: string; quiet?: boolean } | null>(null);
  /** 断られた「元に戻す」の理由 */
  const [undoFailure, setUndoFailure] = useState<string | null>(null);
  /** 印を知らせ直す合図 */
  const [resend, setResend] = useState(0);

  const switchTo = (kind: Switched['kind'], shown: Draft, row?: string): void => {
    switched.current = { at: Date.now(), kind, draft: draftKey(shown), row };
  };

  /** 状態の行の理由を下ろす */
  const calm = (): void => {
    screen.calm();
    setUndoFailure(null);
  };

  /** 直すのを終えて足す欄へ戻る。`focus` が null なら、フォーカスは動かさない */
  const close = (focus: typeof pendingFocus.current): void => {
    setEditing(null);
    switchTo('layout', screen.addDraft(), focus?.to === 'row' ? focus.id : undefined);
    calm();
    pendingFocus.current = focus;
  };

  /** 返事でフォーカスを移してよいのは、押した場所（消えるボタン）か body にある時だけ。打っている欄からは奪わない */
  const ifStillThere = <F,>(from: Element | null, focus: F): F | null =>
    document.activeElement === document.body || document.activeElement === from ? focus : null;

  useLayoutEffect(() => {
    const focus = pendingFocus.current;
    if (focus === null) return;
    pendingFocus.current = null;
    if (focus.to === 'row') screen.focusRow(focus.id, focus.quiet === true);
    else screen.focusKeyword(focus.quiet === true);
  });

  const start = (item: MemoItem): void => {
    const current = editingRef.current;
    if (current?.id === item.id) {
      screen.focusKeyword();
      return;
    }
    const saveWaiting = waitingRef.current.some((op) => op.kind === 'save' && op.since === null && op.id === current?.id);
    if (current !== null && (!sameText(current.draft, current.base) || saveWaiting)) {
      screen.explain(SAVE_OR_CANCEL_FIRST, true);
      screen.reveal();
      return;
    }
    setEditing({ id: item.id, base: draftOf(item), draft: draftOf(item) });
    setUndone(false);
    calm();
    screen.focusKeyword();
  };

  const change = (draft: Draft): void => {
    const current = editingRef.current;
    if (current !== null) setEditing({ ...current, draft });
  };

  const cancel = (): void => {
    const current = editingRef.current;
    if (current !== null) close({ to: 'row', id: current.id });
  };

  /** 返事を待つ操作を足す */
  const wait = (op: Waiting): void => setWaiting([...waitingRef.current, op]);

  /** 動かすの返事待ちがあれば、その後ろに積む */
  const enqueue = (move: QueuedMove): boolean => {
    const first = waitingRef.current.find((op) => op.kind === 'move');
    if (first === undefined) return false;
    setWaiting(waitingRef.current.map((op) => (op === first ? { ...first, queue: [...first.queue, move] } : op)));
    return true;
  };

  /** 消すを送ったら、その 1 件の積んだ続きは送らない */
  const dropQueued = (id: string): void =>
    setWaiting(
      waitingRef.current.map((op) => (op.kind === 'move' ? { ...op, queue: op.queue.filter((q) => q.id !== id) } : op)),
    );

  /** 消すを送った（返事待ちか、消せた）1 件 */
  const removing = (id: string): boolean =>
    removedRef.current?.id === id || waitingRef.current.some((op) => op.kind === 'remove' && op.id === id);

  const arranging = (): boolean => waitingRef.current.some((op) => op.kind === 'sort' || op.kind === 'unsort');

  /** 保存が通った。いま直しているのがその 1 件の時だけ、閉じる（書き足していれば開いたまま） */
  const saved = (save: WaitingSave, quiet: boolean): void => {
    const next = afterSaved(editingRef.current, save);
    if (next.kind === 'close') close(ifStillThere(save.from, { to: 'row', id: save.id, quiet }));
    else if (next.kind === 'keep') {
      setEditing(next.editing);
      calm();
      // サーバーは印を下ろしているので、知らせ直す
      setResend((n) => n + 1);
    }
    screen.reveal();
  };

  const failed = (reason: string): void => {
    screen.explain(reason, false);
    screen.reveal();
  };

  const settle = (result: ChangeResult): void => {
    const all = waitingRef.current;
    if (result.seq === null) {
      const checked = all.filter(isConfirmable);
      const lost = checked.length < all.length;
      if (!lost && !checked.some((op) => op.since === null)) return;
      // 直す・消す・戻すは、次の一覧で通ったかを確かめる。動かす・並べ直すは、続きの押下ごと捨てて理由を出す
      const since = screen.items() ?? [];
      if (all.some((op) => op.kind === 'move')) screen.moveLost();
      setWaiting(checked.map((op) => ({ ...op, since: op.since ?? since })));
      failed(result.reason);
      return;
    }
    const { seq, outcome } = result;
    const op = all.find((candidate) => candidate.seq === seq);
    if (op === undefined) return;
    setWaiting(all.filter((candidate) => candidate !== op));
    if (!isConfirmable(op)) {
      screen.arranged(op, outcome);
    } else if (op.kind === 'save') {
      if (outcome === 'saved') saved(op, false);
      else if (editingRef.current?.id !== op.id) failed(PREVIOUS_SAVE_FAILED);
      else failed(editReason(outcome as MemoRejectedOutcome));
    } else if (op.kind === 'remove') {
      if (outcome !== 'removed') {
        failed(editReason(outcome as MemoRejectedOutcome));
        return;
      }
      removedNow(op, false);
    } else if (op.kind === 'restore') {
      if (outcome === 'restored') {
        restoredNow(op, false);
        return;
      }
      const reason = undoFailed(outcome as MemoRejectedOutcome);
      // もう戻せないものは下ろす。混み合い・件数の上限は、後で押し直せる
      if (outcome !== 'MEMO_GONE') notRestored(op, reason);
      else {
        if (removedRef.current?.id === op.id) setRemoved(null);
        failed(reason);
      }
    } else op satisfies never;
  };

  /** 消すが通った。`quiet` はフォーカスを移しても送らない */
  const removedNow = (op: WaitingRemove, quiet: boolean): void => {
    setRemoved({ id: op.id, content: op.content });
    setUndone(false);
    // 前の理由が残っていると「元に戻す」が隠れる
    calm();
    if (editingRef.current?.id === op.id) close(ifStillThere(op.from, { to: 'keyword', quiet }));
    screen.reveal();
  };

  const restoredNow = (op: Waiting, quiet: boolean): void => {
    // 後から別の 1 件を消していれば、そちらの「元に戻す」は残す
    if (removedRef.current !== null && removedRef.current.id !== op.id) return;
    setRemoved(null);
    setUndone(true);
    calm();
    pendingFocus.current = ifStillThere(op.from, { to: 'keyword', quiet });
    screen.reveal();
  };

  /** 戻せなかったが、まだ押せる。理由は「元に戻す」の横に出す */
  const notRestored = (op: Waiting, reason: string): void => {
    // 後から別の 1 件を消していれば、そちらの「消しました」を残す
    if (removedRef.current !== null && removedRef.current.id !== op.id) return;
    if (removedRef.current === null) {
      failed(reason);
      return;
    }
    screen.calm();
    setUndoFailure(reason);
    screen.reveal();
  };

  /** 一覧が届いた。返事の分からなくなった操作が通ったかを確かめる（押してから時間が経っているので、送らない） */
  const received = (items: readonly MemoItem[]): void => {
    for (const op of waitingRef.current) {
      if (!isConfirmable(op) || op.since === null) continue;
      const result = lostResult(op, items);
      if (result === 'wait') continue;
      setWaiting(waitingRef.current.filter((candidate) => candidate !== op));
      if (op.kind === 'save') {
        if (result === 'passed') saved(op, true);
      } else if (op.kind === 'remove') {
        if (result === 'passed') removedNow(op, true);
        else failed(REMOVE_FAILED);
      } else if (op.kind === 'restore') {
        if (result === 'passed') restoredNow(op, true);
        else notRestored(op, UNDO_FAILED);
      } else op satisfies never;
    }
  };

  useEffect(() => {
    if (removed === null) return;
    const timer = setTimeout(() => setRemoved(null), REMOVED_TTL_MS);
    return () => clearTimeout(timer);
    // `setRemoved` は描くたびに作り直すが、中身は同じ（期限は消した時から数える）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [removed]);

  return {
    editing,
    waiting,
    removed,
    undone,
    undoFailure,
    forgetUndoFailure: () => setUndoFailure(null),
    resend,
    switched,
    switchTo,
    start,
    change,
    cancel,
    close,
    wait,
    enqueue,
    dropQueued,
    removing,
    arranging,
    settle,
    received,
    forgetUndone: () => setUndone(false),
  };
}

/**
 * 直している 1 件の、いまの一覧との食い違い。あわせて、ほかの人に出す印を知らせ、
 * 役割が替わった（消された・戻った）直後の押下を受けないようにする。
 */
export function useEditedItem(
  { editing, waiting, resend, switchTo, received }: ReturnType<typeof useMemoEdit>,
  sync: Pick<MemoSync, 'items' | 'joined' | 'announceEditing'>,
) {
  const current = editing === null ? undefined : sync.items?.find((item) => item.id === editing.id);
  const mine = (kind: Waiting['kind']): boolean =>
    waiting.some((op) => op.kind === kind && op.id === editing?.id && (op.kind !== 'save' || op.since === null));
  // 返事の分からなくなった消すも数える（確かめる前に「消されました」と言わない）
  const gone = editing !== null && current === undefined && !mine('remove');
  const changed = editing !== null && current !== undefined && !mine('save') && changedByOther(editing, current);
  const busy = editing !== null && isBusy(waiting, editing.id);

  const receive = useRef(received);
  receive.current = received;
  const { items } = sync;
  useLayoutEffect(() => {
    if (items !== null) receive.current(items);
  }, [items]);

  const wasGone = useRef(false);
  useLayoutEffect(() => {
    if (editing !== null && gone !== wasGone.current) switchTo('layout', editing.draft);
    wasGone.current = gone;
  }, [gone, editing, switchTo]);

  const announced = sync.joined && current !== undefined && editing !== null ? editing.id : null;
  const told = useRef<{ id: string | null; resend: number }>({ id: null, resend: 0 });
  const { joined, announceEditing } = sync;
  useEffect(() => {
    if (!joined) {
      told.current = { id: null, resend };
      return;
    }
    if (told.current.id === announced && (announced === null || told.current.resend === resend)) return;
    told.current = { id: announced, resend };
    announceEditing(announced);
  }, [announced, joined, announceEditing, resend]);

  return { current, gone, changed, busy };
}
