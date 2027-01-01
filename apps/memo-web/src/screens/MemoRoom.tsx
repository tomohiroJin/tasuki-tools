/**
 * メモのルームの画面（#956・設計 §5）。
 *
 * 上から、共通の見出し・面・入力欄。面の中は一覧・受け皿・直している 1 件を動かす帯。受け皿は失敗の知らせ・直す・消すに関わる中身・
 * 残った 1 件・呼びかけを持ち、面の半分までで、超えたら中で送る（`index.css`）。**自分の操作の返事と接続の状態は、
 * 入力欄の一番上の状態の行に出す**（受け皿の中では窓の外に出ることがある）。長い中身だけを受け皿に置く。
 * **知らせで入力欄の位置を動かさず、一覧も消さない。**
 *
 * 文字を大きくして入力欄が画面より高くなると、状態の行が窓の外に出ることがある。**自分の操作の結果が出る時だけ**、
 * 状態の行を窓の中へ送る（`block: 'nearest'`。見えていれば動かない。接続が切れただけでは送らない）。
 *
 * 断られた返事が届いた時に両方の欄が空なら、その 1 件を欄へ戻す（控えに残さない・フォーカスは動かさない）。
 * 直している間は戻さない（欄は直している 1 件のもの）。
 *
 * 持ち出し（コピー・持ち帰り）は面の外、入力欄より下に置く（`TakeOut`）。画面 1 枚分は入力欄までで使い切り、
 * 持ち出しはページを送って届く（入力欄の位置と一覧の高さを変えない・設計 §11）。
 *
 * ここで名前は聞かない（名乗りは玄関に 1 つだけ・`docs/adr/0018`）。
 */
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { ROOM_HEADER_TEXT, RoomHeader } from '@tasuki/invite-ui';
import { RoomCallNotice, useRoomGate } from '@tasuki/web-kit/room';
import { checkMemo, checkMemoText, type MemoItem } from '@tasuki/memo-core';
import { Announcer } from '../components/Announcer';
import { Composer } from '../components/Composer';
import { MemoList } from '../components/MemoList';
import { MoveBar } from '../components/MoveBar';
import { StatusLine, type Problem, type StatusNotice } from '../components/StatusLine';
import { TakeOut } from '../components/TakeOut';
import { UnsentList } from '../components/UnsentList';
import {
  CHANGED_BY_OTHER,
  CHILD_TARGET,
  childButtonName,
  childTarget,
  CLOSE_BUTTON,
  currentContent,
  EDITING_NOW,
  GONE,
  goneContent,
  NEST,
  OTHERS_EDITING,
  othersEditing,
  PAGE_HEADING,
  removedDetail,
  REMOVE_BUTTON,
  REMOVED_ONE,
  ROOM_SECTION,
  RESTORE_BLOCKED,
  RESTORE_BLOCKED_EDITING,
  SEE_BUTTON,
  UNDO_BUTTON,
  UNDONE,
  unsentCount,
  UNSORT_SHORT,
} from '../copy';
import { editReason, summaryOf, type Draft } from '../edit';
import { useChildTarget, useMemoArrange, useResultFirst, useSortedWhileUnmoved } from '../hooks/use-memo-arrange';
import { draftKey, useEditedItem, useMemoEdit } from '../hooks/use-memo-edit';
import { useMemoSync, type ChangeResult } from '../hooks/use-memo-sync';
import { usePageFlow } from '../hooks/use-page-flow';
import { useSiteFooterHeight } from '../hooks/use-site-footer-height';
import { swallows, type Press } from '../press-guard';
import { orderOf, placed, sectionsOf } from '../sections';
import { hubPathFor, redirectTo } from '../router';
import { shown, type Unsent } from '../unsent';

const EMPTY_DRAFT: Draft = { keyword: '', body: '' };
/** 一覧が届く前。毎回新しい配列にしない（一覧が描き直しを見分ける） */
const NO_ITEMS: readonly MemoItem[] = [];

/** 時刻を持たない押下 */
type PressAt = Press extends infer P ? (P extends Press ? Omit<P, 'at'> : never) : never;

export function MemoRoom({ roomCode }: { roomCode: string }) {
  /** 足す欄の書きかけ。直している間も持ち続け、終えたら戻す */
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  /** いまの欄の字（返事が届いた時の判定に使う。同じ瞬間に 2 通届いても、2 通目は欄が埋まったと分かる） */
  const draftRef = useRef(draft);
  const [problem, setProblem] = useState<Problem | null>(null);
  const problemCount = useRef(0);
  /** 切れている間に操作を押した回数（状態の行が接続の文を読み直す合図） */
  const [presses, setPresses] = useState(0);
  /** 自分の操作の結果が出た回数（状態の行を窓の中へ送る合図） */
  const [results, setResults] = useState(0);
  const statusRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const keywordRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const trayRef = useRef<HTMLDivElement>(null);

  // 描いた後の高さで送る
  useLayoutEffect(() => {
    if (results > 0) statusRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [results]);

  useSiteFooterHeight();
  const pageRef = usePageFlow();

  const reveal = (): void => setResults((n) => n + 1);

  const put = (next: Draft): void => {
    draftRef.current = next;
    setDraft(next);
  };

  const explain = (text: string, alert: boolean): void => {
    problemCount.current += 1;
    setProblem({ n: problemCount.current, text, alert });
  };

  const toKeyword = useCallback((): void => keywordRef.current?.focus(), []);

  /** ほかの人の操作でフォーカスの行き場が無くなった時。送らない */
  const rescueToKeyword = useCallback((): void => keywordRef.current?.focus({ preventScroll: true }), []);

  const arrange = useMemoArrange();

  const edit = useMemoEdit({
    addDraft: () => draftRef.current,
    explain,
    calm: () => setProblem(null),
    reveal,
    focusKeyword: (preventScroll = false) => keywordRef.current?.focus({ preventScroll }),
    focusRow: (id, preventScroll) => {
      const target = stageRef.current?.querySelector<HTMLElement>(`[data-id="${id}"] .memo-edit`);
      if (target) target.focus({ preventScroll });
      else toKeyword();
    },
    items: () => sync.items,
    arranged: arrange.arranged,
  });
  const changeRef = useRef<(result: ChangeResult) => void>(() => {});
  changeRef.current = edit.settle;

  const sync = useMemoSync(
    roomCode,
    (item, code) => {
      reveal();
      const { keyword, body } = draftRef.current;
      if (edit.editing !== null || keyword !== '' || body !== '') return false;
      put({ keyword: item.keyword, body: item.body });
      arrange.restoreChild(item.parent);
      explain(editReason(code), false);
      return true;
    },
    (result) => changeRef.current(result),
    arrange.notice,
    arrange.addSettled,
    arrange.notice,
    (topics, stage) => arrange.stageChanged(topics.find((topic) => topic.id === stage)?.title ?? ROOM_SECTION),
  );
  const { current, gone, changed, busy } = useEditedItem(edit, sync);
  arrange.bind({ sync, edit, explain: (text) => explain(text, false), calm: () => setProblem(null), reveal });
  const child = useChildTarget(arrange, sync, edit, (text) => explain(text, false));
  useResultFirst(arrange, edit, sync.unsent);
  useSortedWhileUnmoved(arrange, sync.items);

  const gate = useRoomGate({
    sync,
    hasView: sync.items !== null,
    roomCode,
    returnTo: 'memo',
    backLabel: ROOM_HEADER_TEXT.back,
    bannerPlacement: 'after-header',
    hubPathFor,
    redirectTo,
  });

  if (gate !== null) return gate;

  const items = placed(sync.items ?? [], sync.topics);
  const order = orderOf(sectionsOf(items, sync.topics, sync.stage));
  /** 次に足す先の名前。お題の一覧が無いルームと、直している間は出さない */
  const destination =
    sync.topics.length === 0 || (edit.editing !== null && !gone)
      ? null
      : (sync.topics.find((topic) => topic.id === child.destination)?.title ?? ROOM_SECTION);
  const { editing, waiting, removed } = edit;
  const shownDraft = editing?.draft ?? draft;
  const writing = draft.keyword !== '' || draft.body !== '';

  /** 画面が替わった直後の、同じ場所への押下か */
  const swallowed = (press: PressAt): boolean => swallows(edit.switched.current, { ...press, at: Date.now() }, draftKey(shownDraft));

  const change = (next: Draft): void => {
    if (editing === null) put(next);
    else edit.change(next);
    setProblem(null);
    edit.forgetUndone();
    arrange.forget();
    edit.forgetUndoFailure();
  };

  /** 切れている間は送らない（字は欄に残る）。前の理由を下ろして、状態の行に接続の状態を出す */
  const online = (): boolean => {
    if (sync.joined) return true;
    setProblem(null);
    setPresses((n) => n + 1);
    reveal();
    return false;
  };

  const refuse = (code: Parameters<typeof editReason>[0]): void => {
    explain(editReason(code), true);
    reveal();
  };

  const add = (text: Draft, parent?: string | number): boolean => {
    const checked = checkMemo(items.length, text.keyword, text.body);
    if (checked.isErr()) {
      refuse(checked.error.code);
      return false;
    }
    // 押した時に見えていた先へ送る
    sync.add(checked.value.keyword, checked.value.body, child.destination, parent);
    setProblem(null);
    edit.forgetUndone();
    arrange.forget();
    return true;
  };

  const submit = (source: 'button' | 'enter', from: Element | null): void => {
    if (swallowed({ source: source === 'button' ? 'submit' : 'enter' }) || !online()) return;
    if (editing === null) {
      if (!add(draft, child.parent)) return;
      // 子にするのは 1 件ずつ。続けて足す時は押し直す（同じ親に付く）
      arrange.dropChild();
      put(EMPTY_DRAFT);
      edit.switchTo('added', EMPTY_DRAFT);
      toKeyword();
    } else if (gone) {
      if (add(editing.draft)) edit.close({ to: 'keyword' });
    } else if (!busy) {
      const checked = checkMemoText(editing.draft.keyword, editing.draft.body);
      if (checked.isErr()) {
        refuse(checked.error.code);
        return;
      }
      setProblem(null);
      const seq = sync.change({ command: 'memo.edit', id: editing.id, ...checked.value });
      edit.wait({ kind: 'save', seq, id: editing.id, from, base: editing.base, sent: editing.draft, text: checked.value, since: null });
    }
  };

  const remove = (from: Element): void => {
    if (swallowed({ source: 'remove' }) || !online() || current === undefined || busy) return;
    setProblem(null);
    const seq = sync.change({ command: 'memo.remove', id: current.id });
    edit.dropQueued(current.id);
    edit.wait({ kind: 'remove', seq, id: current.id, from, since: null, content: { keyword: current.keyword, body: current.body } });
  };

  const undo = (from: Element): void => {
    if (removed === null || !online() || waiting.some((op) => op.kind === 'restore' && op.id === removed.id && op.since === null)) return;
    setProblem(null);
    edit.forgetUndoFailure();
    const seq = sync.change({ command: 'memo.restore', id: removed.id });
    edit.wait({ kind: 'restore', seq, id: removed.id, from, since: null });
  };

  const toggleChild = (): void => {
    if (child.target === undefined || swallowed({ source: 'child' })) return;
    arrange.toggleChild(child.target.ref);
  };

  const startEdit = (item: MemoItem, keyboard: boolean): void => {
    if (!swallowed({ source: 'row', row: item.id, keyboard })) edit.start(item);
  };

  const restore = (item: Unsent): void => {
    put({ keyword: item.keyword, body: item.body });
    arrange.restoreChild(item.parent);
    setProblem(null);
    sync.discard(item.seq);
    toKeyword();
  };

  const failed = sync.unsent.filter((item) => item.failure !== null);

  /** 足せていない最初の 1 件を見える所へ送り、フォーカスを移す */
  const see = (): void => {
    const target = trayRef.current?.querySelector<HTMLElement>(`[data-seq="${failed[0]?.seq}"]`);
    // 受け皿の中だけを上端へ送る。ページは、窓の外にある時だけ最小に送る（持ち出しの分だけページが長いので、上端へ送ると欄が動く）
    const tray = trayRef.current;
    if (tray && target) tray.scrollTop += target.getBoundingClientRect().top - tray.getBoundingClientRect().top;
    target?.scrollIntoView?.({ block: 'nearest' });
    target?.focus({ preventScroll: true });
  };

  /** ぶら下げて足す先（切り替えが効いている間） */
  const childNotice: StatusNotice | null =
    child.parent !== undefined && child.target !== undefined
      ? { text: childTarget(child.target.name), clip: { ...CHILD_TARGET, name: child.target.name } }
      : null;

  const undoSort = (topicId: string | null) => ({ label: UNSORT_SHORT, run: () => online() && arrange.sort('unsort', topicId) });

  const sortedNotice: StatusNotice | null =
    arrange.sorted !== null
      ? {
          text: arrange.sorted.text,
          ...(arrange.sorted.clip !== undefined && { clip: arrange.sorted.clip }),
          ...(arrange.sorted.undo !== undefined && sync.unsortable.includes(arrange.sorted.undo) && { action: undoSort(arrange.sorted.undo) }),
        }
      : null;

  /** 直している 1 件を、ほかにも直している人がいる */
  const others = editing === null ? [] : sync.editors.filter((editor) => editor.id === editing.id);
  const othersNotice: StatusNotice | null =
    others.length === 0
      ? null
      : others.length === 1
        ? { text: `${others[0]!.name}${OTHERS_EDITING.tail}`, clip: { ...OTHERS_EDITING, name: others[0]!.name } }
        : { text: othersEditing(others.length) };

  /**
   * 理由と接続の状態の下に出す一言（上が先）。断られた「元に戻す」は、押し直せるように理由と操作を並べて先に出す。
   * ほかの人も直している知らせは、自分の操作の結果と戻す・見るより下（隠すと、期限のある「元に戻す」を失う）
   */
  const notice: StatusNotice | null = removed !== null && edit.undoFailure !== null
    ? { text: edit.undoFailure, action: { label: UNDO_BUTTON, run: undo } }
    : gone
    ? { text: GONE }
    : changed
      ? { text: CHANGED_BY_OTHER }
      : arrange.childFront && childNotice !== null
        ? childNotice
        : edit.undone
          ? { text: UNDONE }
          : removed !== null
            ? { text: REMOVED_ONE, action: { label: UNDO_BUTTON, run: undo } }
            : (sortedNotice ??
              (failed.length > 0
                ? { text: unsentCount(failed.length), action: { label: SEE_BUTTON, run: see } }
                : (othersNotice ?? childNotice ?? (editing !== null ? { text: EDITING_NOW } : null))));

  const details = [
    gone && editing !== null ? goneContent(summaryOf(editing.base)) : null,
    changed && current !== undefined ? currentContent(summaryOf(current)) : null,
    removed !== null ? removedDetail(summaryOf(removed.content)) : null,
  ].filter((text) => text !== null);

  return (
    <>
    <main className="ui-page memo-page" ref={pageRef}>
      <RoomHeader title={PAGE_HEADING} backHref={hubPathFor(roomCode)} roomCode={roomCode} inviteUrl={sync.inviteUrl} />
      <div className="memo-stage" ref={stageRef}>
        <MemoList
          items={sync.items ?? NO_ITEMS}
          topics={sync.topics}
          stage={sync.stage}
          editingId={editing?.id ?? null}
          editors={sync.editors}
          onEdit={startEdit}
          onNoNext={rescueToKeyword}
          unsortable={sync.unsortable}
          sortDisabled={!sync.joined}
          onSort={(action, topicId) => {
            if (online()) arrange.sort(action, topicId);
          }}
          reveal={arrange.shownRow}
          ownSort={arrange.ownSort}
        />
        {/* 中身が無ければ出さない（`:empty`）。順は、失敗の知らせ → 直す・消すの中身 → 残った 1 件 → 呼びかけ */}
        <div className="memo-tray" ref={trayRef}>
          {sync.error && (
            <p className="ui-note ui-note--error memo-note memo-failure" role="alert">
              {sync.error}
              <button
                type="button"
                className="ui-button ui-button--quiet ui-button--sm"
                onClick={() => {
                  sync.clearError();
                  toKeyword();
                }}
              >
                {CLOSE_BUTTON}
              </button>
            </p>
          )}
          {arrange.stageToast !== null && <p className="ui-note memo-note memo-toast">{arrange.stageToast}</p>}
          {arrange.toast !== null && <p className="ui-note memo-note memo-toast">{arrange.toast}</p>}
          {details.map((text) => (
            <p key={text} className="ui-note memo-note memo-detail">
              {text}
            </p>
          ))}
          <UnsentList
            items={shown(sync.unsent)}
            blocked={editing !== null ? RESTORE_BLOCKED_EDITING : writing ? RESTORE_BLOCKED : null}
            onRestore={restore}
            onDiscard={sync.discard}
            onNoNext={toKeyword}
          />
          {sync.call !== null && (
            <RoomCallNotice
              call={sync.call}
              roomCode={roomCode}
              onDismiss={() => {
                sync.dismissCall();
                toKeyword();
              }}
            />
          )}
        </div>
        <MoveBar
          items={items}
          order={order}
          id={editing?.id ?? null}
          disabled={!sync.joined}
          onMove={(action) => {
            if (editing !== null && online()) arrange.move(editing.id, action);
          }}
          onCancel={edit.cancel}
          onLostFocus={rescueToKeyword}
        />
      </div>
      <Composer
        status={
          <StatusLine
            ref={statusRef}
            problem={problem}
            connection={sync.connectionLine}
            presses={presses}
            notice={notice}
            remove={
              editing !== null && !gone
                ? { label: REMOVE_BUTTON, disabled: !sync.joined || busy, run: remove }
                : null
            }
            child={
              child.target !== undefined
                ? { label: NEST, name: childButtonName(child.target.name), to: child.target.name, pressed: arrange.childOf !== null, run: toggleChild }
                : null
            }
            onLostFocus={rescueToKeyword}
          />
        }
        mode={editing === null ? 'add' : gone ? 'gone' : 'edit'}
        draft={shownDraft}
        destination={destination}
        onChange={change}
        onSubmit={submit}
        onCancel={edit.cancel}
        canSend={sync.joined}
        busy={busy}
        formRef={formRef}
        keywordRef={keywordRef}
        bodyRef={bodyRef}
      />
      <Announcer items={sync.items} ownIds={sync.ownIds} notices={arrange.notices} />
      {/* 自分が動かした結果は、目で見れば分かるので読み上げだけにする */}
      <p className="ui-visually-hidden memo-said" aria-live="polite">
        <span key={arrange.said.n}>{arrange.said.text}</span>
      </p>
    </main>
    <TakeOut items={sync.items ?? NO_ITEMS} topics={sync.topics} takeaway={sync.takeaway} />
    </>
  );
}
