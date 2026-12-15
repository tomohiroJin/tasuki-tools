/**
 * 開いた画面（#735 設計 §4.4〜§4.6・#764）。たどる演出 → 結果（「あみだ」と「誰がどれか」を同じ舞台の中で切り替える）。
 *
 * - **演出（`durationMs`）が終わるまで結果の表を出さない。** 動きを減らす設定では演出を省き、直ちに結果を出す（`useRevealClock`）
 * - 結果の「あみだ」では、名前か行き先を押すと（ポインター・キーボード・タッチ）、その人の道を太い線・暗い縁・始まりの ●・終わりの ◆ で示し、
 *   知らせに「さとう（5 列目）→ 朝会の進行 7」と字でも出す。既定では自分の列を選んでおく
 * - 持ち出しは演出が終わるまで押せない。入れ替えは演出が終わった後だけ（サーバーも `AMIDA_STILL_REVEALING` で拒む）
 * - 知らせは枠に 1 つ。選んだ道・入れ替え・コピーの結果は、最後に起きたものを出す
 */
import { useCallback, useId, useState, type KeyboardEvent } from 'react';
import { resultRows, type RoundView } from '@tasuki/amida-core';
import type { TakeawayPort } from '@tasuki/web-kit/room';
import {
  NO_DUTY_LABEL,
  RESET_BUTTON,
  REVEALED_HEADING,
  SWAP_HINT,
  TRACE_PROMPT,
  TRACING_HEADING,
  TRACING_TEXT,
  VIEWS_LABEL,
  VIEW_LADDER,
  VIEW_LIST,
  drawnDifferenceText,
  traceReadoutText,
} from '../copy';
import type { RevealClock } from '../hooks/use-reveal-clock';
import { useWideLayout } from '../hooks/use-wide-layout';
import { defaultFocusLine } from '../ladder/focus';
import { AmidaFrame } from './AmidaFrame';
import { Board } from './Board';
import { ResultActionsGhost, ResultExport, ResultTakeaway } from './ResultExport';
import { ResultTable } from './ResultTable';

export interface RevealedPanelProps {
  readonly round: RoundView;
  readonly selfId: string | null;
  /** 選ぶ段で自分が押した列（押した順）。くじの割り振りだけで持った列は含まない */
  readonly pressedLines?: readonly number[];
  readonly clock: RevealClock;
  readonly reducedMotion: boolean;
  readonly canOperate: boolean;
  readonly takeaway?: TakeawayPort | undefined;
  onSwap(a: number, b: number): void;
  onReset(): void;
}

type View = 'ladder' | 'list';

const VIEWS: readonly { readonly key: View; readonly label: string }[] = [
  { key: 'ladder', label: VIEW_LADDER },
  { key: 'list', label: VIEW_LIST },
];

export function RevealedPanel({ round, selfId, pressedLines = [], clock, reducedMotion, canOperate, takeaway, onSwap, onReset }: RevealedPanelProps) {
  const ids = useId();
  const headingId = `${ids}-h`;
  const stageId = `${ids}-stage`;
  const tabId = (key: View): string => `${ids}-tab-${key}`;
  const result = round.result;
  const rows = resultRows(round);
  const done = clock.done;

  const wide = useWideLayout();
  const [view, setView] = useState<View>('ladder');
  // 追う 1 本・最初に選んでおく列: 自分で押した列（最後に押したもの）・無ければ自分の最初の列
  const [selected, setSelected] = useState<number | null>(() => defaultFocusLine(round.lines, selfId, pressedLines));
  const [message, setMessage] = useState('');
  const announce = useCallback((text: string): void => setMessage(text), []);

  if (result === undefined) return null;

  const destinationsOf = (index: number | undefined): string => (index === undefined ? NO_DUTY_LABEL : (round.destinations[index] ?? NO_DUTY_LABEL));
  // 伏せる回は結果の段で初めて出す。伏せない回は選ぶ段から出ていて、たどる間も出したまま（#784）
  const bottoms = done || !round.hidden ? result.slots.map((destination) => round.destinations[destination] ?? null) : null;
  const nameOf = (id: string | null): string => (id === null ? '' : (round.members.find((member) => member.id === id)?.name ?? ''));

  const traceReadout = (): string => {
    if (selected === null) return TRACE_PROMPT;
    const destination = result.permutation[selected]!;
    const base = traceReadoutText(nameOf(round.lines[selected]?.owner ?? null), selected + 1, destinationsOf(destination));
    const drawn = result.drawnOwners[destination];
    const now = result.owners[destination];
    return drawn !== undefined && now !== undefined && drawn !== now && round.lines[selected]?.owner === drawn
      ? `${base} ${drawnDifferenceText(nameOf(drawn), destinationsOf(destination), nameOf(now))}`
      : base;
  };

  const onTabKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const next: View = view === 'ladder' ? 'list' : 'ladder';
    setView(next);
    setMessage('');
    document.getElementById(tabId(next))?.focus();
  };

  const tools = (
    <>
      {done && (
        <div className="amida-views" role="tablist" aria-label={VIEWS_LABEL} onKeyDown={onTabKeyDown}>
          {VIEWS.map(({ key, label }) => (
            <button
              key={key}
              id={tabId(key)}
              type="button"
              role="tab"
              className="amida-view"
              aria-selected={view === key}
              aria-controls={stageId}
              tabIndex={view === key ? 0 : -1}
              onClick={() => {
                setView(key);
                setMessage('');
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <button type="button" className="ui-button ui-button--quiet ui-button--sm" disabled={!canOperate || !done} onClick={onReset}>
        {RESET_BUTTON}
      </button>
    </>
  );

  // 一覧の説明は、一覧の中でなく下の知らせに 1 行で出す（札に高さを返す。ドラッグ・Esc の補足は表の見えない説明が持つ）
  const defaultReadout = !done ? TRACING_TEXT : view === 'list' ? SWAP_HINT : traceReadout();
  // 説明の文（一覧の使い方・道を選ぶ促し）は本文の太さ・大きさ。結果の宣言（誰がどれか）だけが太く大きい
  const hint = done && (view === 'list' || (message === '' && selected === null));

  // 持ち帰りの帯: 広い幅は枠の下の帯の中、狭い幅は枠の下（設計 §9.2）
  const takeawayBand = <ResultTakeaway rows={rows} seq={round.seq} ready={done} takeaway={takeaway} />;

  return (
    <div className="amida-revealed">
      <AmidaFrame
        step={done ? 'result' : 'tracing'}
        heading={done ? REVEALED_HEADING : TRACING_HEADING}
        headingId={headingId}
        tools={tools}
        stageId={stageId}
        stageRole={done ? 'tabpanel' : undefined}
        stageLabelledBy={tabId(view)}
        readout={done && message !== '' ? message : defaultReadout}
        readoutTone={hint ? 'hint' : undefined}
        actions={<ResultExport rows={rows} seq={round.seq} ready={done} onStatus={announce} />}
        actionsGhost={<ResultActionsGhost />}
        stripExtra={wide ? takeawayBand : undefined}
      >
        {done && view === 'list' ? (
          <ResultTable rows={rows} canOperate={canOperate && clock.settled} onSwap={onSwap} onAnnounce={announce} />
        ) : (
          <Board
            round={round}
            mode={done ? 'result' : 'tracing'}
            selfId={selfId}
            selectedLine={selected}
            onSelect={(line) => {
              setSelected(line);
              setMessage('');
            }}
            canPress={() => false}
            onPress={() => undefined}
            animate={!reducedMotion && !done}
            initialElapsedMs={clock.initialElapsedMs}
            bottoms={bottoms}
          />
        )}
      </AmidaFrame>
      {!wide && takeawayBand}
    </div>
  );
}
