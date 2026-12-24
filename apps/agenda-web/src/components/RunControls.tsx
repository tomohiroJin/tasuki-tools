/**
 * 手元の固定帯（#429 spec §7.5）。主の操作「次へ」を大きく、隣に一時停止／再開、上の段に「このステップに +1 / +3 / +5 分」。
 * **「スキップ」はここに置かない**（押し間違いを防ぐ。進行表のまだのステップの行にだけ置く）。
 *
 * 「次へ」と延長は**押した瞬間のいまのステップの ID** を載せる（spec §4.6。古い画面の押下はサーバーが捨てる）。
 */
import { useRef } from 'react';
import { useMeasuredBlockSize } from '../hooks/use-measured-block-size';
import { EXTEND_MINUTES, type AgendaView, type ExtendMinutes } from '@tasuki/agenda-core';
import { UndoNotice } from './UndoNotice';
import { EXTEND_LABEL, NEXT_BUTTON, PAUSE_BUTTON, RESUME_BUTTON, extendButton } from '../copy';

interface Props {
  view: AgendaView;
  canOperate: boolean;
  /** `seq` は押した時点の進みの通番（#833）。取り消しの後の古い画面の押下をサーバーが捨てる */
  onNext: (stepId: string, seq: number) => void;
  onPause: () => void;
  onResume: () => void;
  onExtend: (stepId: string, minutes: ExtendMinutes) => void;
  /** 直前の進みの取り消し（#771）。取り消せる間と取り消した直後の知らせを、帯の最上段に出す */
  onUndo: (toId: string | null, seq: number) => void;
  undone: boolean;
  /** 済んだステップへ戻ったと知らせている間、戻り先の名前（#771 の 2 切れ目） */
  returnedTo: string | null;
}

export function RunControls({ view, canOperate, onNext, onPause, onResume, onExtend, onUndo, undone, returnedTo }: Props) {
  const currentId = view.currentId;
  const disabled = !canOperate || currentId === null;
  const paused = view.phase === 'paused';
  // 帯の実際の高さを測って `--run-controls-height` へ入れる（run.css の既定値は JS が動く前のもの）
  const barRef = useRef<HTMLDivElement>(null);
  useMeasuredBlockSize(barRef, '--run-controls-height');
  return (
    <div ref={barRef} className="run-controls">
      <UndoNotice undo={view.undo} undone={undone} returnedTo={returnedTo} canOperate={canOperate} onUndo={onUndo} />
      <div className="run-extend" role="group" aria-label={EXTEND_LABEL}>
        <span className="run-extend-label" aria-hidden="true">
          {EXTEND_LABEL}
        </span>
        {EXTEND_MINUTES.map((m) => (
          <button
            key={m}
            type="button"
            className="ui-button ui-button--secondary ui-button--sm run-extend-button"
            disabled={disabled}
            onClick={() => currentId !== null && onExtend(currentId, m)}
          >
            {extendButton(m)}
          </button>
        ))}
      </div>
      <div className="run-main">
        <button type="button" className="ui-button ui-button--secondary run-pause" disabled={disabled} onClick={paused ? onResume : onPause}>
          {paused ? RESUME_BUTTON : PAUSE_BUTTON}
        </button>
        <button type="button" className="ui-button ui-button--lg run-next" disabled={disabled} onClick={() => currentId !== null && onNext(currentId, view.advanceSeq)}>
          {NEXT_BUTTON}
        </button>
      </div>
    </div>
  );
}
