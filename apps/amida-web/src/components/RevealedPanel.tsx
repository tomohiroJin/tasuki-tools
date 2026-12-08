/**
 * 開いた画面（#735・設計 §4.4〜§4.6）。あみだの図・結果の表・持ち出し・やり直す。
 *
 * - **演出（`durationMs`）が終わるまで結果の表を出さない。** 動きを減らす設定では演出を省き、直ちに表を出す（`useRevealClock`）
 * - 持ち出しは演出が終わるまで押せない
 * - 入れ替えは演出が終わった後だけ（サーバーも `AMIDA_STILL_REVEALING` で拒む）
 */
import { resultRows, type RoundView } from '@tasuki/amida-core';
import type { TakeawayPort } from '@tasuki/web-kit/room';
import { RESET_BUTTON, REVEALED_HEADING, TRACING_TEXT, startedByText } from '../copy';
import type { RevealClock } from '../hooks/use-reveal-clock';
import { LadderView } from './LadderView';
import { ResultExport } from './ResultExport';
import { ResultTable } from './ResultTable';

export interface RevealedPanelProps {
  readonly round: RoundView;
  readonly clock: RevealClock;
  readonly reducedMotion: boolean;
  readonly canOperate: boolean;
  readonly takeaway?: TakeawayPort | undefined;
  onSwap(a: number, b: number): void;
  onReset(): void;
}

export function RevealedPanel({ round, clock, reducedMotion, canOperate, takeaway, onSwap, onReset }: RevealedPanelProps) {
  const rows = resultRows(round);
  const showResult = clock.done;
  return (
    <section className="ui-panel ui-stack amida-revealed" aria-labelledby="amida-revealed-heading">
      <div className="ui-section-head">
        <h2 id="amida-revealed-heading">{REVEALED_HEADING}</h2>
        <button type="button" className="ui-button ui-button--secondary ui-button--sm" disabled={!canOperate} onClick={onReset}>
          {RESET_BUTTON}
        </button>
      </div>
      <p className="ui-note">{startedByText(round.seq, round.startedBy.name)}</p>
      <LadderView round={round} animate={!reducedMotion && !clock.done} initialElapsedMs={clock.initialElapsedMs} />
      {showResult ? (
        <ResultTable rows={rows} canOperate={canOperate && clock.settled} onSwap={onSwap} />
      ) : (
        <p className="ui-note amida-notice" role="status">
          {TRACING_TEXT}
        </p>
      )}
      <ResultExport rows={rows} seq={round.seq} ready={clock.done} takeaway={takeaway} />
    </section>
  );
}
