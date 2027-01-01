/**
 * 直す・消す・元に戻すの画面の状態（#956・`docs/adr/0045` 決定 5）。同期は `use-memo-sync.ts` が持ち、
 * ここは受け取った結果を画面の状態へ当てる。
 *
 * - **直すのは入力欄で行う**（行の中に欄を開かない）。足す欄の書きかけは呼び出し側が別に持つので、閉じれば戻る
 * - 保存・消すは、返事が来るまで閉じない。断られたら字を残す。保存を送った後に書き足していれば、閉じずに直し続ける
 * - 消した 1 件は、次に消すか {@link REMOVED_TTL_MS} まで「元に戻す」を持つ
 * - 直している 1 件が消されたら（自分が消したのでなければ）`gone`。保存は「新しく足す」になる
 * - 直している間は、ほかの人に印を出すために知らせる（繋ぎ直した・戻された時は知らせ直す）
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { REMOVED_TTL_MS, memoErrorMessageFor, type MemoItem } from '@tasuki/memo-core';
import type { Draft } from '../components/Composer';
import { SAVE_OR_CANCEL_FIRST, undoFailed } from '../copy';
import { changedByOther, draftOf, sameText, type Editing } from '../edit';
import type { Switched } from '../press-guard';
import type { ChangeResult, MemoSync } from './use-memo-sync';

interface Pending {
  readonly save: { readonly seq: number; readonly sent: Draft; readonly text: Draft } | null;
  readonly remove: { readonly seq: number; readonly id: string; readonly content: Draft } | null;
  readonly restore: number | null;
}

const NOTHING_PENDING: Pending = { save: null, remove: null, restore: null };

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
  readonly focusKeyword: () => void;
  /** 一覧の 1 件の「直す」へ。無ければキーワードの欄へ */
  readonly focusRow: (id: string) => void;
  /** フォーカスが、入力欄の中か body にある（返事が届いた時に、よそからフォーカスを奪わない） */
  readonly holdsFocus: () => boolean;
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
  const [pending, setPending, pendingRef] = useStateRef<Pending>(NOTHING_PENDING);
  const [removed, setRemoved] = useState<{ readonly id: string; readonly content: Draft } | null>(null);
  const [undone, setUndone] = useState(false);
  /** 画面が替わった直後の印（二度押しの守り） */
  const switched = useRef<Switched | null>(null);
  const pendingFocus = useRef<{ to: 'keyword' } | { to: 'row'; id: string } | null>(null);
  /** 印を知らせ直す合図 */
  const [resend, setResend] = useState(0);

  const switchTo = (kind: Switched['kind'], shown: Draft): void => {
    switched.current = { at: Date.now(), kind, draft: draftKey(shown) };
  };

  /** 直すのを終えて足す欄へ戻る */
  const close = (focus: NonNullable<typeof pendingFocus.current>): void => {
    setEditing(null);
    switchTo('layout', screen.addDraft());
    screen.calm();
    if (screen.holdsFocus()) pendingFocus.current = focus;
  };

  useLayoutEffect(() => {
    const focus = pendingFocus.current;
    if (focus === null) return;
    pendingFocus.current = null;
    if (focus.to === 'row') screen.focusRow(focus.id);
    else screen.focusKeyword();
  });

  const start = (item: MemoItem): void => {
    const current = editingRef.current;
    if (current?.id === item.id) {
      screen.focusKeyword();
      return;
    }
    if (current !== null && (!sameText(current.draft, current.base) || pendingRef.current.save !== null)) {
      screen.explain(SAVE_OR_CANCEL_FIRST, true);
      screen.reveal();
      return;
    }
    setEditing({ id: item.id, base: draftOf(item), draft: draftOf(item) });
    setUndone(false);
    screen.calm();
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

  /** 保存を送った。`text` は整えた字（サーバーに残る字） */
  const saving = (seq: number, sent: Draft, text: Draft): void => setPending({ ...pendingRef.current, save: { seq, sent, text } });
  const removing = (seq: number, id: string, content: Draft): void =>
    setPending({ ...pendingRef.current, remove: { seq, id, content } });
  const restoring = (seq: number): void => setPending({ ...pendingRef.current, restore: seq });

  const settle = (result: ChangeResult): void => {
    const waiting = pendingRef.current;
    if (waiting.save === null && waiting.remove === null && waiting.restore === null) return;
    if (result.seq === null) {
      setPending(NOTHING_PENDING);
      screen.explain(result.reason, false);
      screen.reveal();
      return;
    }
    const failed = (reason: string): void => {
      screen.explain(reason, false);
      screen.reveal();
    };
    const { seq, outcome } = result;
    if (waiting.save?.seq === seq) {
      setPending({ ...waiting, save: null });
      if (outcome !== 'saved') {
        failed(memoErrorMessageFor(outcome as Exclude<typeof outcome, 'removed' | 'restored'>));
        return;
      }
      const current = editingRef.current;
      if (current === null) return;
      if (sameText(current.draft, waiting.save.sent)) close({ to: 'row', id: current.id });
      else {
        // サーバーは印を下ろしているので、知らせ直す
        setEditing({ ...current, base: waiting.save.text });
        setResend((n) => n + 1);
      }
      screen.reveal();
    } else if (waiting.remove?.seq === seq) {
      setPending({ ...waiting, remove: null });
      if (outcome !== 'removed') {
        failed(memoErrorMessageFor(outcome as Exclude<typeof outcome, 'saved' | 'restored'>));
        return;
      }
      setRemoved({ id: waiting.remove.id, content: waiting.remove.content });
      setUndone(false);
      if (editingRef.current?.id === waiting.remove.id) close({ to: 'keyword' });
      screen.reveal();
    } else if (waiting.restore === seq) {
      setPending({ ...waiting, restore: null });
      if (outcome === 'restored') {
        setRemoved(null);
        setUndone(true);
        screen.calm();
        if (screen.holdsFocus()) pendingFocus.current = { to: 'keyword' };
        screen.reveal();
        return;
      }
      // もう戻せないものは下ろす。混み合い・件数の上限は、後で押し直せる
      if (outcome === 'MEMO_GONE') setRemoved(null);
      failed(undoFailed(memoErrorMessageFor(outcome as Exclude<typeof outcome, 'saved' | 'removed'>)));
    }
  };

  useEffect(() => {
    if (removed === null) return;
    const timer = setTimeout(() => setRemoved(null), REMOVED_TTL_MS);
    return () => clearTimeout(timer);
  }, [removed]);

  return {
    editing,
    pending,
    removed,
    undone,
    resend,
    switched,
    switchTo,
    start,
    change,
    cancel,
    close,
    saving,
    removing,
    restoring,
    settle,
    forgetUndone: () => setUndone(false),
    pendingRef,
  };
}

/**
 * 直している 1 件の、いまの一覧との食い違い。あわせて、ほかの人に出す印を知らせ、
 * 役割が替わった（消された・戻った）直後の押下を受けないようにする。
 */
export function useEditedItem(
  { editing, pending, resend, switchTo }: ReturnType<typeof useMemoEdit>,
  sync: Pick<MemoSync, 'items' | 'joined' | 'announceEditing'>,
) {
  const current = editing === null ? undefined : sync.items?.find((item) => item.id === editing.id);
  const gone = editing !== null && current === undefined && pending.remove === null;
  const changed = editing !== null && current !== undefined && pending.save === null && changedByOther(editing, current);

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

  return { current, gone, changed };
}
