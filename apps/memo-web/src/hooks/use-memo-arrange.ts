/**
 * 動かす・並べ直す・ぶら下げて足すと、ほかの人の操作の知らせの画面の状態（#956・PR 3・設計 §9）。
 *
 * - **移り先は、送る時の最新の一覧から数える。** 返事を待つ間の押下は積み、返事のたびに 1 つ送る
 *   （古い並びから数えると、違う場所へ行く）。断られたら続きは捨てる
 * - 返事を待つ控えは `use-memo-edit.ts` が持つ
 * - ぶら下げる先は、**次に足す時点で、直前に自分が足した 1 件**（返事待ちならその番号。返事が届いたら id に替える）。
 *   消えたら外す（自分が消した時は黙って外し、ほかの 1 件を直している時は直し終えてから伝える）
 * - **場の話題が替わったら、ぶら下げる切り替えを切って知らせる**（前の話題の下へ黙って入れ続けない・PR 4）
 * - 区切りをまたいで動かしたら、状態の行に移り先を出す
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MemoAckOutcome, MemoItem, MemoNotice, MemoReleased } from '@tasuki/memo-core';
import {
  ALREADY_SORTED,
  BUSY,
  CHILD_PARENT_GONE,
  destinationChanged,
  MOVE_FAILED,
  MOVED_DOWN,
  MOVED_UP,
  NESTED,
  MOVED_TO,
  movedTo,
  releasedTo,
  ROOM_SECTION,
  SORT_FAILED,
  SORTED,
  SORTED_IN,
  sortedBy,
  STAGE_CHANGED,
  UNSORTED,
  UNSORTED_IN,
  UNNESTED,
} from '../copy';
import type { Arranging, QueuedMove } from '../edit';
import { moveOf, targetParentOf, type MoveAction, type SortAction } from '../move';
import { orderOf, placed, sectionsOf } from '../sections';
import { isRearranged, type Happened } from '../view';
import type { useMemoEdit } from './use-memo-edit';
import type { MemoSync } from './use-memo-sync';

/** ほかの人が並べ直した知らせを、受け皿に出す時間 */
export const TOAST_MS = 5_000;

/** 自分が動かした結果を読むまでの間。続けて押した分は、最後の 1 つだけを読む */
const SAID_DELAY_MS = 300;
const SAID: Record<MoveAction, string> = { up: MOVED_UP, down: MOVED_DOWN, nest: NESTED, unnest: UNNESTED };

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
  /**
   * 自分の並べ直しと、区切りをまたぐ移動の結果（状態の行）。`undo` は戻せる区切り（戻す操作を出さなければ undefined）。
   * `since` は、並べ直しの結果が出た時の一覧と、並べ直した区切り（その区切りの並びが替わったら下ろす）
   */
  const [sorted, setSorted] = useState<{
    text: string;
    undo?: string | null;
    clip?: { readonly open: string; readonly name: string; readonly close: string; readonly particle?: string; readonly tail: string };
    since?: { readonly items: readonly MemoItem[]; readonly topicId: string | null };
  } | null>(null);
  /**
   * 受け皿の知らせ。`stage` は足す先が替わった知らせで、ほかの知らせでは上書きしない。話題が消えて移った件数と重なれば 1 つにまとめる。
   * **2 つを 1 つの state で持ち、まとめるかは更新関数の中で決める**（描き直す前に次のフレームが届くと、描いた時の値は古い）
   */
  const [toasts, setToasts] = useState<{
    stage?: { n: number; title: string; released?: number | undefined } | undefined;
    other?: { n: number; text: string; released?: number | undefined } | undefined;
  }>({});
  const { stage: stageToast, other: toast } = toasts;
  /** 自分が動かした結果（読み上げだけ） */
  const [said, setSaid] = useState({ n: 0, text: '' });
  const saying = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [notices, setNotices] = useState<readonly (Happened & { n: number })[]>([]);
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
    if (toast === undefined) return;
    // 描く前に次の知らせが届いていたら消さない
    const timer = setTimeout(
      () => setToasts((current) => (current.other === toast ? { ...current, other: undefined } : current)),
      TOAST_MS,
    );
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (stageToast === undefined) return;
    // 描く前に次の知らせが届いていたら消さない
    const timer = setTimeout(
      () => setToasts((current) => (current.stage === stageToast ? { ...current, stage: undefined } : current)),
      TOAST_MS,
    );
    return () => clearTimeout(timer);
  }, [stageToast]);

  const unsay = (): void => {
    if (saying.current !== null) clearTimeout(saying.current);
    saying.current = null;
  };
  useEffect(() => unsay, []);

  const say = (text: string): void => {
    unsay();
    saying.current = setTimeout(() => setSaid({ n: next(), text }), SAID_DELAY_MS);
  };

  /** 移り先を最新の一覧から数えて送る。押せない時は理由を出して false */
  const send = ({ id, action }: QueuedMove, from: Element | null, queue: readonly QueuedMove[]): boolean => {
    const { sync, edit, explain, reveal } = screen.current!;
    const { topics, stage } = sync.latestTopics();
    const items = placed(sync.latest(), topics);
    const order = orderOf(sectionsOf(items, topics, stage));
    const move = moveOf(items, id, action, order);
    if (move === null) return false;
    if ('blocked' in move) {
      explain(move.blocked);
      reveal();
      return false;
    }
    const seq = sync.change({ command: 'memo.move', id, ...move.move });
    const { topicId } = move.move;
    const across = items.find((item) => item.id === id)!.topicId !== topicId;
    const to = across ? (topics.find((topic) => topic.id === topicId)?.title ?? ROOM_SECTION) : undefined;
    edit.wait({ kind: 'move', seq, id, from, queue, to, action });
    return true;
  };

  const move = (id: string, action: MoveAction): void => {
    screen.current!.calm();
    // 前の移り先は下ろす（並べ直した結果の「戻す」は残す）
    setSorted((current) => (current?.since === undefined ? null : current));
    if (!screen.current!.edit.enqueue({ id, action })) send({ id, action }, null, []);
  };

  const sort = (action: SortAction, topicId: string | null): void => {
    const { sync, edit, calm } = screen.current!;
    if (edit.arranging()) return;
    calm();
    const seq = sync.change(
      action === 'unsort' ? { command: 'memo.unsort', topicId } : { command: 'memo.sort', by: action, topicId },
    );
    edit.wait({ kind: action === 'unsort' ? 'unsort' : 'sort', seq, id: '', from: null, topicId });
  };

  /** 並べ直し・戻した結果の文。区切りのあるルームでは区切りの名前を入れる（1 行に収まらない名前は縮める） */
  const sortedIn = (sorting: boolean, topicId: string | null) => {
    const { sync } = screen.current!;
    const { topics, stage } = sync.latestTopics();
    const sections = sectionsOf(placed(sync.latest(), topics), topics, stage);
    if (!sections.some((section) => section.key !== null)) return { text: sorting ? SORTED : UNSORTED };
    const clip = { ...(sorting ? SORTED_IN : UNSORTED_IN), name: topics.find((topic) => topic.id === topicId)?.title ?? ROOM_SECTION };
    return { text: `${clip.open}${clip.name}${clip.close}${clip.tail}`, clip };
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
      // 区切りをまたいだ時は状態の行が読み上げる。何も変わらなければ言わない
      if (op.to !== undefined) unsay();
      else if (outcome === 'moved') say(SAID[op.action]);
      if (op.to !== undefined) {
        setSorted({ text: movedTo(op.to), clip: { ...MOVED_TO, name: op.to } });
        edit.forgetUndone();
        edit.forgetUndoFailure();
      }
      // 押せなくなった分は飛ばして、次を送る
      for (const [i, queued] of op.queue.entries()) {
        if (send(queued, op.from, op.queue.slice(i + 1))) return;
      }
      return;
    }
    // サーバーは一覧を配ってすぐ返事を返すので、いまの一覧が自分の分の結果である
    const items = screen.current!.sync.latest();
    if (outcome !== 'unchanged') setOwnSort({ items, n: next() });
    const since = { items, topicId: op.topicId };
    setSorted(outcome === 'unchanged' ? { text: ALREADY_SORTED, since } : { ...sortedIn(op.kind === 'sort', op.topicId), undo: op.topicId, since });
    setChildFront(false);
    edit.forgetUndone();
    // 新しい結果が出る。前の「元に戻す」の理由は下ろす
    edit.forgetUndoFailure();
    calm();
    reveal();
  };

  const record = (n: number, happened: Happened): void => setNotices((list) => [...list.slice(-19), { n, ...happened }]);

  /** 知らせに付ける区切りの名前。区切りの無いルームと、一覧に無い話題には付けない */
  const sectionName = (topicId: string | null | undefined): string | undefined => {
    if (topicId === undefined) return undefined;
    const { sync } = screen.current!;
    const { topics, stage } = sync.latestTopics();
    if (!sectionsOf(placed(sync.latest(), topics), topics, stage).some((section) => section.key !== null)) return undefined;
    return topicId === null ? ROOM_SECTION : topics.find((topic) => topic.id === topicId)?.title;
  };

  const notice = (message: MemoNotice | MemoReleased): void => {
    const n = next();
    const happened: Happened =
      message.type === 'memo.released'
        ? { action: 'released', count: message.count }
        : { name: message.name, action: message.action, section: sectionName(message.topicId) };
    record(n, happened);
    if (happened.action === 'move') return;
    // 自分の結果と「戻す」は、ここでは下ろさない。並べ直した区切りの並びが替わったかは、一覧を見て決める
    // （`useSortedWhileUnmoved`。知らせは区切りを持たず、ほかの区切りの並べ直しでも届く）
    if (happened.action === 'released') {
      const { count } = happened;
      setToasts((current) =>
        current.stage === undefined
          ? { ...current, other: { n, text: releasedTo(count), released: count } }
          : { ...current, stage: { ...current.stage, n, released: count } },
      );
      return;
    }
    const text = sortedBy(happened.name, happened.action, happened.section);
    setToasts((current) => ({ ...current, other: { n, text } }));
  };

  /** 場の話題が自分の操作でなく替わった。`title` は替わった後の足す先 */
  const stageChanged = (title: string): void => {
    const n = next();
    record(n, { action: 'stage', title });
    setToasts(({ stage, other }) => ({
      stage: { n, title, released: other?.released ?? stage?.released },
      // 移った件数の知らせは、こちらにまとめる
      other: other?.released === undefined ? other : undefined,
    }));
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
    stageToast:
      stageToast === undefined
        ? null
        : [
            destinationChanged(stageToast.title),
            stageToast.released === undefined ? null : releasedTo(stageToast.released),
          ]
            .filter((text) => text !== null)
            .join('。'),
    stageChanged,
    said,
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
    /**
     * 断られて字を欄へ戻す時は、選びも戻す字の送り方に合わせる。親なしで送った字なら、後から入れた選びは外す。
     * 親がもう無ければ選ばない（返事を待っていた番号の親は、子が戻る時には id に替わったか、足せていない）
     */
    restoreChild: (parent: string | number | undefined) => {
      const there = screen.current!.sync.latest().find((item) => item.id === parent);
      setChildOf(there?.id ?? null);
    },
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
 * 並べ直しの結果と「戻す」は、並べ直した区切りの並びが結果の出た時から替わったら下ろす（戻すと、替わった分まで失われる）。
 * ほかの区切りの中だけが替わったなら残す。
 * **誰の操作か・知らせが届いたかによらず、一覧だけを見る。** 描く前に下ろすので、古い「戻す」は押せない。
 */
export function useSortedWhileUnmoved(
  { sorted, forget }: Pick<ReturnType<typeof useMemoArrange>, 'sorted' | 'forget'>,
  items: MemoSync['items'],
) {
  const last = useRef({ sorted, items: sorted?.since?.items ?? null });
  useLayoutEffect(() => {
    const since = sorted?.since;
    if (since === undefined || items === null) return;
    const before = last.current.sorted === sorted ? last.current.items : since.items;
    if (isRearranged(before ?? since.items, items, since.topicId)) forget();
    else last.current = { sorted, items };
  });
}

/**
 * ぶら下げる先と次に足す区切り、足した 1 件を見える所へ送る判断。切り替えを出すのは、直していなくて先がある時だけ。
 */
export function useChildTarget(
  arrange: ReturnType<typeof useMemoArrange>,
  sync: Pick<MemoSync, 'items' | 'ownIds' | 'unsent' | 'topics' | 'stage'>,
  edit: Pick<ReturnType<typeof useMemoEdit>, 'editing' | 'removed' | 'waiting'>,
  explain: (text: string) => void,
) {
  const items: readonly MemoItem[] = placed(sync.items ?? [], sync.topics);
  const sectioned = sectionsOf(items, sync.topics, sync.stage).some((section) => section.key !== null);
  const lastId = [...sync.ownIds].at(-1);
  const pending = sync.unsent.filter((u) => u.failure === null).at(-1);
  const { childOf, dropChild, show } = arrange;

  /** 先の指し方（切っている間は、入れたらなる先） */
  const wanted = childOf ?? (pending === undefined ? lastId : (pending.parent ?? pending.seq));
  const targetOf = (): { ref: string | number; name: string; topicId: string | null } | undefined => {
    if (typeof wanted === 'number') {
      const own = sync.unsent.find((u) => u.seq === wanted);
      return own && { ref: wanted, name: own.keyword || own.body, topicId: own.topicId };
    }
    const found = targetParentOf(items, wanted);
    return found && { ref: found.id, name: found.keyword || found.body, topicId: found.topicId };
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

  /** 直している間に場の話題が替わって切った。直し終えた時に伝える */
  const switchedStage = useRef(false);
  const seenStage = useRef(sync.stage);
  useLayoutEffect(() => {
    if (sync.stage === seenStage.current) return;
    seenStage.current = sync.stage;
    if (childOf === null) return;
    dropChild();
    if (idle) explain(STAGE_CHANGED);
    else switchedStage.current = true;
    // 場の話題が替わった時にだけ判断する
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sync.stage]);

  useLayoutEffect(() => {
    if (!idle) return;
    if (lost.current) explain(CHILD_PARENT_GONE);
    else if (switchedStage.current) explain(STAGE_CHANGED);
    lost.current = false;
    switchedStage.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idle]);

  const shownId = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    if (lastId === undefined || lastId === shownId.current) return;
    const added = items.find((item) => item.id === lastId);
    if (added === undefined) return;
    shownId.current = lastId;
    // 区切りが無ければ、末尾に足した 1 件は一覧が末尾へ送る。区切りがあれば、どこに入っても見える所へ送る（閉じていれば開く）
    if (added.parentId !== null || sectioned) show(lastId);
  });

  return {
    /** 切り替えを出せる先 */
    target: idle ? target : undefined,
    /** 足す 1 件の親（切り替えが切れていれば undefined） */
    parent: idle && childOf !== null ? target?.ref : undefined,
    /** 次に足す区切り。ぶら下げる時は親の区切り、そうでなければ場の話題 */
    destination: idle && childOf !== null && target !== undefined ? target.topicId : sync.stage,
  };
}
