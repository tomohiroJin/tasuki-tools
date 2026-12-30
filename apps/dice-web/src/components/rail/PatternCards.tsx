/**
 * 保存したパターンの札の一覧（#769 設計 §2.1・#897）。広い幅は脇の縦の一覧、積む幅は横に送る 1 列（並べ方は CSS だけが替える）。
 * 札を押すと、そのパターンの式で直ちに振る（式は置き換える。足し込まない）。
 * 札はダイスの絵（押すと振れる印・#908）と名前（あれば）と式。読み上げの名前は「名前 式 を振る」（名前が無ければ「式 を振る」）。
 * 長い名前・式は札の中で省略（…）して見せ、全文は読み上げの名前と `title` に残す（#785）。
 * 長く押すと、「振る」と同じ仕組み（`useHoldPower`）で強さを選んで振る（#907）。段の読み上げと長押しの説明は、札ごとでなく一覧に 1 つ。
 *
 * 振れない間は `disabled` でなく `aria-disabled` にする（「振る」は `disabled`）。札は押した直後に振れなくなるので、
 * `disabled` だとキーボードで続けて振る人のフォーカスが失われる。
 */
import { useEffect, useId, useRef, useState } from 'react';
import type { RollPower } from '@tasuki/dice-core';
import { HOLD_HINT, HOLD_POWER_LABELS, PATTERNS_HEADING, SAVED_EMPTY, patternRollLabel } from '../../copy-input';
import { useHoldPower } from '../../hooks/use-hold-power';
import { patternExpr, patternLabel, type Pattern } from '../../input/patterns';
import { HoldFloat } from './HoldFloat';

export interface PatternCardsProps {
  readonly items: readonly Pattern[];
  /** 一覧の末尾に見せる式の説明（見た目だけ。読み上げは式の欄の側が持つ） */
  readonly hint?: string;
  /** いま振れない（切断中・自分の振りが転がっている・送信中）。押しても何もしないのは呼ぶ側が持つ */
  readonly blocked: boolean;
  /** 動きを減らす設定。ためず、長押しの説明も出さない */
  readonly reducedMotion: boolean;
  /** `power` は長押しで選んだ強さ（短く押したときは渡さない） */
  readonly onPick: (pattern: Pattern, power?: RollPower) => void;
  /** 一覧の中で見える所まで送る札（保存・直した直後）。送ったら `onRevealed` を呼ぶ */
  readonly reveal?: { readonly id: string } | null;
  readonly onRevealed?: () => void;
}

/** 範囲 `lo`〜`hi` に `start`〜`end` を入れるための送りの量（入っていれば 0。範囲より長ければ先頭を合わせる） */
function scrollDelta(start: number, end: number, lo: number, hi: number): number {
  if (start < lo) return start - lo;
  return end > hi ? Math.min(end - hi, start - lo) : 0;
}

/** 一覧だけを送る（`scrollIntoView` は頁まで動かす）。一覧の `scroll-padding` の内側へ入れる */
function scrollInList(list: HTMLElement, card: Element, behavior: ScrollBehavior): void {
  const outer = list.getBoundingClientRect();
  const inner = card.getBoundingClientRect();
  const style = getComputedStyle(list);
  const pad = (value: string): number => Number.parseFloat(value) || 0;
  list.scrollBy?.({
    left: scrollDelta(inner.left, inner.right, outer.left + pad(style.scrollPaddingLeft), outer.right - pad(style.scrollPaddingRight)),
    top: scrollDelta(inner.top, inner.bottom, outer.top + pad(style.scrollPaddingTop), outer.bottom - pad(style.scrollPaddingBottom)),
    behavior,
  });
}

export function PatternCards({ items, hint, blocked, reducedMotion, onPick, reveal = null, onRevealed }: PatternCardsProps) {
  const holdHintId = useId();
  const [held, setHeld] = useState<RollPower | null>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const list = listRef.current;
    if (reveal === null || list === null) return;
    const card = [...list.querySelectorAll<HTMLElement>('li[data-pattern-id]')].find((li) => li.dataset['patternId'] === reveal.id);
    if (card !== undefined) scrollInList(list, card, reducedMotion ? 'instant' : 'smooth');
    onRevealed?.();
  }, [reveal, reducedMotion, onRevealed]);
  const hintText =
    hint === undefined ? null : (
      <li className="dice-hint ui-note dice-rail-hint" aria-hidden="true">
        {hint}
      </li>
    );
  if (items.length === 0) {
    return (
      <>
        <p className="dice-hint ui-note">{SAVED_EMPTY}</p>
        {hint !== undefined && (
          <p className="dice-hint ui-note dice-rail-hint" aria-hidden="true">
            {hint}
          </p>
        )}
      </>
    );
  }
  return (
    <>
      {!reducedMotion && (
        <span id={holdHintId} hidden>
          {HOLD_HINT}
        </span>
      )}
      {/* 入れ物は常に置く（後から足した live 領域は読み上げられないことがある） */}
      <span className="ui-visually-hidden dice-pattern-live" aria-live="polite">
        {held !== null && HOLD_POWER_LABELS[held]}
      </span>
      <ul ref={listRef} className="dice-pattern-cards" aria-label={PATTERNS_HEADING} aria-describedby={reducedMotion ? undefined : holdHintId}>
        {items.map((pattern) => (
          <li key={pattern.id} data-pattern-id={pattern.id}>
            <PatternCard pattern={pattern} blocked={blocked} reducedMotion={reducedMotion} onPick={onPick} onHeld={setHeld} />
          </li>
        ))}
        {hintText}
      </ul>
    </>
  );
}

const ignoreTouchMove = (): void => undefined;

/** 正六面体の輪郭と目（上の面 1・左の面 2・右の面 3） */
function DieMark() {
  return (
    <svg className="dice-pattern-die" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M12 2 21 7v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10" />
      <g fill="currentColor" stroke="none">
        <circle cx="12" cy="7" r="1.4" />
        <circle cx="6" cy="12" r="1.3" />
        <circle cx="9" cy="17" r="1.3" />
        <circle cx="18.6" cy="11.4" r="1.2" />
        <circle cx="16.5" cy="14.8" r="1.2" />
        <circle cx="14.4" cy="18.2" r="1.2" />
      </g>
    </svg>
  );
}

function PatternCard({
  pattern,
  blocked,
  reducedMotion,
  onPick,
  onHeld,
}: Pick<PatternCardsProps, 'blocked' | 'reducedMotion' | 'onPick'> & {
  readonly pattern: Pattern;
  /** ためている段を一覧へ伝える */
  readonly onHeld: (power: RollPower | null) => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const { power, handlers } = useHoldPower({ enabled: !blocked && !reducedMotion, onHold: (level) => onPick(pattern, level) });

  useEffect(() => {
    if (power === null) return;
    onHeld(power);
    return () => onHeld(null);
  }, [power, onHeld]);

  // 押し始めに足す受け口だけだと、その指の動きを止められない端末がある（iOS の Safari ほか）。何もしない受け口を先に置いておく
  useEffect(() => {
    const card = ref.current;
    card?.addEventListener('touchmove', ignoreTouchMove, { passive: false });
    return () => card?.removeEventListener('touchmove', ignoreTouchMove);
  }, []);

  return (
    <>
      <button
        ref={ref}
        type="button"
        className="dice-pattern-card"
        aria-label={patternRollLabel(patternLabel(pattern))}
        title={patternRollLabel(patternLabel(pattern))}
        aria-disabled={blocked ? 'true' : undefined}
        {...handlers}
        onClick={(event) => {
          // 長押しの後の `click` は捨てる印が付く
          handlers.onClick(event);
          if (!event.defaultPrevented) onPick(pattern);
        }}
        onKeyDown={(event) => {
          // Enter は押している間くり返し届き、そのたびに click になる。止まるたびに振り直さないよう、くり返しは捨てる
          if (event.key === 'Enter' && event.repeat) event.preventDefault();
          handlers.onKeyDown(event);
        }}
        onFocus={(event) => {
          // 横に送る 1 列では、一部が見えている札を Chromium が送らない。押した時は送らない（指の下で札が動くと押し損ねる）
          const card = event.currentTarget;
          if (card.matches(':focus-visible')) card.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
        }}
      >
        <DieMark />
        <b>{pattern.name}</b>
        <code>{patternExpr(pattern)}</code>
      </button>
      {power !== null && <HoldFloat power={power} anchor={ref} />}
    </>
  );
}
