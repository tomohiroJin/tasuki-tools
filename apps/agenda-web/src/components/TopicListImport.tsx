/**
 * お題の一覧をまとめて区切りにする（#423）。**写しで、つながらない**: 足した後に一覧が変わっても下書きは変わらない。
 *
 * 一覧が空なら何も出さない。ほかの人が一覧を変えても押そうとしている所が動かないよう、並びの窓は開いた時の高さのまま中で送る。
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { TopicListItem } from '@tasuki/topic-core';
import {
  IMPORT_ALL_ADDED,
  IMPORT_EACH_LABEL,
  IMPORT_LIST_LABEL,
  IMPORT_MINUS_LABEL,
  IMPORT_MINUTES_LABEL,
  IMPORT_PLUS_LABEL,
  IMPORT_WINDOW_LABEL,
  LIST_ADDED_MARK,
  LIST_RAISED_MARK,
  MINUTES_UNIT,
  importAddButton,
  importAddedStatus,
  importBlockText,
  importMinutesRangeText,
  importOpenButton,
  importRemovedStatus,
} from '../copy';
import { peekHeight } from '../peek-height';
import { MAX_MINUTES, MIN_MINUTES, bumpMinutes, importBlock, minutesOf, roundsOfDraft, topicsToAdd, type Draft } from '../scenario-draft';

/** 直前の操作の知らせ（読み上げと、消した時の表示）。`seq` は同じ文を続けて読み上げるための通し番号 */
export type ImportStatus = { readonly kind: 'added' | 'removed'; readonly count: number; readonly seq: number } | null;

interface Props {
  items: readonly TopicListItem[];
  draft: Draft;
  status: ImportStatus;
  toggleRef: RefObject<HTMLButtonElement | null>;
  onImport: (titles: readonly string[], minutes: number) => void;
  /** 開いている中にフォーカスがあるまま一覧が空になったときの移し先 */
  onFocusFallback: () => void;
}

/** 1 件の分の初めの値 */
const DEFAULT_MINUTES = '5';

/** 並びが窓に収まらなければ行の途中で切り、その高さで固める（開いている間は変えない） */
function fixWindowHeight(scroll: HTMLElement): void {
  scroll.style.blockSize = '';
  let height = scroll.offsetHeight;
  if (scroll.scrollHeight > scroll.clientHeight) {
    const top = scroll.getBoundingClientRect().top;
    const rows = [...scroll.querySelectorAll('li')].map((row) => {
      const box = row.getBoundingClientRect();
      return { top: box.top - top, height: box.height };
    });
    const first = scroll.querySelector('li');
    const style = first === null ? null : getComputedStyle(first);
    // 1 行目の字の半ばで切れる位置
    const peek = style === null ? 0 : parseFloat(style.paddingTop) + parseFloat(style.fontSize) * 0.8;
    height = peekHeight(rows, scroll.clientHeight, peek) + (height - scroll.clientHeight);
  }
  // jsdom は寸法を持たない
  if (height > 0) scroll.style.blockSize = `${height}px`;
}

/** 話題の行が窓に収まっていなければ、窓の上端へ送る（ページは動かさない） */
function showRow(scroll: HTMLElement, id: string | undefined): void {
  const row = [...scroll.querySelectorAll('li')].find((li) => li.dataset['topic'] === id);
  if (row === undefined) return;
  const box = row.getBoundingClientRect();
  const window_ = scroll.getBoundingClientRect();
  if (box.top < window_.top || box.bottom > window_.bottom) scroll.scrollTop += box.top - window_.top;
}

export function TopicListImport({ items, draft, status, toggleRef, onImport, onFocusFallback }: Props) {
  const [open, setOpen] = useState(false);
  const [minutesText, setMinutesText] = useState(DEFAULT_MINUTES);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const seenRef = useRef<ReadonlySet<string>>(new Set());
  const panelId = useId();
  const reasonId = useId();
  const rest = topicsToAdd(draft, items);
  const count = rest.length;
  const shown = open && count > 0;
  // 消えた要素には blur が来ないので、中にフォーカスがあるかは消える前（描画の時）の DOM で見る
  const focusWasInside = rootRef.current?.contains(document.activeElement) ?? false;
  const listGone = items.length === 0;
  const gone = listGone || (open && count === 0);

  // 足してある扱いは名前で決まるので、行の名前を打つ途中でも残りが 0 になる。閉じるのは一覧が変わった時だけ
  const itemsRef = useRef(items);
  useEffect(() => {
    const listChanged = itemsRef.current !== items;
    itemsRef.current = items;
    if (!gone) return;
    if (listChanged) setOpen(false);
    if (!focusWasInside) return;
    if (listGone) onFocusFallback();
    else toggleRef.current?.focus();
  }, [items, gone, listGone, focusWasInside, toggleRef, onFocusFallback]);

  // 開いた時に窓の高さを決め、まだ足していない最初の行を見せる
  const firstRestRef = useRef<string | undefined>(undefined);
  firstRestRef.current = rest[0]?.id;
  useLayoutEffect(() => {
    if (!shown || scrollRef.current === null) return;
    fixWindowHeight(scrollRef.current);
    showRow(scrollRef.current, firstRestRef.current);
  }, [shown]);

  // 押して開いた時だけ、画面に収まっていなければ最小限だけ送る。
  // 行の名前を打つ途中で残りが 0 になって戻った時（shown だけの変化）に送ると、打っている欄が画面の外へ出る
  useLayoutEffect(() => {
    // jsdom は scrollIntoView を持たないので ?.
    if (open) panelRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [open]);

  // 開いている間に話題が増えたら、増えた行を窓に入れる（減った・並べ替えでは送らない）
  useLayoutEffect(() => {
    const grown = items.find((item) => !seenRef.current.has(item.id));
    seenRef.current = new Set(items.map((item) => item.id));
    if (grown !== undefined && scrollRef.current !== null) showRow(scrollRef.current, grown.id);
  }, [items]);

  if (listGone) return null;

  const read = minutesOf({ key: 0, name: '', minutes: minutesText, onTimeout: 'wait' });
  const minutes = read !== null && read >= MIN_MINUTES && read <= MAX_MINUTES ? read : null;
  const block = minutes === null ? null : importBlock(draft, count, minutes);
  const reason = minutes === null ? importMinutesRangeText() : block === null ? '' : importBlockText(block, roundsOfDraft(draft) ?? 1);
  const atMin = minutes !== null && minutes <= MIN_MINUTES;
  const atMax = minutes !== null && minutes >= MAX_MINUTES;
  const cannotAdd = minutes === null || block !== null;
  const bump = (delta: -1 | 1): void => setMinutesText(bumpMinutes({ key: 0, name: '', minutes: minutesText, onTimeout: 'wait' }, delta));
  const restIds = new Set(rest.map((item) => item.id));

  return (
    <div
      ref={rootRef}
      className="builder-import"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        event.stopPropagation();
        setOpen(false);
        toggleRef.current?.focus();
      }}
    >
      {/* すべて足した後も場所を残す（消すと下の並びがずれる）。押せなくてもフォーカスは持てる */}
      <button
        ref={toggleRef}
        type="button"
        className="ui-button ui-button--secondary ui-button--sm builder-import-toggle"
        aria-expanded={shown}
        aria-controls={panelId}
        aria-disabled={count === 0 ? 'true' : undefined}
        onClick={() => {
          if (count > 0) setOpen(!open);
        }}
      >
        {count === 0 ? IMPORT_ALL_ADDED : importOpenButton(count)}
      </button>
      <div id={panelId}>
        {shown && (
          <div ref={panelRef} className="builder-import-panel">
            {/* 中で送れる並びはキーボードでも送れるようにする */}
            <div ref={scrollRef} className="builder-import-scroll" tabIndex={0} role="group" aria-label={IMPORT_WINDOW_LABEL}>
              <ol className="builder-import-list" aria-label={IMPORT_LIST_LABEL}>
                {items.map((item) => (
                  <li key={item.id} data-topic={item.id} className={restIds.has(item.id) ? 'builder-import-item' : 'builder-import-item builder-import-item--added'}>
                    <span className="builder-import-title">{item.title}</span>
                    {item.raised && <span className="builder-import-mark">{LIST_RAISED_MARK}</span>}
                    {!restIds.has(item.id) && <span className="builder-import-mark">{LIST_ADDED_MARK}</span>}
                  </li>
                ))}
              </ol>
            </div>
            <div className="builder-import-actions">
              <div className="builder-import-each">
                <span aria-hidden="true">{IMPORT_EACH_LABEL}</span>
                <div className="builder-minutes">
                  <button
                    type="button"
                    className="ui-button ui-button--secondary builder-bump"
                    aria-label={IMPORT_MINUS_LABEL}
                    aria-disabled={atMin ? 'true' : undefined}
                    onClick={() => {
                      if (!atMin) bump(-1);
                    }}
                  >
                    −
                  </button>
                  <input
                    type="number"
                    inputMode="numeric"
                    className="ui-input builder-minutes-input"
                    aria-label={IMPORT_MINUTES_LABEL}
                    min={MIN_MINUTES}
                    max={MAX_MINUTES}
                    step={1}
                    value={minutesText}
                    onChange={(event) => setMinutesText(event.target.value)}
                  />
                  <button
                    type="button"
                    className="ui-button ui-button--secondary builder-bump"
                    aria-label={IMPORT_PLUS_LABEL}
                    aria-disabled={atMax ? 'true' : undefined}
                    onClick={() => {
                      if (!atMax) bump(1);
                    }}
                  >
                    +
                  </button>
                  <span className="builder-minutes-unit" aria-hidden="true">
                    {MINUTES_UNIT}
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="ui-button ui-button--secondary builder-import-add"
                aria-disabled={cannotAdd ? 'true' : undefined}
                aria-describedby={reason === '' ? undefined : reasonId}
                onClick={() => {
                  if (minutes === null || block !== null) return;
                  setOpen(false);
                  onImport(rest.map((item) => item.title), minutes);
                }}
              >
                {importAddButton(count, minutes === null ? null : count * minutes)}
              </button>
            </div>
            <p id={reasonId} role="status" className="builder-import-reason ui-note ui-note--error">
              {reason}
            </p>
          </div>
        )}
      </div>
      {/* 足した知らせは行のそばに見えるので、ここは読み上げだけ。消した知らせは押した所のそばに見せる */}
      <p role="status" className={status?.kind === 'removed' ? 'builder-import-status ui-note' : 'ui-visually-hidden'}>
        {status !== null && (
          // 同じ文を続けて読み上げるように、足す・消すたびに作り直す
          <span key={status.seq}>{status.kind === 'added' ? importAddedStatus(status.count) : importRemovedStatus(status.count)}</span>
        )}
      </p>
    </div>
  );
}
