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
 */
import { Component, useEffect, useLayoutEffect, useRef, useState, useCallback, type FocusEvent } from 'react';
import type { MemoEditor, MemoItem } from '@tasuki/memo-core';
import { formatDateTime } from '@tasuki/web-kit/pure';
import { ClampedName } from '@tasuki/web-kit/room';
import { EDIT_BUTTON, editingMany, EDITING_SUFFIX, editLabel, EMPTY_LIST, LIST_LABEL, SEPARATOR } from '../copy';
import { labelSummaryOf } from '../edit';
import type { SortAction } from '../move';
import { ignoreRepeatedEnter } from '../press-events';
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
  /** 自分が直している 1 件 */
  readonly editingId: string | null;
  /** ほかの人の編集中の印 */
  readonly editors: readonly MemoEditor[];
  /** `keyboard` はキーボードで押した */
  readonly onEdit: (item: MemoItem, keyboard: boolean) => void;
  /** フォーカスのある行が消されて、移る先の行が無い */
  readonly onNoNext: () => void;
  readonly canUnsort: boolean;
  readonly sortDisabled: boolean;
  readonly onSort: (action: SortAction) => void;
  /** 見える所へ送る 1 件（自分が動かした・ぶら下げて足した）。`n` が替わるたびに送る */
  readonly reveal: { readonly id: string; readonly n: number } | null;
  /** 自分の並べ直しが通った時の一覧。`n` が替わるたびに、その一覧へ替える前の送り位置へ戻す */
  readonly ownSort: { readonly items: readonly MemoItem[]; readonly n: number } | null;
}

/**
 * 中身を書き換える直前（古い並びが DOM にある間）に知らせる。React では、この段を持つのはクラスだけである
 */
class BeforeCommit extends Component<{ readonly items: readonly MemoItem[]; readonly capture: () => void }> {
  override getSnapshotBeforeUpdate(previous: { readonly items: readonly MemoItem[] }): null {
    if (previous.items !== this.props.items) this.props.capture();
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

/** 一覧の上端から測った、行の位置 */
function boxesOf(list: HTMLElement): RowBox[] {
  const origin = list.getBoundingClientRect().top;
  return [...list.querySelectorAll<HTMLElement>('[data-id]')].map((row) => {
    const { top, bottom } = row.getBoundingClientRect();
    return { id: row.dataset.id!, top: top - origin, bottom: bottom - origin };
  });
}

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

export function MemoList({ items, editingId, editors, onEdit, onNoNext, canUnsort, sortDisabled, onSort, reveal, ownSort }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const end = useRef<EndState>({ atEnd: true, top: 0 });

  /** 読んでいる位置の目印（一覧を書き換える直前のもの） */
  const anchors = useRef<RowBox[]>([]);
  const drawn = useRef(items);
  /** これまでに一覧へ出た id。消して戻した 1 件を、初めて見る 1 件と数えない */
  const seen = useRef(new Set(items.map((item) => item.id)));
  /** フォーカスのある行と、その中のどれか */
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
    if (held === null) return;
    const { id, part } = held;
    if (items.some((item) => item.id === id)) {
      // 省略した名前は、描いた後に測ってからフォーカスを受けられるようになる（`ClampedName`）。次の描画でもう一度
      if (document.activeElement === document.body && !focusIn(id, part)) setAgain({ id, part });
      return;
    }
    focused.current = null;
    if (document.activeElement !== document.body) return;
    const at = before.findIndex((item) => item.id === id);
    const alive = new Set(items.map((item) => item.id));
    const next = [...before.slice(at + 1), ...before.slice(0, at).reverse()].find((item) => alive.has(item.id));
    if (next === undefined) onNoNext();
    else focusIn(next.id, '.memo-edit');
  };

  /** 中身が替わった後の送り位置 */
  const settle = (list: HTMLElement, before: readonly MemoItem[]): void => {
    const reordered = isReordered(before, items);
    // 中身が減ってブラウザが端で丸めた分を、この後の送りと混ぜない
    decide('observed');
    if (end.current.atEnd && !reordered) {
      // 直している行は、上の 1 件が消えても動かさない（その後で末尾へ）
      const own = anchors.current.filter((anchor) => anchor.id === editing.current);
      list.scrollTop += shiftFor(own, new Map(boxesOf(list).map((row) => [row.id, row.top])));
      // この補正では判断を替えない（上限で末尾より上に居ることがある）。直後の follow が送り位置を控え直す
      follow();
      return;
    }
    const moved = reordered ? movedIds(before, items) : new Set<string>();
    const steady = anchors.current.filter((anchor) => !moved.has(anchor.id));
    list.scrollTop += shiftFor(steady, new Map(boxesOf(list).map((row) => [row.id, row.top])));
    decide('revealed');
    if (!reordered) return;
    reorderedFrom.current = { items, scrollTop: beforeCommit.current };
  };

  useLayoutEffect(() => {
    const list = ref.current;
    const before = drawn.current;
    drawn.current = items;
    for (const item of items) seen.current.add(item.id);
    if (list !== null && before !== items) {
      settle(list, before);
      rescueFocus(before);
    }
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

  // 送るのは合図が替わった時だけ。画面の側がフォーカスでページを送った後の位置で合わせる（`useEffect`）
  useEffect(() => {
    if (reveal !== null) scrollToRow(reveal.id);
    // 描くたびに作り直すが、中身は同じ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reveal]);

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
        items={items}
        capture={() => {
          // 並びが替わる直前の目印と送り位置。scroll の知らせより先なら、ここで利用者の送りを見る
          decide(addedSince(seen.current, items).length > 0 ? 'adding' : 'observed');
          if (ref.current !== null) anchors.current = anchorsOf(boxesOf(ref.current));
          beforeCommit.current = ref.current?.scrollTop ?? 0;
        }}
      />
      <SortBar
        visible={items.length >= 2}
        canUnsort={canUnsort}
        disabled={sortDisabled}
        onSort={onSort}
        onLostFocus={() => ref.current?.focus({ preventScroll: true })}
      />
      {items.length === 0 ? (
        <p className="ui-note memo-empty">{EMPTY_LIST}</p>
      ) : (
        <ol className="memo-list">
          {treeOf(items).map(({ item, children }) => (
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
    </div>
  );
}
