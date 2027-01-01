/**
 * お題の一覧（#448）。出した話題を全員で並べる。判断（送る行・戻す字・返事の見分け）は `topic-list-view.ts` が持つ。
 *
 * ## ほかの人の操作が届いても、打ちかけの字とフォーカスと画面の位置を動かさない
 *
 * 行の key は話題の id なので、並べ替えでは同じ要素が動き、打った字は残る（動いた要素のフォーカスは React が戻す）。
 * 要素ごと消えたときは戻らないので、描く直前にフォーカスのあった要素を覚え、同じ位置の行か足す欄へ移す。
 */
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { isOnStage, MAX_LIST_ITEMS, topicListRejectMessageFor, type Topic, type TopicList } from '@tasuki/topic-core';
import { InlineConfirm, isComposingEnter, TakeawayPutButton, type TakeawayPort } from '@tasuki/web-kit/room';
import {
  CLOSE,
  LIST_ADD_BUTTON,
  LIST_ADD_LABEL,
  LIST_ADD_PLACEHOLDER,
  LIST_ADDED_SUFFIX,
  LIST_CANCEL_BUTTON,
  LIST_CLEAR_BUTTON,
  LIST_CLEAR_TEXT_SUFFIX,
  LIST_CLEARED_SUFFIX,
  LIST_DISMISS_MARK,
  LIST_EMPTY_HINT,
  LIST_GONE_ONLY_STATUS,
  LIST_GONE_STATUS,
  LIST_HEADING,
  LIST_LISTED_SUFFIX,
  LIST_MORE_PREFIX,
  LIST_MORE_SUFFIX,
  LIST_MOVED_STATUS,
  LIST_RAISED_STATUS,
  LIST_REJECTED_HEADING,
  LIST_REMOVED_SUFFIX,
  LIST_SAVED_STATUS,
  LIST_UNDO_BUTTON,
  LIST_UNDONE_STATUS,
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
import { TopicListRow } from './TopicListRow';

/** 足す欄を広げる行の上限（これより長い貼り付けは欄の中でスクロールする） */
const MAX_ADD_ROWS = 8;
/** 足せなかった理由を出す行の上限（残りは件数にまとめる。行は欄に全部残る） */
const MAX_REJECTED_SHOWN = 3;
/** 「元に戻す」の無い知らせを下ろすまで */
const NOTICE_MS = 5000;
/** 帯のボタンで帯を下ろした後、帯の場所が押下を受け止める長さ（二度押しの 2 回目が後ろの行を開かない） */
const GUARD_MS = 500;

interface Props {
  readonly list: TopicList;
  readonly topic: Topic | null;
  readonly enabled: boolean;
  readonly takeaway?: TakeawayPort | undefined;
  readonly addReply: AddReply | null;
  readonly editReply: EditReply | null;
  readonly lostReply: LostReply | null;
  onAdd(titles: readonly string[], atIndex?: number, votes?: readonly (number | null)[]): void;
  onEdit(id: string, title: string, from: string): void;
  onRemove(id: string): void;
  onMove(id: string, toIndex: number): void;
  onClear(ids: readonly string[]): void;
  onRaise(id: string): void;
}

/** 消した話題の戻し方。`atIndex` は元の位置 */
interface Undo {
  readonly titles: readonly string[];
  readonly atIndex: number;
  /** 消す前の票数（`titles` と同じ並び） */
  readonly votes: readonly (number | null)[];
  /** 消した時に残った話題の票数（id ごと）。変わっていたら次の順が戻されたので、票数は戻さない */
  readonly kept: ReadonlyMap<string, number | null>;
}

const votesById = (items: TopicList['items']): ReadonlyMap<string, number | null> => new Map(items.map((i) => [i.id, i.votes]));

/** 下端の帯の知らせ。`quoted` は長ければ切る題。`undo` のある知らせは、閉じるか次の操作まで残る */
interface Notice {
  readonly text: string;
  readonly quoted?: string;
  readonly undo?: Undo;
  /** 自分の「全部消す」で消えた話題（この中の直しかけが消えても、「元に戻す」を残す） */
  readonly cleared?: ReadonlySet<string>;
  /** この知らせが出ている所へ、後から理由が出た（理由がある間は面の末尾に置く） */
  readonly below?: boolean;
}

/** 「元に戻す」の帯が出ていれば、面の末尾へ移す印を付ける。後から出る知らせには印が無いので、下端に留まる */
const moveBelow = (shown: Notice | null): Notice | null => (shown?.undo === undefined ? shown : { ...shown, below: true });

/**
 * 自分の操作が届いた一覧に映ったら伝える知らせ。`waits` は待つ写しの数で、その間に映らなければ待つのをやめる
 * （後でほかの人が同じ結果を作っても、自分の知らせにしない。続けて押した移動は、押した回数だけ待つ）。消す操作は付けない: 話題の id は使い回さないので
 * 「消した話題が無い」は一度映れば変わらず、付けるとほかの人の変更が先に届いただけで「元に戻す」が出なくなる。
 */
interface Expected {
  readonly waits?: number;
  readonly done: (list: TopicList, topic: Topic | null) => boolean;
  readonly notice: Notice;
}

/**
 * 画面からはみ出していれば、上端に揃える。focus() と `nearest` には任せられない: 拡大した画面では
 * 帯の分の余白が見える範囲より大きくなり、行が画面の外にあっても送らない。jsdom は scrollIntoView を持たないので ?.
 */
function showWhole(element: HTMLElement): void {
  const { top, bottom } = element.getBoundingClientRect();
  if (top < 0 || bottom > window.innerHeight) element.scrollIntoView?.({ block: 'start' });
}

/**
 * `index` の位置から近い、直していない行（後ろを先に見る）。直している欄には入れない:
 * Enter を続けて押すと、2 回目が打ちかけの題を保存してしまう。
 */
function nearestRow(section: HTMLElement | null, index: number): HTMLElement | null {
  const rows = [...(section?.querySelectorAll('li') ?? [])].map((li) => li.querySelector<HTMLElement>('[data-row]'));
  return rows.slice(index).find((r) => r !== null) ?? rows.slice(0, index).reverse().find((r) => r !== null) ?? null;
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
  const [notice, setNotice] = useState<Notice | null>(null);
  // 理由の行を出している間の「N 件を足しました」。下端の帯に出すと理由の上に重なるので、理由と同じ所に出す
  const [addedBeside, setAddedBeside] = useState<string | null>(null);
  // 帯は 1 度出たら場所を取り続ける（消えた時にページが縮んで、行がずれないように）
  const [barUsed, setBarUsed] = useState(false);
  if (notice !== null && !barUsed) setBarUsed(true);
  const barRef = useRef<HTMLDivElement>(null);
  const [guard, setGuard] = useState(false);
  useEffect(() => {
    if (!guard) return;
    const timer = setTimeout(() => setGuard(false), GUARD_MS);
    return () => clearTimeout(timer);
  }, [guard]);
  const expectedRef = useRef<Expected | null>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const addRef = useRef<HTMLTextAreaElement>(null);
  /** 次の描画の後にフォーカスを置く要素のセレクタ */
  const focusRef = useRef<string | null>(null);
  /** 返事を待っている足し方（足せた件数を知らせるため。`undone` は「元に戻す」） */
  const sentRef = useRef({ count: 0, undone: false });
  /** 欄のそばに理由や「もう一覧にあります」が出ている（返事が届いた時に読む） */
  const besideRef = useRef(false);
  const beside = add.rejected.length > 0 || add.listed > 0;
  useLayoutEffect(() => {
    besideRef.current = beside;
  });
  const id = useId();
  const count = list.items.length;
  // 描く直前（DOM を変える前）のフォーカス。この区画の中にあったときだけ覚える
  const active = typeof document === 'undefined' ? null : document.activeElement;
  const focused = active instanceof HTMLElement && sectionRef.current?.contains(active) === true ? active : null;

  // 返事を待っている移動の行き先（続けて押すと、そこから数える）。`left` は返事の来ていない回数
  const [moving, setMoving] = useState<{ id: string; toIndex: number; left: number } | null>(null);
  // 一覧か場のお題が変わったら、触っている所（無ければ開いている行）の画面の上の位置を保つ
  useKeepInPlace(
    [list, topic],
    () =>
      focused ??
      (openId === null
        ? null
        : (sectionRef.current?.querySelector<HTMLElement>(`[data-row="${openId}"], [data-editor="${openId}"]`) ?? null)),
  );

  useLayoutEffect(() => {
    const section = sectionRef.current;
    if (section === null) return;
    const wanted = focusRef.current;
    if (wanted !== null) {
      focusRef.current = null;
      const target = section.querySelector<HTMLElement>(wanted);
      target?.focus();
      if (target !== null) showWhole(target);
      return;
    }
    if (focused === null || focused.isConnected || document.activeElement !== document.body) return;
    // 消えた。直していた欄なら足す欄へ（打った字もそこへ移る）、行なら同じ位置の行へ
    const at = focused.closest('[data-editor]') === null ? focused.closest('li')?.dataset['index'] : undefined;
    const next = at === undefined ? null : nearestRow(section, Number(at));
    (next ?? addRef.current)?.focus();
  });

  // 帯が、触っている要素に重なるなら、その分だけページを送る
  useLayoutEffect(() => {
    const strip = barRef.current;
    const el = document.activeElement;
    if (notice === null || strip === null || !(el instanceof HTMLElement)) return;
    if (!sectionRef.current?.contains(el) || strip.contains(el)) return;
    const covered = el.getBoundingClientRect();
    const over = covered.bottom - strip.getBoundingClientRect().top;
    // 帯が高い拡大した画面では、避けきれなくても行の上端より先へは送らない
    if (over > 0 && covered.top < strip.getBoundingClientRect().bottom) window.scrollBy(0, Math.min(over + 8, Math.max(0, covered.top)));
  }, [notice]);

  useEffect(() => {
    if (notice === null || notice.undo !== undefined) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  // 届いた一覧に、自分の操作の結果が映ったかを見る
  useEffect(() => {
    const expected = expectedRef.current;
    if (expected === null) return;
    const done = expected.done(list, topic);
    if (done) setNotice(expected.notice);
    if (done || expected.waits === 1) expectedRef.current = null;
    else if (expected.waits !== undefined) expectedRef.current = { ...expected, waits: expected.waits - 1 };
  }, [list, topic]);

  // 移動の待ちは、押した回数だけ写しが届いたら解く（行き先が端に丸められても、残らない）
  useEffect(() => {
    setMoving((m) => (m === null || m.left <= 1 || list.items[m.toIndex]?.id === m.id ? null : { ...m, left: m.left - 1 }));
  }, [list]);

  useEffect(() => {
    // 直している話題が消されたら、打った字を足す欄へ移す
    const gone = Object.values(edits).filter((e) => !list.items.some((i) => i.id === e.id));
    if (gone.length === 0) return;
    for (const e of gone) setEdit(e.id, null);
    setOpenId((current) => (gone.some((e) => e.id === current) ? null : current));
    // 打ち替えていない欄の字は、消された題そのものなので移さない
    const typed = gone.filter((e) => e.draft !== e.from).map((e) => e.draft);
    if (typed.length > 0) setAdd((s) => ({ ...s, text: restoreLines(s.text, typed) }));
    // 「元に戻す」を残すのは、自分の「全部消す」で消えたときだけ。ほかは、消されたことを伝える
    const told: Notice = { text: typed.length > 0 ? LIST_GONE_STATUS : LIST_GONE_ONLY_STATUS };
    setNotice((current) => (gone.every((e) => current?.cleared?.has(e.id)) ? current : told));
  }, [list, edits]);

  useEffect(() => {
    if (addReply === null) return;
    const { count: sent, undone } = sentRef.current;
    const refused = addReply.refused.length > 0;
    const added = sent - addReply.refused.length;
    setAdd((s) => settleAdd(s, addReply.refused, addReply.list));
    if (refused) setNotice(moveBelow);
    // 「元に戻す」の帯は上書きしない（足した後に続けて消すと、2 つの返事が重なる）
    const told: Notice = { text: undone ? LIST_UNDONE_STATUS : `${added}${LIST_ADDED_SUFFIX}` };
    if (added === 0) return;
    // 戻した知らせは後から出る帯。足した件数は、理由が出ていれば同じ所に出す
    if (refused || (!undone && besideRef.current)) setAddedBeside(told.text);
    else setNotice((current) => (current?.undo === undefined ? told : current));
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
    // 「元に戻す」の帯は上書きしない（保存した後に続けて別の行を消すと、2 つの返事が重なる）
    setNotice((shown) => (shown?.undo === undefined ? { text: LIST_SAVED_STATUS } : shown));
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
    setMoving(null);
    setAdd((s) => settleAdd(s, null, lostReply.list));
    setEdits((all) => Object.fromEntries(Object.entries(all).map(([key, e]) => [key, { ...e, sent: null }])));
  }, [lostReply]);

  /** 操作を送る。前の知らせは下ろし、結果が届いたら `expected` を伝える */
  const sending = (expected: Expected | null, run: () => void): void => {
    setNotice(null);
    setMoving(null);
    expectedRef.current = expected;
    run();
  };

  /** 一覧の操作を送る。欄のそばの件数は古くなるので下ろす（欄に残した行の理由は、直す手がかりなので残す） */
  const operating = (expected: Expected | null, run: () => void): void => {
    setAddedBeside(null);
    setAdd((s) => (s.listed === 0 ? s : { ...s, listed: 0 }));
    sending(expected, run);
  };

  const submit = (): void => {
    if (!enabled) return;
    const next = submitAdd(add, list);
    // 返事待ちの間と空の欄は、何も足そうとしていない
    if (next.state === add) return;
    setAdd(next.state);
    // 足そうとしたら、前の知らせは下ろす（送る行が無くても）。「元に戻す」の帯は、戻せなくなるので残す
    setAddedBeside(null);
    const reasons = next.state.rejected.length > 0 || next.state.listed > 0;
    setNotice((shown) => (shown?.undo === undefined ? null : reasons ? moveBelow(shown) : shown));
    const titles = next.send;
    if (titles === null) return;
    sentRef.current = { count: titles.length, undone: false };
    sending(null, () => onAdd(titles));
  };

  /** 帯のボタンは消えるので、戻す位置の行（無ければ足す欄）へフォーカスを移す */
  const focusNear = (index: number): void => {
    (nearestRow(sectionRef.current, index) ?? addRef.current)?.focus();
  };

  // 足した返事を待つ間は戻せない（控える行は 1 組だけ）
  const canUndo = enabled && add.sent === null;
  const undo = ({ titles, votes, kept, atIndex }: Undo): void => {
    if (!canUndo) return;
    focusNear(atIndex);
    setGuard(true);
    sentRef.current = { count: titles.length, undone: true };
    setAdd((s) => ({ ...s, sent: titles }));
    // 足しただけ・消しただけ・並べ替えただけなら、票数はそのまま。前の投票の票数を今の票数に混ぜない
    const revoted = list.items.some((i) => i.votes !== (kept.has(i.id) ? kept.get(i.id) : null));
    operating(null, () => onAdd(titles, atIndex, revoted ? undefined : votes));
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
    if (title !== null) operating(null, () => onEdit(edit.id, title, edit.from));
  };

  const remove = (target: string): void => {
    // 直している行へは移さない（nearestRow と同じ理由）
    const next = focusAfterRemove(list.items.filter((i) => i.id === target || edits[i.id] === undefined), target);
    const atIndex = list.items.findIndex((i) => i.id === target);
    const title = list.items[atIndex]?.title ?? '';
    setOpenId(null);
    // 次の行は閉じているので、続けて押しても操作が開くだけ。開いていた操作を畳んで描いた後に移す
    // （先に移すと、畳んだ分だけ行が上がって、拡大した画面では外へ出る）
    focusRef.current = next === null ? '.topic-list-add textarea' : `[data-row="${next}"]`;
    const removed: Notice = { quoted: `「${title}」`, text: LIST_REMOVED_SUFFIX, undo: { titles: [title], votes: [list.items[atIndex]?.votes ?? null], kept: votesById(list.items.filter((i) => i.id !== target)), atIndex } };
    operating({ done: (l) => !l.items.some((i) => i.id === target), notice: removed }, () => onRemove(target));
  };

  const busy = add.sent !== null || add.text.trim() === '';
  const quiet = count === 0 && add.rejected.length === 0 && add.listed === 0;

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
          onChange={(e) => {
            const text = e.target.value;
            // 欄を空にしたら、理由も下ろす
            setAdd((s) => (text.trim() === '' ? { ...s, text, rejected: [], listed: 0 } : { ...s, text }));
          }}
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
      {/* 件数と、足せなかった理由の場所。空の間は場所を取らない（読み上げの領域は先に置いておく） */}
      <div className={quiet ? 'ui-visually-hidden' : 'topic-list-meta'}>
        <div className="topic-list-notes">
          {/* 件数は後から入る。理由と同じ status に入れると、理由まで読み直される */}
          <div className="topic-list-added" role="status">
            {addedBeside !== null && beside && <p className="ui-note topic-list-text">{addedBeside}</p>}
          </div>
          <div className="topic-list-status" role="status">
            {add.rejected.length > 0 && (
              <>
                <p className="ui-note ui-note--error topic-list-text">{LIST_REJECTED_HEADING}</p>
                {add.rejected.slice(0, MAX_REJECTED_SHOWN).map((line, i) => (
                  // 全文は欄に残っているので、理由を主にして題は 1 行で切る
                  <p key={i} className="ui-note topic-list-rejected">
                    <span>{topicListRejectMessageFor(line.reason)}</span>
                    <span className="topic-list-rejected-title">{line.title}</span>
                  </p>
                ))}
                {add.rejected.length > MAX_REJECTED_SHOWN && (
                  <p className="ui-note topic-list-text">
                    {`${LIST_MORE_PREFIX}${add.rejected.length - MAX_REJECTED_SHOWN}${LIST_MORE_SUFFIX}`}
                  </p>
                )}
              </>
            )}
            {add.listed > 0 && <p className="ui-note topic-list-text">{`${add.listed}${LIST_LISTED_SUFFIX}`}</p>}
          </div>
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
                showVotes={list.items.some((i) => i.votes !== null)}
                index={index}
                position={moving?.id === item.id ? moving.toIndex : index}
                count={count}
                open={openId === item.id}
                edit={edits[item.id] ?? null}
                mark={isOnStage(topic, item) ? 'stage' : item.raised ? 'raised' : null}
                enabled={enabled}
                waiting={waiting}
                onToggle={() => setOpenId((current) => (current === item.id ? null : item.id))}
                onRaise={() =>
                  operating({ done: (_, t) => t?.title === item.title && t.body === '', notice: { text: LIST_RAISED_STATUS }, waits: 1 }, () =>
                    onRaise(item.id),
                  )
                }
                onStartEdit={() => setEdit(item.id, startEdit(item.id, item.title))}
                onDraft={(draft) => setEdits((all) => (all[item.id] === undefined ? all : { ...all, [item.id]: { ...all[item.id]!, draft } }))}
                onSave={() => {
                  const edit = edits[item.id];
                  if (edit !== undefined) save(edit);
                }}
                onCancel={() => cancelEdit(item.id)}
                onMove={(toward) => {
                  const from = moving?.id === item.id ? moving.toIndex : index;
                  const toIndex = toward === 'top' ? 0 : from + (toward === 'up' ? -1 : 1);
                  if (toIndex < 0 || toIndex >= count || toIndex === from) return;
                  const left = (moving?.left ?? 0) + 1; // 別の行を動かした返事も、先に届く
                  operating({ done: (l) => l.items[toIndex]?.id === item.id, notice: { text: LIST_MOVED_STATUS }, waits: left }, () =>
                    onMove(item.id, toIndex),
                  );
                  setMoving({ id: item.id, toIndex, left });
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
                const ids = list.items.map((i) => i.id);
                const cleared: Notice = {
                  text: `${count}${LIST_CLEARED_SUFFIX}`,
                  undo: { titles: list.items.map((i) => i.title), votes: list.items.map((i) => i.votes), kept: new Map(), atIndex: 0 },
                  cleared: new Set(ids),
                };
                // 空かどうかでなく、消した話題が残っていないかを見る（直後にほかの人が足しても映ったと分かる）
                operating({ done: (l) => !l.items.some((i) => cleared.cleared?.has(i.id)), notice: cleared }, () => onClear(ids));
                addRef.current?.focus();
              }}
            />
          </div>
        </>
      )}
      {/* 自分の操作の知らせ。面の末尾に置いて画面の下端に留めるので、どの行を押しても見え、出入りで行が動かない。
          読み上げの領域は先に置いておく（使うまでは場所を取らない） */}
      <div
        ref={barRef}
        className={barUsed ? 'topic-list-bar' : 'topic-list-bar ui-visually-hidden'}
        data-shown={notice === null ? undefined : ''}
        data-guard={guard ? '' : undefined}
        data-inline={beside && notice?.below === true ? '' : undefined}
        // 二度押しの 2 回目で、行へ移したフォーカスが外れないように
        onMouseDown={(e) => {
          if (guard) e.preventDefault();
        }}
      >
        <div className="topic-list-bar-status" role="status">
          {notice !== null && (
            <p className="ui-note topic-list-text topic-list-bar-text">
              {notice.quoted !== undefined && <span className="topic-list-bar-quoted">{notice.quoted}</span>}
              <span>{notice.text}</span>
            </p>
          )}
        </div>
        {notice?.undo !== undefined && (
          <>
            <button
              type="button"
              className="ui-button ui-button--secondary"
              aria-disabled={!canUndo}
              onClick={() => undo(notice.undo!)}
            >
              {LIST_UNDO_BUTTON}
            </button>
            <button
              type="button"
              className="ui-button ui-button--secondary topic-list-bar-close"
              aria-label={CLOSE}
              onClick={() => {
                focusNear(notice.undo!.atIndex);
                setGuard(true);
                setNotice(null);
              }}
            >
              {LIST_DISMISS_MARK}
            </button>
          </>
        )}
      </div>
    </section>
  );
}
