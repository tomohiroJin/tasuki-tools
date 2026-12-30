/**
 * お題の一覧（#448）。出した話題を全員で並べる。判断（送る行・戻す字・返事の見分け）は `topic-list-view.ts` が持つ。
 *
 * ## ほかの人の操作が届いても、打ちかけの字とフォーカスを動かさない
 *
 * 行の key は話題の id なので、並べ替えでは同じ要素が動く。ただし DOM を動かすとブラウザはフォーカスを外すので、
 * 描く直前にフォーカスのあった要素を覚え、外れていたら戻す。要素ごと消えたら、同じ位置の行か足す欄へ移す。
 */
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { MAX_LIST_ITEMS, topicListRejectMessageFor, type Topic, type TopicList } from '@tasuki/topic-core';
import { InlineConfirm, TakeawayPutButton, type TakeawayPort } from '@tasuki/web-kit/room';
import {
  LIST_ADD_BUTTON,
  LIST_ADD_LABEL,
  LIST_ADD_PLACEHOLDER,
  LIST_ADDED_STATUS,
  LIST_CANCEL_BUTTON,
  LIST_CLEAR_BUTTON,
  LIST_CLEAR_TEXT_SUFFIX,
  LIST_CLEARED_STATUS,
  LIST_EMPTY_HINT,
  LIST_GONE_STATUS,
  LIST_HEADING,
  LIST_MOVED_STATUS,
  LIST_RAISED_STATUS,
  LIST_REJECTED_HEADING,
  LIST_REMOVED_STATUS,
  LIST_SAVED_STATUS,
} from '../copy';
import type { AddReply, EditReply } from '../hooks/use-topic-sync';
import {
  editOutcome,
  focusAfterRemove,
  IDLE_ADD,
  restoreLines,
  settleAdd,
  startEdit,
  submitAdd,
  submitEdit,
  type AddState,
  type EditState,
} from '../topic-list-view';
import { topicMarkdown } from '../topic-markdown';
import { isComposingEnter, TopicListRow } from './TopicListRow';

/** 足す欄を広げる行の上限（これより長い貼り付けは欄の中でスクロールする） */
const MAX_ADD_ROWS = 8;

interface Props {
  readonly list: TopicList;
  readonly topic: Topic | null;
  readonly enabled: boolean;
  readonly takeaway?: TakeawayPort | undefined;
  readonly addReply: AddReply | null;
  readonly editReply: EditReply | null;
  onAdd(titles: readonly string[]): void;
  onEdit(id: string, title: string): void;
  onRemove(id: string): void;
  onMove(id: string, toIndex: number): void;
  onClear(): void;
  onRaise(id: string): void;
}

/** 自分の操作が届いた一覧に映ったら伝える知らせ */
interface Expected {
  readonly done: (list: TopicList, topic: Topic | null) => boolean;
  readonly text: string;
}

export function TopicListPanel({ list, topic, enabled, takeaway, addReply, editReply, onAdd, onEdit, onRemove, onMove, onClear, onRaise }: Props) {
  const [add, setAdd] = useState<AddState>(IDLE_ADD);
  const [openId, setOpenId] = useState<string | null>(null);
  const [edit, setEdit] = useState<EditState | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const expectedRef = useRef<Expected | null>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const addRef = useRef<HTMLTextAreaElement>(null);
  /** 次の描画の後にフォーカスを置く要素のセレクタ */
  const focusRef = useRef<string | null>(null);
  const id = useId();
  const count = list.items.length;

  // 描く直前（DOM を動かす前）のフォーカス。この区画の中にあったときだけ覚える
  const active = typeof document === 'undefined' ? null : document.activeElement;
  const focused = active instanceof HTMLElement && sectionRef.current?.contains(active) === true ? active : null;

  useLayoutEffect(() => {
    const section = sectionRef.current;
    if (section === null) return;
    const wanted = focusRef.current;
    if (wanted !== null) {
      focusRef.current = null;
      section.querySelector<HTMLElement>(wanted)?.focus();
      return;
    }
    if (focused === null || document.activeElement !== document.body) return;
    if (focused.isConnected) {
      focused.focus({ preventScroll: true });
      return;
    }
    // 消えた。直していた欄なら足す欄へ（打った字もそこへ移る）、行なら同じ位置の行へ
    const at = focused.closest('[data-editor]') === null ? focused.closest('li')?.dataset['index'] : undefined;
    const rows = section.querySelectorAll<HTMLElement>('[data-row]');
    const next = at === undefined ? undefined : rows[Math.min(Number(at), rows.length - 1)];
    (next ?? addRef.current)?.focus();
  });

  // 届いた一覧に、自分の操作の結果が映ったかを見る
  useEffect(() => {
    const expected = expectedRef.current;
    if (expected?.done(list, topic)) {
      expectedRef.current = null;
      setNotice(expected.text);
    }
    if (edit === null) return;
    const outcome = editOutcome(list, edit);
    if (outcome === null) return;
    setEdit(null);
    if (outcome === 'saved') {
      setNotice(LIST_SAVED_STATUS);
      if (sectionRef.current?.querySelector('[data-editor]')?.contains(document.activeElement)) focusRef.current = `[data-edit="${edit.id}"]`;
    } else {
      setOpenId(null);
      setAdd((s) => ({ ...s, text: restoreLines(s.text, [edit.draft]) }));
      setNotice(LIST_GONE_STATUS);
    }
  }, [list, topic, edit]);

  useEffect(() => {
    if (addReply === null) return;
    setAdd((s) => settleAdd(s, addReply.refused, addReply.list));
    if (addReply.refused?.length === 0) setNotice(LIST_ADDED_STATUS);
  }, [addReply]);

  useEffect(() => {
    if (editReply === null) return;
    setEdit((e) => (e === null || e.sent === null ? e : { ...e, sent: null, error: editReply.message ?? e.error }));
  }, [editReply]);

  /** 操作を送る。前の知らせは下ろし、結果が届いたら `expected` を伝える */
  const sending = (expected: Expected | null, run: () => void): void => {
    setNotice(null);
    expectedRef.current = expected;
    run();
  };

  const submit = (): void => {
    if (!enabled) return;
    const next = submitAdd(add, list);
    setAdd(next.state);
    const titles = next.send;
    if (titles !== null) sending(null, () => onAdd(titles));
  };

  const cancelEdit = (): void => {
    if (edit === null) return;
    focusRef.current = `[data-edit="${edit.id}"]`;
    setEdit(null);
  };

  const save = (): void => {
    if (edit === null) return;
    const next = submitEdit(list, edit);
    if (next.state === null) {
      cancelEdit();
      return;
    }
    setEdit(next.state);
    const { id: target } = edit;
    const title = next.send;
    if (title !== null) sending(null, () => onEdit(target, title));
  };

  const remove = (target: string): void => {
    const next = focusAfterRemove(list.items, target);
    setOpenId(null);
    // 次の行は閉じているので、続けて押しても操作が開くだけ
    (next === null ? addRef.current : sectionRef.current?.querySelector<HTMLElement>(`[data-row="${next}"]`))?.focus();
    sending({ done: (l) => !l.items.some((i) => i.id === target), text: LIST_REMOVED_STATUS }, () => onRemove(target));
  };

  const busy = add.sent !== null || add.text.trim() === '';
  const showStatus = count > 0 || notice !== null || add.rejected.length > 0;

  return (
    <section ref={sectionRef} className="topic-panel topic-list ui-panel" aria-labelledby={`${id}-heading`}>
      <div className="topic-list-head">
        <h2 id={`${id}-heading`}>{LIST_HEADING}</h2>
        {count > 0 && <span className="ui-note">{`${count} / ${MAX_LIST_ITEMS}`}</span>}
      </div>
      {count === 0 && <p className="ui-note topic-list-text">{LIST_EMPTY_HINT}</p>}
      <form
        className="topic-list-add"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
          addRef.current?.focus();
        }}
      >
        <label htmlFor={`${id}-add`} className="ui-visually-hidden">
          {LIST_ADD_LABEL}
        </label>
        <textarea
          ref={addRef}
          id={`${id}-add`}
          className="ui-input topic-list-field"
          rows={Math.min(add.text.split('\n').length, MAX_ADD_ROWS)}
          placeholder={LIST_ADD_PLACEHOLDER}
          value={add.text}
          onChange={(e) => setAdd((s) => ({ ...s, text: e.target.value }))}
          onKeyDown={(e) => {
            // Shift+Enter は改行（何件かを打ってまとめて足せる）
            if (e.key !== 'Enter' || e.shiftKey) return;
            e.preventDefault();
            if (!isComposingEnter(e)) submit();
          }}
        />
        <button type="submit" className="ui-button" aria-disabled={!enabled || busy}>
          {LIST_ADD_BUTTON}
        </button>
      </form>
      {showStatus && (
        // 空の間は場所を取らない（読み上げの領域は先に置いておく）
        <div className={notice === null && add.rejected.length === 0 ? 'ui-visually-hidden' : 'topic-list-status'} role="status">
          {notice !== null && <p className="ui-note topic-list-text">{notice}</p>}
          {add.rejected.length > 0 && (
            <>
              <p className="ui-note ui-note--error topic-list-text">{LIST_REJECTED_HEADING}</p>
              {add.rejected.map((line, i) => (
                <p key={i} className="ui-note topic-list-text">
                  {`${line.title} — ${topicListRejectMessageFor(line.reason)}`}
                </p>
              ))}
            </>
          )}
        </div>
      )}
      {count > 0 && (
        <>
          <ol className="topic-list-items">
            {list.items.map((item, index) => (
              <TopicListRow
                key={item.id}
                item={item}
                index={index}
                count={count}
                open={openId === item.id}
                edit={edit?.id === item.id ? edit : null}
                enabled={enabled}
                onToggle={() => {
                  setEdit(null);
                  setOpenId((current) => (current === item.id ? null : item.id));
                }}
                onRaise={() =>
                  sending({ done: (_, t) => t?.title === item.title && t.body === '', text: LIST_RAISED_STATUS }, () => onRaise(item.id))
                }
                onStartEdit={() => setEdit(startEdit(item.id, item.title))}
                onDraft={(draft) => setEdit((e) => (e === null ? e : { ...e, draft }))}
                onSave={save}
                onCancel={cancelEdit}
                onMove={(toIndex) =>
                  sending({ done: (l) => l.items[toIndex]?.id === item.id, text: LIST_MOVED_STATUS }, () => onMove(item.id, toIndex))
                }
                onRemove={() => remove(item.id)}
              />
            ))}
          </ol>
          <div className="topic-list-foot">
            {/* 持ち帰りの帯は 2 つ並べない。場のお題があるときは札の側の帯（中身に一覧も入る） */}
            {takeaway !== undefined && topic === null && (
              <TakeawayPutButton port={takeaway} slot="topic" markdown={topicMarkdown({ topic, list })} />
            )}
            <InlineConfirm
              openLabel={LIST_CLEAR_BUTTON}
              text={`${count}${LIST_CLEAR_TEXT_SUFFIX}`}
              noLabel={LIST_CANCEL_BUTTON}
              yesLabel={LIST_CLEAR_BUTTON}
              disabled={!enabled}
              afterYes="close"
              classNames={{
                openRow: 'topic-list-clear',
                open: 'ui-button ui-button--danger',
                group: 'topic-list-confirm',
                text: 'topic-list-text',
                actions: 'ui-actions',
                yes: 'ui-button ui-button--danger',
              }}
              onConfirm={() => {
                sending({ done: (l) => l.items.length === 0, text: LIST_CLEARED_STATUS }, onClear);
                addRef.current?.focus();
              }}
            />
          </div>
        </>
      )}
    </section>
  );
}
