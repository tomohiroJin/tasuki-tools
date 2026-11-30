/**
 * いまやっていること（#476・FR-1・FR-3・FR-21・FR-23）。
 *
 * 計測中は作業名・経過・［休憩にする］［止める］。止まっているときは状態の 1 行（記録が空なら使い方の 1 行も）。
 * **開始のボタンはここに置かない**（「切り替える」の欄の主のボタンが開始を兼ねる。開始は画面に 1 つ）。
 * 取り消しは、写しに `undo` がある間、残り秒つきで全員に出す。
 * **高さは状態で変えない**（#706）。見えない場所取り（`.track-now-ghosts`・取り消しの行の `.track-ghost-undo`）を実物と同じ場所に重ね、
 * 計測中の形の高さを常に取る。下の「切り替える」の欄の位置が、開始・休憩・止める・取り消しの出入りで動かない。
 * 経過は live region にしない（毎秒読ませない。読み上げは画面の隠れた領域が受け持つ）。
 */
import { useId } from 'react';
import { durationOf, runningSegmentOf, type TrackView, type UndoKind } from '@tasuki/track-core';
import {
  BREAK_BUTTON,
  ELAPSED_LABEL,
  INTRO_TEXT,
  NOW_HEADING,
  NOW_IDLE,
  STOP_BUTTON,
  UNDO_BUTTON,
  UNDO_NOTE_AWAY,
  UNDO_NOTE_CLEAR,
  UNDO_NOTE_START,
  UNDO_NOTE_STOP,
  undoRemaining,
} from '../copy';
import { formatElapsed, isUnnamed, nameOf } from '../track-view';

const UNDO_NOTES: Record<UndoKind, string> = { start: UNDO_NOTE_START, stop: UNDO_NOTE_STOP, clear: UNDO_NOTE_CLEAR, away: UNDO_NOTE_AWAY };

interface Props {
  view: TrackView;
  nowMs: number;
  /** 取り消しの残り秒（出さないときは null） */
  undoSeconds: number | null;
  canOperate: boolean;
  onStop: () => void;
  onBreak: () => void;
  onUndo: (rev: number) => void;
}

/**
 * 場所取りの字。**字は CSS の `content`（`data-ghost`）で出す**（DOM に文を置かない＝読み上げ・文言の検索に出ない。
 * 実物と同じ字・同じ折り返しで高さだけを取る）。
 * **本物を指す名前（`.track-now-name`・`.track-digits`・`.track-undo`・`.ui-button` ほか）を場所取りに付けない**
 * （E2E・試験が本物を数える・引くので、場所取りが当たると壊れる）。寸法は CSS で本物と同じ宣言を共有する。
 */
function Ghost({ as: Tag, className, text }: { as: 'p' | 'span'; className: string; text: string }) {
  return <Tag className={`${className} track-ghost`} data-ghost={text} />;
}

export function NowPanel({ view, nowMs, undoSeconds, canOperate, onStop, onBreak, onUndo }: Props) {
  const headingId = useId();
  const running = runningSegmentOf(view);
  const undo = undoSeconds === null ? null : view.undo;
  return (
    <section className="track-now ui-panel ui-stack" aria-labelledby={headingId}>
      <h2 id={headingId}>{NOW_HEADING}</h2>
      {/* 状態（止まっている・計測中・休憩中・記録が空）で高さを変えない（#706）。
          実物と同じ格子の同じ場所に、見えない場所取りを重ねる。高さは、計測中の形と「止まっている形＋使い方」の高いほう */}
      <div className="track-now-body">
        <div className="track-now-ghosts" aria-hidden="true" inert>
          <div className="ui-stack">
            <Ghost as="p" className="track-ghost-name" text="　" />
            <p className="track-ghost-elapsed">
              <Ghost as="span" className="track-ghost-digits" text="0:00:00" />
            </p>
            <div className="track-ghost-actions">
              <Ghost as="span" className="track-ghost-button" text={BREAK_BUTTON} />
              <Ghost as="span" className="track-ghost-button" text={STOP_BUTTON} />
            </div>
          </div>
          <div className="ui-stack">
            <Ghost as="p" className="track-ghost-idle" text={NOW_IDLE} />
            <Ghost as="p" className="track-ghost-intro" text={INTRO_TEXT} />
          </div>
        </div>
        {running === null ? (
          <div className="ui-stack">
            <p className="track-now-idle">{NOW_IDLE}</p>
            {view.segments.length === 0 && <p className="ui-note track-intro">{INTRO_TEXT}</p>}
          </div>
        ) : (
          <div className="ui-stack">
            <p className={isUnnamed(running) ? 'track-now-name track-name--unnamed' : 'track-now-name'} title={nameOf(running)}>
              {nameOf(running)}
            </p>
            <p className="track-now-elapsed">
              <span className="ui-visually-hidden">{ELAPSED_LABEL} </span>
              <span className="track-digits">{formatElapsed(durationOf(running, nowMs))}</span>
            </p>
            <div className="track-now-actions">
              {running.kind !== 'break' && (
                <button type="button" className="ui-button ui-button--secondary" disabled={!canOperate} onClick={onBreak}>
                  {BREAK_BUTTON}
                </button>
              )}
              <button type="button" className="ui-button" disabled={!canOperate} onClick={onStop}>
                {STOP_BUTTON}
              </button>
            </div>
          </div>
        )}
      </div>
      {/* 取り消しの行: 場所取りを常に置き、出るときは同じ場所に本物を重ねる。文は全部を同じ格子に重ねる（字数で選ばない）。
          本物のほうが低くても、出入りで欄の高さが変わらない */}
      <div className="track-undo-slot">
        <p className="track-ghost-undo" aria-hidden="true" inert>
          <span className="track-ghost-undo-notes">
            {Object.values(UNDO_NOTES).map((note) => (
              <Ghost key={note} as="span" className="track-ghost-undo-note" text={note} />
            ))}
          </span>
          <Ghost as="span" className="track-ghost-button track-ghost-button--sm" text={UNDO_BUTTON} />
          <Ghost as="span" className="track-ghost-undo-remaining" text={undoRemaining(99)} />
        </p>
        {undo !== null && undoSeconds !== null && (
          <p className="track-undo">
            <span className="track-undo-note">{UNDO_NOTES[undo.kind]}</span>
            <button type="button" className="ui-button ui-button--secondary ui-button--sm" disabled={!canOperate} onClick={() => onUndo(undo.rev)}>
              {UNDO_BUTTON}
            </button>
            <span className="track-undo-remaining">{undoRemaining(undoSeconds)}</span>
          </p>
        )}
      </div>
    </section>
  );
}
