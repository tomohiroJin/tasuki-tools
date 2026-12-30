/**
 * お題の一覧（#448）。出した話題を全員で並べる。判断（送る行・戻す字・返事の見分け）は `topic-list-view.ts` が持つ。
 *
 * ## ほかの人の操作が届いても、打ちかけの字とフォーカスを動かさない
 *
 * 行の key は話題の id なので、並べ替えでは同じ要素が動き、打った字は残る（動いた要素のフォーカスは React が戻す）。
 * 要素ごと消えたときは戻らないので、描く直前にフォーカスのあった要素を覚え、同じ位置の行か足す欄へ移す。
 */
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { isOnStage, MAX_LIST_ITEMS, topicListRejectMessageFor, type Topic, type TopicList } from '@tasuki/topic-core';
import { InlineConfirm, TakeawayPutButton, type TakeawayPort } from '@tasuki/web-kit/room';
import {
  LIST_ADD_BUTTON,
  LIST_ADD_LABEL,
  LIST_ADD_PLACEHOLDER,
  LIST_ADDED_SUFFIX,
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
import { useKeepInPlace } from '../hooks/use-keep-in-place';
import type { AddReply, EditReply, LostReply } from '../hooks/use-topic-sync';
import {
  focusAfterRemove,
  IDLE_ADD,
  restoreLines,
  settleAdd,
  settleEdit,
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
  readonly lostReply: LostReply | null;
  onAdd(titles: readonly string[]): void;
  onEdit(id: string, title: string, from: string): void;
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

export function TopicListPanel({ list, topic, enabled, takeaway, addReply, editReply, lostReply, onAdd, onEdit, onRemove, onMove, onClear, onRaise }: Props) {
  const [add, setAdd] = useState<AddState>(IDLE_ADD);
  const [openId, setOpenId] = useState<string | null>(null);
  // 直しは話題ごとに持つ。捨てるのは「やめる」と Esc だけ（ほかの行を開いても、打った字は残る）
  const [edits, setEdits] = useState<Readonly<Record<string, EditState>>>({});
  /** 1 件を書き換える。null なら欄を閉じる */
  const setEdit = (target: string, next: EditState | null): void =>
    setEdits(({ [target]: _old, ...rest }) => (next === null ? rest : { ...rest, [target]: next }));
  const waiting = Object.values(edits).some((e) => e.sent !== null);
  const [notice, setNotice] = useState<string | null>(null);
  const expectedRef = useRef<Expected | null>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const addRef = useRef<HTMLTextAreaElement>(null);
  /** 次の描画の後にフォーカスを置く要素のセレクタ */
  const focusRef = useRef<string | null>(null);
  /** 返事を待っている行の数（足せた件数を知らせるため） */
  const sentCountRef = useRef(0);
  const id = useId();
  const count = list.items.length;
  // 自分の「上へ」「下へ」で行が動いたら、押したボタンの画面の上の位置を保つ
  const place = useKeepInPlace(({ id: moved, toIndex }) => list.items[toIndex]?.id === moved);

  // 描く直前（DOM を変える前）のフォーカス。この区画の中にあったときだけ覚える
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
    if (focused === null || focused.isConnected || document.activeElement !== document.body) return;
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
    // 直している話題が消されたら、打った字を足す欄へ移す
    const gone = Object.values(edits).filter((e) => !list.items.some((i) => i.id === e.id));
    if (gone.length === 0) return;
    for (const e of gone) setEdit(e.id, null);
    setOpenId((current) => (gone.some((e) => e.id === current) ? null : current));
    setAdd((s) => ({ ...s, text: restoreLines(s.text, gone.map((e) => e.draft)) }));
    setNotice(LIST_GONE_STATUS);
  }, [list, topic, edits]);

  useEffect(() => {
    if (addReply === null) return;
    const added = sentCountRef.current - addReply.refused.length;
    setAdd((s) => settleAdd(s, addReply.refused, addReply.list));
    if (added > 0) setNotice(`${added}${LIST_ADDED_SUFFIX}`);
  }, [addReply]);

  /** 受け終えた直しの返事（同じ返事で、後から送った直しを畳まない） */
  const handledEditRef = useRef<EditReply | null>(null);
  useEffect(() => {
    if (editReply === null || handledEditRef.current === editReply) return;
    handledEditRef.current = editReply;
    const { id: target, reason } = editReply;
    const edit = edits[target];
    const current = list.items.find((i) => i.id === target)?.title;
    if (edit === undefined || current === undefined) return;
    const next = settleEdit(edit, reason, current);
    setEdit(target, next);
    if (reason !== null) return;
    setNotice(LIST_SAVED_STATUS);
    if (next !== null) return;
    // 保存した欄にいた人は、同じ行の「直す」へ戻す。ほかの所にいる人の行は開け直さない
    if (sectionRef.current?.querySelector(`[data-editor="${target}"]`)?.contains(document.activeElement)) {
      setOpenId(target);
      focusRef.current = `[data-edit="${target}"]`;
    }
  }, [editReply, edits, list]);

  // 失敗か入り直し。返事を待っていた操作は、もう待たない
  useEffect(() => {
    if (lostReply === null) return;
    expectedRef.current = null;
    setAdd((s) => settleAdd(s, null, lostReply.list));
    setEdits((all) => Object.fromEntries(Object.entries(all).map(([key, e]) => [key, { ...e, sent: null }])));
  }, [lostReply]);

  /** 操作を送る。前の知らせは下ろし、結果が届いたら `expected` を伝える */
  const sending = (expected: Expected | null, run: () => void): void => {
    setNotice(null);
    place.forget();
    expectedRef.current = expected;
    run();
  };

  const submit = (): void => {
    if (!enabled) return;
    const next = submitAdd(add, list);
    setAdd(next.state);
    const titles = next.send;
    if (titles === null) return;
    sentCountRef.current = titles.length;
    sending(null, () => onAdd(titles));
  };

  const cancelEdit = (target: string): void => {
    setOpenId(target);
    focusRef.current = `[data-edit="${target}"]`;
    setEdit(target, null);
  };

  const save = (edit: EditState): void => {
    const next = submitEdit(list, edit);
    if (next.state === null) {
      cancelEdit(edit.id);
      return;
    }
    setEdit(edit.id, next.state);
    const title = next.send;
    if (title !== null) sending(null, () => onEdit(edit.id, title, edit.from));
  };

  const remove = (target: string): void => {
    const next = focusAfterRemove(list.items, target);
    setOpenId(null);
    // 次の行は閉じているので、続けて押しても操作が開くだけ
    (next === null ? addRef.current : sectionRef.current?.querySelector<HTMLElement>(`[data-row="${next}"]`))?.focus();
    sending({ done: (l) => !l.items.some((i) => i.id === target), text: LIST_REMOVED_STATUS }, () => onRemove(target));
  };

  const busy = add.sent !== null || add.text.trim() === '';
  const quiet = count === 0 && notice === null && add.rejected.length === 0;

  return (
    <section ref={sectionRef} className="topic-panel topic-list ui-panel" aria-labelledby={`${id}-heading`}>
      {/* 見出しは region の名前に残し、目には出さない（上のタブが同じ字で示す） */}
      <h2 id={`${id}-heading`} className="ui-visually-hidden">
        {LIST_HEADING}
      </h2>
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
      {/* 知らせと件数の場所。話題がある間は 1 行を取り続けるので、知らせが出ても行が下へずれない
          （続けて押す指が別の話題に当たらない）。空の間は場所を取らない（読み上げの領域は先に置いておく） */}
      <div className={quiet ? 'ui-visually-hidden' : 'topic-list-meta'}>
        <div className="topic-list-status" role="status">
          {notice !== null && <p className="ui-note topic-list-text">{notice}</p>}
          {add.rejected.length > 0 && (
            <>
              <p className="ui-note ui-note--error topic-list-text">{LIST_REJECTED_HEADING}</p>
              {add.rejected.map((line, i) => (
                // 全文は欄に残っているので、理由を主にして題は 1 行で切る
                <p key={i} className="ui-note topic-list-rejected">
                  <span>{topicListRejectMessageFor(line.reason)}</span>
                  <span className="topic-list-rejected-title">{line.title}</span>
                </p>
              ))}
            </>
          )}
        </div>
        {count > 0 && <p className="ui-note topic-list-text topic-list-count">{`${count} / ${MAX_LIST_ITEMS}`}</p>}
      </div>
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
                edit={edits[item.id] ?? null}
                mark={isOnStage(topic, item) ? 'stage' : item.raised ? 'raised' : null}
                enabled={enabled}
                waiting={waiting}
                onToggle={() => setOpenId((current) => (current === item.id ? null : item.id))}
                onRaise={() =>
                  sending({ done: (_, t) => t?.title === item.title && t.body === '', text: LIST_RAISED_STATUS }, () => onRaise(item.id))
                }
                onStartEdit={() => setEdit(item.id, startEdit(item.id, item.title))}
                onDraft={(draft) => setEdits((all) => (all[item.id] === undefined ? all : { ...all, [item.id]: { ...all[item.id]!, draft } }))}
                onSave={() => {
                  const edit = edits[item.id];
                  if (edit !== undefined) save(edit);
                }}
                onCancel={() => cancelEdit(item.id)}
                onMove={(toIndex, button) => {
                  sending({ done: (l) => l.items[toIndex]?.id === item.id, text: LIST_MOVED_STATUS }, () => onMove(item.id, toIndex));
                  place.keep(button, { id: item.id, toIndex });
                }}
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
