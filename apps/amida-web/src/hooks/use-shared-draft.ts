/**
 * 共有の用意（下書き）の編集（#784・設計 §5.2）。サーバーから届いた用意（`received`）に、自分の変更を重ねて送る。
 *
 * - 送る用意は、**送る直前の「最後に送った用意（返事待ち）か最後に受けた用意」へ、自分の変更を重ねて**作る。手元に用意の写しを別に育てない
 * - **打っている欄の字は、サーバーから届いた値で上書きしない**（`typing`）。250ms 手が止まるたび・欄を離れたときに送る
 * - 離れた直後に古い値が見えないよう、最後に送った用意（`sent`）を、次のフレームが届くまで見せ続ける
 * - 打っている行をほかの人が消したら、字は捨てず下の空の欄へ移す（`relocateRemoved`）。知らせは `moved`
 * - **用意の書き換えは「送信中」にしない**（返事を待たない）。「始める」だけが返事を待つ（`use-amida-sync.ts`）
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { DraftRow, DraftView } from '@tasuki/amida-core';
import {
  finalize,
  modelOf,
  relocateRemoved,
  rowsFromTemplate,
  sameModel,
  toggleExcluded,
  withTyping,
  isBlankRow,
  type DraftModel,
  type Typing,
} from '../setup/draft-editing';
import type { DestinationRow } from '../setup/destinations';

/** 名前を打つ手が止まってから送るまでの間（ms） */
export const TYPING_SEND_MS = 250;
/** 送った用意への返事（フレーム）が来ないまま見せ続ける上限（ms）。捨てられた書き換えで古い写しが居座らないための保険 */
const SENT_BACKSTOP_MS = 3000;

/** 行の識別子（`^[A-Za-z0-9_-]{1,16}$`）。秘密でもくじの乱数でもない */
export function makeRowId(): string {
  return crypto.randomUUID().replaceAll('-', '').slice(0, 12);
}

export interface DraftField {
  readonly row: DraftRow;
  /** 最後の空の欄（常に 1 つ） */
  readonly empty: boolean;
}

export interface SharedDraft {
  /** 画面に出す行（最後に空の欄を含む） */
  readonly fields: readonly DraftField[];
  /** 送る形に整えた、いま見えている用意（見積もり・テンプレートの保存に使う） */
  readonly model: DraftModel;
  /** 送っていない書き換え・返事待ちの書き換えがある（「始める」を押させない） */
  readonly dirty: boolean;
  /** 打っていた行をほかの人が消し、字を下の空の欄へ移した */
  readonly moved: boolean;
  /** いま移った字の欄（フォーカスを移す先）。移したら `clearFocusRequest` */
  readonly focusRequest: string | null;
  clearFocusRequest(): void;
  dismissMoved(): void;
  type(id: string, value: string): void;
  focus(id: string): void;
  blur(id: string): void;
  setCount(id: string, count: number): void;
  remove(id: string): void;
  toggleMember(id: string): void;
  setHidden(hidden: boolean): void;
  /** 行を全部消す。消す前の行を返す（元に戻す用） */
  clearAll(): readonly DraftRow[];
  restore(rows: readonly DraftRow[]): void;
  applyTemplate(rows: readonly DestinationRow[]): void;
}

export function useSharedDraft(received: DraftView, send: (input: DraftModel) => void): SharedDraft {
  const receivedModel = useMemo(() => modelOf(received), [received]);
  const [sent, setSent] = useState<DraftModel | null>(null);
  const [typing, setTyping] = useState<Typing>(() => new Map());
  const [emptyId, setEmptyId] = useState(makeRowId);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [moved, setMoved] = useState(false);
  const [focusRequest, setFocusRequest] = useState<string | null>(null);

  const base = sent ?? receivedModel;
  const live = useRef({ base, typing, focusedId, emptyId, send });
  useLayoutEffect(() => {
    live.current = { base, typing, focusedId, emptyId, send };
  });
  const pending = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const backstop = useRef<ReturnType<typeof setTimeout> | null>(null);
  const knownIds = useRef<ReadonlySet<string>>(new Set(received.rows.map((row) => row.id)));

  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
      if (backstop.current !== null) clearTimeout(backstop.current);
    },
    [],
  );

  /** 整えて送る。いま見えている用意と同じなら送らない（返事が来ない空振りを作らない） */
  const commit = useCallback((model: DraftModel, keep: ReadonlySet<string>): void => {
    const next = finalize(model, keep);
    if (sameModel(next, finalize(live.current.base, keep))) return;
    live.current.send(next);
    pending.current += 1;
    setSent(next);
    if (backstop.current !== null) clearTimeout(backstop.current);
    backstop.current = setTimeout(() => {
      pending.current = 0;
      setSent(null);
    }, SENT_BACKSTOP_MS);
  }, []);

  /** 打っている欄が、すでにサーバーにある行なら、空になっても残す（打ち直すとき回数を失わない） */
  const keepOf = useCallback((): ReadonlySet<string> => {
    const { base: current, focusedId: focused } = live.current;
    return focused !== null && current.rows.some((row) => row.id === focused) ? new Set([focused]) : new Set();
  }, []);

  const flush = useCallback((): void => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    const { base: current, typing: typed } = live.current;
    commit(withTyping(current, typed), keepOf());
  }, [commit, keepOf]);

  // 新しいフレームが届いたとき: 返事待ちを 1 つ減らし、打っていた行が消えていたら字を下の空の欄へ移す
  useEffect(() => {
    if (pending.current > 0) pending.current -= 1;
    if (pending.current === 0) setSent(null);
    const { typing: typed, emptyId: empty } = live.current;
    const result = relocateRemoved(typed, knownIds.current, received.rows, empty);
    knownIds.current = new Set(received.rows.map((row) => row.id));
    if (result.typing.size !== typed.size || result.moved) {
      setTyping(result.typing);
      if (result.moved) {
        setMoved(true);
        setFocusRequest(empty);
        setEmptyId(makeRowId());
      }
    }
  }, [received]);

  /** 押してすぐ送る変更（回数・消す・札・伏せる・テンプレート）。打っている途中の字も一緒に送る */
  const change = useCallback(
    (mutate: (model: DraftModel) => DraftModel): void => {
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
      const { base: current, typing: typed, focusedId: focused } = live.current;
      const next = mutate(withTyping(current, typed));
      commit(next, keepOf());
      // 送った分の字は用意に入った。打っている欄（まだフォーカスがある行）の字だけ残す
      const stays = focused !== null && next.rows.some((row) => row.id === focused) ? typed.get(focused) : undefined;
      setTyping(stays === undefined || focused === null ? new Map() : new Map([[focused, stays]]));
    },
    [commit, keepOf],
  );

  const type = useCallback(
    (id: string, value: string): void => {
      setTyping((current) => new Map(current).set(id, value));
      if (id === live.current.emptyId && value.trim().length > 0) setEmptyId(makeRowId());
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = setTimeout(flush, TYPING_SEND_MS);
    },
    [flush],
  );

  const blur = useCallback(
    (id: string): void => {
      setFocusedId((current) => (current === id ? null : current));
      live.current.focusedId = null;
      flush();
      setTyping((current) => {
        if (!current.has(id)) return current;
        const next = new Map(current);
        next.delete(id);
        return next;
      });
    },
    [flush],
  );

  const shown = withTyping(base, typing);
  const keep = focusedId !== null && base.rows.some((row) => row.id === focusedId) ? new Set([focusedId]) : new Set<string>();
  const model = finalize(shown, keep);
  const dirty = !sameModel(model, finalize(receivedModel, keep));

  const last = shown.rows[shown.rows.length - 1];
  const fields: DraftField[] = shown.rows.map((row, index) => ({ row, empty: index === shown.rows.length - 1 && isBlankRow(row) }));
  if (last === undefined || !isBlankRow(last)) fields.push({ row: { id: emptyId, name: '', count: 1 }, empty: true });

  return {
    fields,
    model,
    dirty,
    moved,
    focusRequest,
    clearFocusRequest: () => setFocusRequest(null),
    dismissMoved: () => setMoved(false),
    type,
    focus: (id) => {
      setFocusedId(id);
      live.current.focusedId = id;
    },
    blur,
    setCount: (id, count) => change((m) => ({ ...m, rows: m.rows.map((row) => (row.id === id ? { ...row, count } : row)) })),
    remove: (id) => change((m) => ({ ...m, rows: m.rows.filter((row) => row.id !== id) })),
    toggleMember: (id) => change((m) => ({ ...m, excluded: toggleExcluded(m.excluded, id) })),
    setHidden: (hidden) => change((m) => ({ ...m, hidden })),
    clearAll: () => {
      const before = finalize(withTyping(live.current.base, live.current.typing)).rows;
      change((m) => ({ ...m, rows: [] }));
      return before;
    },
    restore: (rows) => change((m) => ({ ...m, rows: [...rows] })),
    applyTemplate: (rows) => change((m) => ({ ...m, rows: rowsFromTemplate(rows, makeRowId) })),
  };
}
