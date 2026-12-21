/**
 * 共有の用意（下書き）の編集（#784・設計 §5.2）。サーバーから届いた用意（`received`）に、自分の変更を重ねて送る。
 *
 * - 送る用意は、**送る直前の「最後に送った用意（返事待ち）か最後に受けた用意」へ、自分の変更を重ねて**作る。手元に用意の写しを別に育てない
 * - **打っている行の字は、サーバーから届いた値で上書きしない**（`typing`）。250ms 手が止まるたび・欄を離れたときに送る
 * - 離れた直後に古い値が見えないよう、最後に送った用意（`sent`）を、次のフレームが届くまで見せ続ける
 * - **足す欄は、決まった 1 つの識別子（`ADD_FIELD_ID`）を持ち、いつも出す**（上限のときも出す）。要素が入れ替わらないので、
 *   上限・ほかの人のフレーム・欄を空にする操作でフォーカスが外れない。足す欄の字（`pending`）は行ではない
 * - **足す欄の字が行になるのは、利用者が自分で確定したとき（Enter・欄を離れる）だけ**。手が止まっただけでは確定しない（名前が割れる）。
 *   そのとき上限に空きがあれば行にして送り、無ければ欄に残して知らせる。**空きができただけでは行にしない**（消された行が生き返らないように）
 * - 打っている行をほかの人が消したら、字は捨てず足す欄へ足してフォーカスも移す（送らない）。知らせは `moved`
 * - **用意の書き換えは「送信中」にしない**（返事を待たない）。「始める」だけが返事を待つ（`use-amida-sync.ts`）
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { MAX_DRAFT_ROWS, type DraftRow, type DraftView } from '@tasuki/amida-core';
import {
  finalize,
  joinPending,
  modelOf,
  normalizeExcluded,
  relocateRemoved,
  rowsFromTemplate,
  sameModel,
  toggleExcluded,
  withTyping,
  type DraftModel,
  type Typing,
} from '../setup/draft-editing';
import type { DestinationRow } from '../setup/destinations';
import { withGuest, withoutGuest } from '../setup/guests';

/** 名前を打つ手が止まってから送るまでの間（ms） */
export const TYPING_SEND_MS = 250;
/** 送った用意への返事（フレーム）が来ないまま見せ続ける上限（ms）。捨てられた書き換えで古い写しが居座らないための保険 */
const SENT_BACKSTOP_MS = 3000;
/** 足す欄の識別子。行の識別子（`^[A-Za-z0-9_-]{1,16}$`）に当たらない文字を含め、行と取り違えない */
export const ADD_FIELD_ID = '+add';

/** 行の識別子（`^[A-Za-z0-9_-]{1,16}$`）。秘密でもくじの乱数でもない */
export function makeRowId(): string {
  // `crypto.randomUUID` は、安全でない文脈（http の LAN など）では無い。`storage/templates.ts` の `defaultNewId` と同じ守りで、時刻と乱数から作る
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID().replaceAll('-', '').slice(0, 12);
  return `${Date.now().toString(36).slice(-6)}${Math.random().toString(36).slice(2, 8)}`.padEnd(12, '0').slice(0, 12);
}

/** 用意の書き換えへの返事 */
export interface DraftAck {
  readonly n: number;
  readonly seq: number;
  readonly outcome: 'applied' | 'unchanged' | 'rejected';
}

export interface DraftField {
  readonly row: DraftRow;
  /** 足す欄（最後の 1 つ。いつも出る） */
  readonly empty: boolean;
}

export interface SharedDraft {
  /** 画面に出す欄（最後は足す欄） */
  readonly fields: readonly DraftField[];
  /** 送る形に整えた、いま見えている用意（見積もり・テンプレートの保存に使う） */
  readonly model: DraftModel;
  /** 足す欄の字（行ではない）。空でなければ、「始める」の判定では 1 行として数える */
  readonly pending: string;
  /** 送っていない書き換え・返事待ちの書き換えがある（「始める」を押させない） */
  readonly dirty: boolean;
  /** 返事の保険（3 秒）が切れた回数。「始める」の保留が、返事の来ない書き換えを待ち続けないために数える */
  readonly lapses: number;
  /** 利用者が用意を書き換えた回数（名前を打つ・回数・消す・割り振る人・伏せる・テンプレート・全部消す・足す欄に打つ）。「始める」の保留が、書き換えで落ちるために数える */
  readonly edits: number;
  /** 行が上限（`MAX_DRAFT_ROWS`）に達している（足す欄は出したまま、上限の知らせを出す） */
  readonly full: boolean;
  /** 上限で行にできない字が、足す欄に残っている（行ではない・送らない） */
  readonly overflow: boolean;
  /** 打っていた行をほかの人が消し、字を足す欄へ移した */
  readonly moved: boolean;
  /** いま移した字の欄（フォーカスを移す先）。移したら `clearFocusRequest` */
  readonly focusRequest: string | null;
  clearFocusRequest(): void;
  dismissMoved(): void;
  type(id: string, value: string): void;
  focus(id: string): void;
  blur(id: string): void;
  /** 足す欄を確定する（Enter）。空きがあれば行にして送る */
  submit(): void;
  setCount(id: string, count: number): void;
  remove(id: string): void;
  toggleMember(id: string): void;
  /** ゲスト（ルームにいない人）を足す・消す（#786）。名前は呼び出し側が検めて正規化したものを渡す */
  addGuest(guest: { readonly id: string; readonly name: string }): void;
  removeGuest(id: string): void;
  setHidden(hidden: boolean): void;
  /** 行を全部消す。消す前の行を返す（元に戻す用） */
  clearAll(): readonly DraftRow[];
  restore(rows: readonly DraftRow[]): void;
  applyTemplate(rows: readonly DestinationRow[]): void;
}

/** 送る書き換えの通し番号。画面が作り直されても戻らない（前の画面が送った書き換えの返事が、あとから届いても取り違えない） */
let nextSeq = 1;

export function useSharedDraft(
  received: DraftView,
  /** 用意を送る。`seq` は送り手が付ける通し番号（サーバーが同じ番号の返事を返す） */
  send: (input: DraftModel, seq: number) => void,
  presentIds: readonly string[],
  /** 用意の書き換えへの返事（番号つき）。同じ返事でも `n` が進む。返事で返事待ちを下ろす */
  ack: DraftAck | null = null,
  /** 自分の参加者 ID。ほかの人の書き換え（編集者が自分でないフレーム）の見分けに使う */
  selfId: string | null = null,
): SharedDraft {
  const receivedModel = useMemo(() => modelOf(received), [received]);
  const [sent, setSent] = useState<DraftModel | null>(null);
  const [lapses, setLapses] = useState(0);
  const [edits, setEdits] = useState(0);
  const [typing, setTyping] = useState<Typing>(() => new Map());
  /** 足す欄の字。利用者が確定するまで行ではない */
  const [pending, setPending] = useState('');
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [moved, setMoved] = useState(false);
  const [focusRequest, setFocusRequest] = useState<string | null>(null);

  const base = sent ?? receivedModel;
  const live = useRef({ base, typing, pending, focusedId, send, presentIds, receivedModel, selfId });
  useLayoutEffect(() => {
    live.current = { base, typing, pending, focusedId, send, presentIds, receivedModel, selfId };
  });
  /**
   * 利用者が用意を書き換えた（書き換えの入口は `type` と `change` の 2 つだけ）。「始める」の保留は、どの書き換えでも落とす（`edits`）。
   * 打っていた行をほかの人が消した知らせは、移した字を打ち続ける間（足す欄への `type`）は残し、行の欄への `type`・`change`・移した字の確定で下ろす
   */
  const noteEdit = useCallback((dismissMoved: boolean): void => {
    setEdits((count) => count + 1);
    if (dismissMoved) setMoved(false);
  }, []);
  /** 送って、まだ自分の返事（同じ中身のフレーム）が来ていない用意（古い順） */
  const inflight = useRef<{ seq: number; model: DraftModel }[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const backstop = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 直前に受けた用意の版 */
  const revSeen = useRef(received.rev);
  const knownIds = useRef<ReadonlySet<string>>(new Set(received.rows.map((row) => row.id)));

  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
      if (backstop.current !== null) clearTimeout(backstop.current);
    },
    [],
  );

  /**
   * 整えて送る。送る形は、サーバーが返す形（外した人は名簿の順・去った人は落とす）と上限までの行に揃える。
   * いま見えている用意と同じなら送らない（サーバーは同じ中身にフレームを配らず、返事待ちが保険まで残るため）。
   * 送る（または送らなかった）用意を返す
   */
  const commit = useCallback((model: DraftModel, keep: ReadonlySet<string>): DraftModel => {
    const { base: current, presentIds: present, receivedModel: got } = live.current;
    // 外した人の整え: 去った人は落とすが、返事待ちの用意の外した人（`current` が土台）も残す（落とすと、返事の前の次の書き換えで消える）
    const next = { ...finalize(model, keep), excluded: normalizeExcluded(model.excluded, present, [...new Set([...current.excluded, ...got.excluded])]) };
    if (sameModel(next, finalize(current, keep))) return next;
    const seq = nextSeq++;
    live.current.send(next, seq);
    inflight.current.push({ seq, model: next });
    setSent(next);
    if (backstop.current !== null) clearTimeout(backstop.current);
    backstop.current = setTimeout(() => {
      inflight.current = [];
      setSent(null);
      setLapses((count) => count + 1);
    }, SENT_BACKSTOP_MS);
    return next;
  }, []);

  /** 打っている欄が、すでにサーバーにある行なら、空になっても残す（打ち直すとき回数を失わない） */
  const keepOf = useCallback((): ReadonlySet<string> => {
    const { base: current, focusedId: focused } = live.current;
    return focused !== null && current.rows.some((row) => row.id === focused) ? new Set([focused]) : new Set();
  }, []);

  /**
   * 打っている字を送る。`withAdd` のときは、足す欄の字も、上限に空きがあれば行にして送る
   * （足す欄を確定したとき。空きが無ければ欄に残す）。行を打っていた手が止まっただけのとき（`withAdd` でない）は、足す欄に触れない
   */
  const flush = useCallback(
    (withAdd: boolean): void => {
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
      const { base: current, typing: typed, pending: waiting } = live.current;
      const keep = keepOf();
      let model = withTyping(current, typed);
      let added = false;
      if (withAdd && waiting.trim().length > 0) {
        const withRow = { ...model, rows: [...model.rows, { id: makeRowId(), name: waiting, count: 1 }] };
        if (finalize(withRow, keep).rows.length <= MAX_DRAFT_ROWS) {
          model = withRow;
          added = true;
        }
      }
      commit(model, keep);
      if (added) {
        live.current.pending = '';
        setPending('');
        // 移した字を確定した（行にした）ので、知らせは下ろす
        setMoved(false);
      }
    },
    [commit, keepOf],
  );

  /** 返事待ちを全部下ろし、保険のタイマーも消す。画面は届いた用意に戻る */
  const settle = useCallback((all: boolean): void => {
    if (all) inflight.current = [];
    if (inflight.current.length > 0) return;
    if (backstop.current !== null) clearTimeout(backstop.current);
    backstop.current = null;
    setSent(null);
  }, []);

  // 用意の書き換えへの返事（番号つき）。**この番号までの返事待ちを下ろす**（中身が同じかでは見分けない）。
  // 拒まれた（rejected）なら、その後ろも含めて全部下ろし、届いた用意を正にする。「始める」の保留は落とす（`lapses`）。
  // 何も変わらなかった（unchanged）なら、知らせは出さない（サーバーの用意は送った中身のまま）
  const ackSeen = useRef<number | null>(null);
  useEffect(() => {
    if (ack === null || ack.n === ackSeen.current) return;
    ackSeen.current = ack.n;
    inflight.current = inflight.current.filter((entry) => entry.seq > ack.seq);
    if (ack.outcome === 'rejected') {
      settle(true);
      setLapses((count) => count + 1);
      return;
    }
    settle(false);
  }, [ack, settle]);

  // 新しいフレームが届いたとき: 自分の書き換えの返事（送った用意と同じ中身）なら、その分までの返事待ちを下ろす。
  // ほかの人の書き換え・名簿の変化のフレームでは下ろさない。打っていた行が消えていたら、字を足す欄へ足す（行にも送りもしない）
  useEffect(() => {
    // ほかの人の書き換え: 版（`rev`）が直前に受けた版より進み、編集者が自分でないフレーム。
    // 名簿の変化だけのフレーム（版が進まない。古い用意のまま届く）は、送った値の上書きに使わない。
    // 自分の書き換えの返事かどうかは、中身でなく番号（`ack`）で見る
    const advanced = received.rev > revSeen.current;
    revSeen.current = received.rev;
    const byOther = advanced && received.editedBy !== null && received.editedBy.id !== live.current.selfId;
    // ほかの人の書き換えは、届いた用意を正とする。送った値を見せ続けると、ほかの人の行が見えないまま次の書き換えで消してしまう
    // （後勝ち。自分の分が後から着けば、その返事で画面もそうなる）
    if (byOther) settle(true);
    const { typing: typed, pending: waiting } = live.current;
    const relocated = relocateRemoved(typed, knownIds.current, received.rows);
    knownIds.current = new Set(received.rows.map((row) => row.id));
    if (relocated.texts.length === 0) return;
    const next = joinPending([waiting, ...relocated.texts].filter((text) => text.trim().length > 0));
    live.current.pending = next;
    setTyping(relocated.typing);
    setPending(next);
    setMoved(true);
    setFocusRequest(ADD_FIELD_ID);
  }, [received, receivedModel, settle]);

  /** 押してすぐ送る変更（回数・消す・札・伏せる・テンプレート）。打っている途中の字も一緒に送る（足す欄の字は確定するまで送らない） */
  const change = useCallback(
    (mutate: (model: DraftModel) => DraftModel): void => {
      noteEdit(true);
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
      const { base: current, typing: typed, focusedId: focused } = live.current;
      const next = mutate(withTyping(current, typed));
      commit(next, keepOf());
      // 送った分の字は用意に入った。打っている欄（まだフォーカスがある行）の字だけ残す
      const stays = new Map<string, string>();
      for (const [id, text] of typed) if (id === focused && next.rows.some((row) => row.id === id)) stays.set(id, text);
      setTyping(stays);
    },
    [commit, keepOf, noteEdit],
  );

  const type = useCallback(
    (id: string, value: string): void => {
      noteEdit(id !== ADD_FIELD_ID);
      if (id === ADD_FIELD_ID) {
        live.current.pending = value;
        setPending(value);
      } else {
        setTyping((currentTyping) => new Map(currentTyping).set(id, value));
      }
      // 足す欄は手が止まっても確定しない（確定は Enter と欄を離れるときだけ。止まるたびに行にすると、1 つの名前が割れる）。
      // 行の欄の送信の待ちも、足す欄を打つことでは動かさない
      if (id === ADD_FIELD_ID) return;
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = setTimeout(() => flush(false), TYPING_SEND_MS);
    },
    [flush, noteEdit],
  );

  const blur = useCallback(
    (id: string): void => {
      setFocusedId((current) => (current === id ? null : current));
      live.current.focusedId = null;
      flush(id === ADD_FIELD_ID);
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
  const full = model.rows.length >= MAX_DRAFT_ROWS;
  const overflow = full && pending.trim().length > 0;
  // 返事待ち（`sent`）が残っている間も、見ている用意は確定していない（中身が元に戻っていても、古い版のまま始めない）
  const dirty = sent !== null || !sameModel(model, finalize(receivedModel, keep));

  const fields: DraftField[] = shown.rows.map((row) => ({ row, empty: false }));
  fields.push({ row: { id: ADD_FIELD_ID, name: pending, count: 1 }, empty: true });

  return {
    fields,
    model,
    pending,
    dirty,
    lapses,
    edits,
    full,
    overflow,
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
    submit: () => flush(true),
    setCount: (id, count) => change((m) => ({ ...m, rows: m.rows.map((row) => (row.id === id ? { ...row, count } : row)) })),
    remove: (id) => change((m) => ({ ...m, rows: m.rows.filter((row) => row.id !== id) })),
    toggleMember: (id) => change((m) => ({ ...m, excluded: toggleExcluded(m.excluded, id) })),
    addGuest: (guest) => change((m) => withGuest(m, guest)),
    removeGuest: (id) => change((m) => withoutGuest(m, id)),
    setHidden: (hidden) => change((m) => ({ ...m, hidden })),
    clearAll: () => {
      const before = finalize(withTyping(live.current.base, live.current.typing)).rows;
      // 行も足す欄の字も空にする
      live.current.pending = '';
      setPending('');
      change((m) => ({ ...m, rows: [] }));
      return before;
    },
    restore: (rows) => change((m) => ({ ...m, rows: [...rows] })),
    applyTemplate: (rows) => change((m) => ({ ...m, rows: rowsFromTemplate(rows, makeRowId) })),
  };
}
