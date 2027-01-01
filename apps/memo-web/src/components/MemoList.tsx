/**
 * メモの一覧（#956）。入力欄とは別の部品で、配信のたびに入力欄を作り直さない。
 *
 * 末尾を見ている人だけ、足された後も末尾へ送る。途中を読んでいる人の位置は動かさない。
 * 欄のそばに 1 件が残って一覧が縮んだときも、末尾を見ていた人は末尾を見たままにする。
 * **「末尾を見ている」の判断は `view.ts` の `judgeEnd` だけが下す。** 大きさが変わっただけでは false にならない。
 * 並べ直しの知らせが出ている間の縮みは数えず、その分は送らない（知らせが消えれば戻る）。
 *
 * **読んでいる位置は自前で保つ**（上の 1 件が消される・戻る時に、見えている 1 件を動かさない）。ブラウザの自動の補正
 * （`overflow-anchor`）は切ってある（`index.css`）。ページの側で入力欄を動かすのと、WebKit が補正を持たないためである。
 *
 * 行の中にフォーカスがある時にその行が消されたら、次の行の「直す」（無ければ前の行、それも無ければ呼び出し側の欄）へ移す。
 * **この移し替えでは送らない**（ほかの人の操作で、離れた所を読んでいる一覧が隣の行まで飛ばないように）。
 *
 * 並びは入れ子（親の `li` の中の `ol` に子）。行の目印・フォーカス・読んでいる位置は、子を含まない行の箱
 * （`.memo-item`）で見る。
 *
 * **並びが替わった時は、末尾を見ていても末尾へ送らず、見えている 1 件を保つ**（1 件だけ動いた時は、その 1 件を目印にしない）。
 * 自分が並べ直した時は送り位置を変えない（見出しの行で押しているので、結果がそこから見える）。返事が届いた時に、
 * その一覧へ替える前の送り位置へ戻す（間に届いたほかの人の並べ替えと取り違えない）。
 * 親子が替わる行は React が作り直すので、行に居たフォーカスは同じ行へ戻す（送らない）。
 *
 * 行には「直す」を置く。ほかの人が直している間は、書いた人の場所に編集中の印を重ねて出す（列も行の高さも変わらない）。
 * 書いた人は見えなくするだけで、読み上げには両方が残る。
 *
 * **お題の話題ごとの区切り**（PR 4・設計 §10）: 話題の区切りが 1 つも無ければ、見出しを出さず、区切りの無い時と同じ見た目。
 * 開閉はこの画面だけで、閉じた区切りの行は描かない（目印にもならない）。自分が足した・動かした 1 件を見せる時は開く。
 * 区切りがある時の「末尾」は、足された 1 件がいちばん下（足す先）の区切りに入った時にだけ追う。開閉は、押した見出しを動かさない。
 * 場の話題が替わって足す先が替わったら、末尾を見ている人は新しい末尾へ送る（直している人は直している行を保つ）。
 * 読んでいる位置の目印は行が先で、見えている行が無ければ見出しも使う。区切りをまたいで動かされた行は目印にしない
 * （話題が消えてまとめて移った行は、目印にする。読んでいた 1 件を追う）。
 */
import { Component, useEffect, useLayoutEffect, useMemo, useRef, useState, useCallback, type FocusEvent } from 'react';
import type { MemoEditor, MemoItem } from '@tasuki/memo-core';
import { formatDateTime } from '@tasuki/web-kit/pure';
import { ClampedName } from '@tasuki/web-kit/room';
import { countOf, EDIT_BUTTON, editingMany, EDITING_SUFFIX, editLabel, EMPTY_LIST, LIST_LABEL, ROOM_SECTION, SEPARATOR } from '../copy';
import { labelSummaryOf } from '../edit';
import type { SortAction } from '../move';
import { ignoreRepeatedEnter } from '../press-events';
import { placed, sectionsOf, type Section, type Topic } from '../sections';
import { addedSince, anchorsOf, isReordered, judgeEnd, movedIds, followTop, shiftFor, treeOf, type EndState, type EndTrigger, type RowBox } from '../view';
import { SortBar } from './SortBar';

/** 端末の現地時刻の HH:mm */
function timeOf(at: number): string {
  return formatDateTime(at, -new Date(at).getTimezoneOffset()).slice(-5);
}

/** 編集中の印。名前は縮めても「が編集中」は残す */
function EditingMark({ names }: { names: readonly string[] }) {
  const [first] = names;
  if (first === undefined) return null;
  return (
    <span className="memo-editors">
      {names.length === 1 && (
        <>
          <span className="memo-editor-name">{first}</span>
          <span className="memo-editor-suffix">{EDITING_SUFFIX}</span>
        </>
      )}
      {names.length > 1 && <span className="memo-editor-suffix">{editingMany(names.length)}</span>}
    </span>
  );
}

interface Props {
  readonly items: readonly MemoItem[];
  /** お題の一覧と、場に出ている話題 */
  readonly topics: readonly Topic[];
  readonly stage: string | null;
  /** 自分が直している 1 件 */
  readonly editingId: string | null;
  /** ほかの人の編集中の印 */
  readonly editors: readonly MemoEditor[];
  /** `keyboard` はキーボードで押した */
  readonly onEdit: (item: MemoItem, keyboard: boolean) => void;
  /** フォーカスのある行が消されて、移る先の行が無い */
  readonly onNoNext: () => void;
  /** 直前の並びに戻せる区切り */
  readonly unsortable: readonly (string | null)[];
  readonly sortDisabled: boolean;
  readonly onSort: (action: SortAction, topicId: string | null) => void;
  /** 見える所へ送る 1 件（自分が動かした・ぶら下げて足した）。`n` が替わるたびに送る */
  readonly reveal: { readonly id: string; readonly n: number } | null;
  /** 自分の並べ直しが通った時の一覧。`n` が替わるたびに、その一覧へ替える前の送り位置へ戻す */
  readonly ownSort: { readonly items: readonly MemoItem[]; readonly n: number } | null;
}

/** 一覧に描くもの。中身が替わるたびに、新しい参照になる */
interface Layout {
  readonly sections: readonly Section[];
  /** 閉じている区切り */
  readonly closed: ReadonlySet<string | null>;
  readonly stage: string | null;
  /** いまある話題の `id`（と、ルーム全体の null） */
  readonly live: ReadonlySet<string | null>;
}

/** 区切りの見出しがあるか */
const sectioned = (layout: Layout): boolean => layout.sections.some((section) => section.key !== null);
const isOpen = (layout: Layout, section: Section): boolean => !sectioned(layout) || !layout.closed.has(section.key);
/** 画面の順の 1 件（閉じた区切りの分も含む） */
const ordered = (layout: Layout): readonly MemoItem[] => layout.sections.flatMap((section) => section.items);
/** 描いている行 */
const drawnRows = (layout: Layout): readonly MemoItem[] =>
  layout.sections.flatMap((section) => (isOpen(layout, section) ? section.items : []));

/**
 * 目印にしない行: 区切りの中で順が動いた 1 件（半分より少ない時）と、別の区切りへ動かされた 1 件。
 * 元の話題が無くなって移った行は、動かされたと数えない
 */
function movedRows(before: Layout, after: Layout): ReadonlySet<string> {
  const from = new Map(before.sections.flatMap((section) => section.items.map((item) => [item.id, section.key] as const)));
  const moved = new Set<string>();
  for (const section of after.sections) {
    const previous = before.sections.find((candidate) => candidate.key === section.key);
    if (previous !== undefined) for (const id of movedIds(previous.items, section.items)) moved.add(id);
    for (const { id } of section.items) {
      const key = from.get(id);
      if (key !== undefined && key !== section.key && after.live.has(key)) moved.add(id);
    }
  }
  return moved;
}

/**
 * 中身を書き換える直前（古い並びが DOM にある間）に知らせる。React では、この段を持つのはクラスだけである
 */
class BeforeCommit extends Component<{ readonly layout: Layout; readonly capture: () => void }> {
  override getSnapshotBeforeUpdate(previous: { readonly layout: Layout }): null {
    if (previous.layout !== this.props.layout) this.props.capture();
    return null;
  }

  override componentDidUpdate(): void {}

  override render(): null {
    return null;
  }
}

/** 並べ直しの知らせが受け皿に出ていて、一覧が一時的に縮んでいる分 */
function slackOf(list: HTMLElement): number {
  const stage = list.parentElement!;
  const toast = stage.querySelector('.memo-toast');
  return toast === null ? 0 : toast.getBoundingClientRect().height + (parseFloat(getComputedStyle(stage).rowGap) || 0);
}

/** 一覧の上端から測った、行か見出しの位置 */
function boxesOf(list: HTMLElement, selector: '[data-id]' | '[data-section]'): RowBox[] {
  const origin = list.getBoundingClientRect().top;
  return [...list.querySelectorAll<HTMLElement>(selector)].map((element) => {
    const { top, bottom } = element.getBoundingClientRect();
    return { id: element.dataset.id ?? `section:${element.dataset.section}`, top: top - origin, bottom: bottom - origin };
  });
}

/** 読んでいる位置の目印。見えている行が先で、次に見えている見出し、最後に残りの行 */
function anchorsIn(list: HTMLElement): RowBox[] {
  const rows = anchorsOf(boxesOf(list, '[data-id]'));
  const heads = boxesOf(list, '[data-section]');
  if (heads.length === 0) return rows;
  const inView = (box: RowBox): boolean => box.top >= 0 && box.top < list.clientHeight;
  return [...rows.filter(inView), ...heads.filter(inView), ...rows, ...heads];
}

/** 行と見出しの、いまの位置 */
const topsIn = (list: HTMLElement): ReadonlyMap<string, number> =>
  new Map([...boxesOf(list, '[data-id]'), ...boxesOf(list, '[data-section]')].map((box) => [box.id, box.top]));

/**
 * 一覧の中の見える範囲。枠線の内側と窓の重なり（枠の外側まで合わせると、行の下の囲みが枠線の下に隠れる。
 * 横向きの窓では、一覧が窓の外へはみ出す）。一覧の全体が窓の外なら、枠の内側
 */
function visibleRange(list: HTMLElement): { head: number; foot: number } {
  const inner = list.getBoundingClientRect().top + list.clientTop;
  const end = inner + list.clientHeight;
  const inWindow = Math.min(end, window.innerHeight) > Math.max(inner, 0);
  return { head: inWindow ? Math.max(inner, 0) : inner, foot: inWindow ? Math.min(end, window.innerHeight) : end };
}

export function MemoList({
  items,
  topics,
  stage,
  editingId,
  editors,
  onEdit,
  onNoNext,
  unsortable,
  sortDisabled,
  onSort,
  reveal,
  ownSort,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [closed, setClosed] = useState<ReadonlySet<string | null>>(() => new Set());
  const layout = useMemo<Layout>(
    () => ({
      sections: sectionsOf(placed(items, topics), topics, stage),
      closed,
      stage,
      live: new Set([null, ...topics.map((topic) => topic.id)]),
    }),
    [items, topics, stage, closed],
  );
  /** 自分で開閉した見出しと、その直前の位置 */
  const toggled = useRef<{ id: string; top: number } | null>(null);
  const end = useRef<EndState>({ atEnd: true, top: 0 });

  /** 読んでいる位置の目印（一覧を書き換える直前のもの） */
  const anchors = useRef<RowBox[]>([]);
  const drawn = useRef(layout);
  /** これまでに一覧へ出た id。消して戻した 1 件を、初めて見る 1 件と数えない */
  const seen = useRef(new Set(items.map((item) => item.id)));
  /** フォーカスのある行（か見出し）と、その中のどれか */
  const focused = useRef<{ id: string; part: string } | null>(null);

  /** 末尾の判断を進める。**この画面が送り位置を置いたら、直後に必ず通す**（利用者の送りと取り違えない） */
  const decide = useCallback((trigger: EndTrigger): void => {
    const list = ref.current;
    if (list !== null) end.current = judgeEnd(end.current, list, trigger, slackOf(list));
  }, []);

  /** 直している 1 件。大きさの観察（一度だけ仕掛ける）からも読む */
  const editing = useRef(editingId);
  useLayoutEffect(() => {
    editing.current = editingId;
  }, [editingId]);

  const editingRow = (list: HTMLElement): HTMLElement | null =>
    editing.current === null ? null : list.querySelector<HTMLElement>(`[data-id="${editing.current}"]`);

  /** 末尾を見ている人を末尾へ送る。`slack` は、送らずに残す知らせの分 */
  const follow = useCallback(
    (slack = 0): void => {
      const list = ref.current;
      if (list === null || !end.current.atEnd) return;
      const row = editingRow(list);
      const offset = row === null ? null : row.getBoundingClientRect().top - visibleRange(list).head;
      list.scrollTop = followTop(list, slack, offset);
      decide('followed');
    },
    [decide],
  );

  /** 中身を書き換える直前の送り位置と、最後に並びが替わった時のそれ */
  const beforeCommit = useRef(0);
  const reorderedFrom = useRef<{ items: readonly MemoItem[]; scrollTop: number } | null>(null);
  /** 作り直された行の、まだフォーカスを受けられない名前 */
  const [again, setAgain] = useState<{ id: string; part: string } | null>(null);

  const focusIn = (id: string, part: string): boolean => {
    const target = ref.current?.querySelector<HTMLElement>(`[data-id="${id}"] ${part}`);
    target?.focus({ preventScroll: true });
    return target != null && document.activeElement === target;
  };

  /** フォーカスのあった行が作り直されたら同じ所へ、消えたら隣の行の「直す」へ */
  const rescueFocus = (before: readonly MemoItem[]): void => {
    const held = focused.current;
    if (held === null || held.id.startsWith('sort:')) return;
    const { id, part } = held;
    const rows = drawnRows(layout);
    if (id.startsWith('section:')) {
      // 区切りの順が替わると見出しは外れうる。区切りごと消えたら一覧へ
      const head = ref.current?.querySelector<HTMLElement>(`[data-section="${id.slice('section:'.length)}"] ${part}`);
      if (head == null) focused.current = null;
      if (document.activeElement === document.body) (head ?? ref.current)?.focus({ preventScroll: true });
      return;
    }
    if (rows.some((item) => item.id === id)) {
      // 省略した名前は、描いた後に測ってからフォーカスを受けられるようになる（`ClampedName`）。次の描画でもう一度
      if (document.activeElement === document.body && !focusIn(id, part)) setAgain({ id, part });
      return;
    }
    focused.current = null;
    if (document.activeElement !== document.body) return;
    const at = before.findIndex((item) => item.id === id);
    const alive = new Set(rows.map((item) => item.id));
    const next = [...before.slice(at + 1), ...before.slice(0, at).reverse()].find((item) => alive.has(item.id));
    if (next === undefined) onNoNext();
    else focusIn(next.id, '.memo-edit');
  };

  /** 中身が替わった後の送り位置。`fresh` は初めて一覧に出た 1 件 */
  const settle = (list: HTMLElement, before: Layout, fresh: readonly MemoItem[]): void => {
    // 自分の開閉は、押した見出しを動かさない
    const pressed = toggled.current;
    toggled.current = null;
    if (pressed !== null) {
      list.scrollTop += (topsIn(list).get(pressed.id) ?? pressed.top) - pressed.top;
      decide('held');
      return;
    }
    const reordered = isReordered(ordered(before), ordered(layout));
    const divided = sectioned(before) || sectioned(layout);
    // 区切りがある時は、いちばん下の区切りに足された時だけ末尾を追う
    const bottom = new Set(layout.sections.at(-1)?.items.map((item) => item.id));
    const elsewhere = divided && fresh.length > 0 && !fresh.some((item) => bottom.has(item.id));
    // 中身が減ってブラウザが端で丸めた分を、この後の送りと混ぜない
    decide('observed');
    const switched = before.stage !== layout.stage;
    // 足す先が替わったら、区切りの順が替わっていても末尾の人は末尾へ
    if (end.current.atEnd && (switched ? editing.current === null : !reordered && !elsewhere)) {
      // 直している行は、上の 1 件が消えても動かさない（その後で末尾へ）
      const own = anchors.current.filter((anchor) => anchor.id === editing.current);
      list.scrollTop += shiftFor(own, topsIn(list));
      // この補正では判断を替えない（上限で末尾より上に居ることがある）。直後の follow が送り位置を控え直す
      follow();
      return;
    }
    const moved = movedRows(before, layout);
    const kept = anchors.current.filter((anchor) => !moved.has(anchor.id));
    // 区切りがある一覧では、見えている直している行を先の目印にする（上の行が区切りをまたいで下へ回っても、順が替わっても動かさない）
    const own = divided ? kept.filter((a) => a.id === editing.current && a.bottom > 0 && a.top < list.clientHeight) : [];
    const steady = [...own, ...kept];
    list.scrollTop += shiftFor(steady, topsIn(list));
    // 区切りがある時は、保った結果が末尾かを測り直す（後で大きさが変わっても、末尾へ飛ばさない）
    decide(switched || elsewhere || (divided && reordered) ? 'held' : 'revealed');
    if (!reordered) return;
    reorderedFrom.current = { items, scrollTop: beforeCommit.current };
  };

  /**
   * フォーカスのあった並べ直すボタンが、作り直された（区切りが現れる・消える・順が替わる）か消えた（戻した）ら、
   * 同じ区切りの同じボタンへ、無ければ一覧へ。**隣のボタンへは移さない**（続けた Enter でまた並べ直す）
   */
  const rescueSort = (): void => {
    const held = focused.current;
    if (held === null || !held.id.startsWith('sort:') || document.activeElement !== document.body) return;
    const button = ref.current?.querySelector<HTMLElement>(`[data-key="${held.id.slice('sort:'.length)}"] ${held.part}`);
    if (button == null) focused.current = null;
    (button ?? ref.current)?.focus({ preventScroll: true });
  };

  useLayoutEffect(() => {
    const list = ref.current;
    const before = drawn.current;
    drawn.current = layout;
    const fresh = addedSince(seen.current, items);
    for (const item of items) seen.current.add(item.id);
    if (list !== null && before !== layout) {
      settle(list, before, fresh);
      rescueFocus(drawnRows(before));
    }
    rescueSort();
    decide('observed');
  });

  useLayoutEffect(() => {
    const list = ref.current;
    const from = reorderedFrom.current;
    if (list === null || ownSort === null || from?.items !== ownSort.items) return;
    decide('observed');
    list.scrollTop = from.scrollTop;
    decide('revealed');
    // 戻すのは返事が届いた時だけ
  }, [ownSort, decide]);

  useLayoutEffect(() => {
    if (again !== null && document.activeElement === document.body) focusIn(again.id, again.part);
  }, [again]);

  /** その行が見える所まで、一覧の中だけを送る（ページは送らない） */
  const scrollToRow = (id: string): void => {
    const list = ref.current;
    const row = list?.querySelector<HTMLElement>(`[data-id="${id}"]`);
    if (!list || !row) return;
    decide('observed');
    const from = list.scrollTop;
    const { head, foot } = visibleRange(list);
    const { top, bottom } = row.getBoundingClientRect();
    if (top < head) list.scrollTop += top - head;
    else if (bottom > foot) list.scrollTop += Math.min(bottom - foot, top - head);
    // 末尾を見ている人が、行を出すために末尾の側へ送った時は、末尾を見ているまま（下の余白の分だけ残っても外さない）
    decide(end.current.atEnd && list.scrollTop > from ? 'followed' : 'revealed');
  };

  /** 閉じた区切りを開いてから送る 1 件 */
  const opening = useRef<string | null>(null);

  // 送るのは合図が替わった時だけ。画面の側がフォーカスでページを送った後の位置で合わせる（`useEffect`）
  useEffect(() => {
    if (reveal === null) return;
    const section = layout.sections.find((candidate) => candidate.items.some((item) => item.id === reveal.id));
    if (section === undefined || isOpen(layout, section)) {
      scrollToRow(reveal.id);
      return;
    }
    opening.current = reveal.id;
    setClosed((current) => new Set([...current].filter((key) => key !== section.key)));
    // 描くたびに作り直すが、中身は同じ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reveal]);

  useEffect(() => {
    const id = opening.current;
    if (id === null) return;
    opening.current = null;
    scrollToRow(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closed]);

  /** 区切りの開閉（この画面だけ。送らない・残さない） */
  const toggle = (key: string | null): void => {
    const list = ref.current;
    if (list === null) return;
    const id = `section:${key ?? ''}`;
    toggled.current = { id, top: topsIn(list).get(id) ?? 0 };
    setClosed((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  };

  // 自分が直し始めると、下に帯が出て一覧が縮む。縮んだ後の大きさで、直している行を見える所へ送る。
  // `editingId` が替わるのは自分の操作だけなので、ほかの人の操作では送らない
  useEffect(() => {
    if (editingId !== null) scrollToRow(editingId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId]);

  // 最初の表示と、直し終えた時（行を見えるままにする上限が外れる）
  useLayoutEffect(() => {
    if (editingId === null) follow();
  }, [editingId, follow]);

  const leaveRow = (event: FocusEvent<HTMLDivElement>): void => {
    if (!event.currentTarget.contains(event.relatedTarget)) focused.current = null;
  };

  const rowOf = (item: MemoItem) => (
    <div
      className="memo-item"
      data-id={item.id}
      data-editing={item.id === editingId ? '' : undefined}
      onFocus={(e) => {
        focused.current = { id: item.id, part: e.target.classList.contains('memo-edit') ? '.memo-edit' : '.memo-by' };
      }}
      onBlur={leaveRow}
    >
      <time className="memo-time">{timeOf(item.at)}</time>
      <p className="memo-text">
        {item.keyword !== '' && <strong>{item.keyword}</strong>}
        {item.keyword !== '' && item.body !== '' && ` ${SEPARATOR} `}
        {item.body}
      </p>
      <span className="memo-who">
        <ClampedName label={item.by} className="memo-by" />
        <EditingMark names={editors.filter((editor) => editor.id === item.id).map((editor) => editor.name)} />
      </span>
      <button
        type="button"
        className="ui-button ui-button--quiet ui-button--sm memo-edit"
        aria-label={editLabel(labelSummaryOf(item))}
        aria-current={item.id === editingId ? 'true' : undefined}
        onKeyDown={ignoreRepeatedEnter}
        onClick={(e) => onEdit(item, e.detail === 0)}
      >
        {EDIT_BUTTON}
      </button>
    </div>
  );

  const sortBar = (section: Section, name?: string) => (
    <SortBar
      {...(name !== undefined && { section: name })}
      visible={section.items.length >= 2 && isOpen(layout, section)}
      canUnsort={unsortable.includes(section.key)}
      disabled={sortDisabled}
      onSort={(action) => onSort(action, section.key)}
    />
  );

  const headOf = (section: Section) => {
    const name = section.title ?? ROOM_SECTION;
    const key = section.key ?? '';
    return (
      <div className="memo-section-head" data-section={key}>
        <h2 className="memo-section-title">
          <button
            type="button"
            className="ui-button ui-button--quiet ui-button--sm memo-section-toggle"
            aria-expanded={isOpen(layout, section)}
            onFocus={() => {
              focused.current = { id: `section:${key}`, part: '.memo-section-toggle' };
            }}
            onBlur={() => {
              focused.current = null;
            }}
            onKeyDown={ignoreRepeatedEnter}
            onClick={() => toggle(section.key)}
          >
            <span className="memo-chevron" aria-hidden="true" />
            <span className="memo-section-text">
              <span className="memo-section-name" title={name}>
                {name}
              </span>{' '}
              <span className="memo-section-count">{countOf(section.items.length)}</span>
            </span>
          </button>
        </h2>
        {sortBar(section, name)}
      </div>
    );
  };

  const sectionView = (section: Section) => (
    <section key={section.key ?? ''} className="memo-section" data-key={section.key ?? ''}>
      {sectioned(layout) && headOf(section)}
      {!sectioned(layout) && sortBar(section)}
      {isOpen(layout, section) && section.items.length > 0 && (
        <ol className="memo-list">
          {treeOf(section.items).map(({ item, children }) => (
            <li key={item.id} className="memo-node">
              {rowOf(item)}
              {children.length > 0 && (
                <ol className="memo-children">
                  {children.map((child) => (
                    <li key={child.id} className="memo-node">
                      {rowOf(child)}
                    </li>
                  ))}
                </ol>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );

  useEffect(() => {
    const list = ref.current;
    if (list === null || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      // 送る前に、利用者の送りを見る
      decide('observed');
      // 知らせの分は送らない（知らせが消えれば、そのまま末尾が見える）
      follow(slackOf(list));
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, [decide, follow]);

  return (
    // 一覧はキーボードでも送れるようにする（行の「直す」を辿らずに送れるよう、領域そのものもフォーカスを受ける）
    <div
      ref={ref}
      className="memo-scroll"
      role="region"
      aria-label={LIST_LABEL}
      tabIndex={0}
      onScroll={() => decide('observed')}
    >
      <BeforeCommit
        layout={layout}
        capture={() => {
          // 並びが替わる直前の目印と送り位置。scroll の知らせより先なら、ここで利用者の送りを見る
          decide(addedSince(seen.current, items).length > 0 ? 'adding' : 'observed');
          if (ref.current !== null) anchors.current = anchorsIn(ref.current);
          beforeCommit.current = ref.current?.scrollTop ?? 0;
        }}
      />
      {/* 区切りが現れても、ルーム全体の行は作り直さない（鍵と中の順を変えない） */}
      <div
        className="memo-sections"
        onFocus={(e) => {
          const { sort } = e.target.dataset;
          const key = e.target.closest<HTMLElement>('[data-key]')?.dataset.key;
          if (sort !== undefined) focused.current = { id: `sort:${key}`, part: `[data-sort="${sort}"]` };
        }}
        onBlur={(e) => {
          if (e.target.dataset.sort !== undefined) focused.current = null;
        }}
      >
        {layout.sections.map((section) => sectionView(section))}
        {items.length === 0 && <p className="ui-note memo-empty">{EMPTY_LIST}</p>}
      </div>
    </div>
  );
}
