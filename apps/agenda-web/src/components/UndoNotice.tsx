/**
 * 直前の進みの取り消し（#771）。「次へ」（自動で次へ・終了を含む）の直後の短い間だけ、何が起きたかと「取り消す」を出す。
 * 取り消した直後は、取り消したと数秒知らせる。どちらも全員の画面に出る（取り消せる間かは、サーバーが写しに載せる `undo`）。
 *
 * 取り消す対象は押した瞬間に写しが運ぶ `undo.toId`（進んだ先のステップ。終了は null）と `undo.seq`（その進みの通番）を載せる。
 * 古い画面・2 人目の押下はサーバーが捨てる（「次へ」の `stepId` と同じ仕組み）。
 * 読み上げは領域（`agenda-live`）が 1 つ持つので、ここでは役割（role）を持たない。
 */
import type { UndoView } from '@tasuki/agenda-core';
import { ADVANCED_NOTICE, FINISHED_NOTICE, UNDONE_NOTICE, UNDO_BUTTON, backedNotice } from '../copy';

interface Props {
  /** 取り消せる進み（無ければ null） */
  undo: UndoView | null;
  /** 取り消したと知らせる間だけ true */
  undone: boolean;
  /** 済んだステップへ戻ったと知らせている間、戻り先の名前（#771 の 2 切れ目。取り消しではないので、取り消したとは言わない）。無ければ省く */
  returnedTo?: string | null;
  canOperate: boolean;
  onUndo: (toId: string | null, seq: number) => void;
  /**
   * 渡すと「取り消す」のボタンの代わりに、この文（キーの案内）を添える（映す表示はキーで操作する場で、ボタンを置かない。#771 の 3 切れ目）。
   * 取り消した知らせ・戻った知らせは、手元の画面と同じ
   */
  keyHint?: string;
}

export function UndoNotice({ undo, undone, returnedTo = null, canOperate, onUndo, keyHint }: Props) {
  if (undo !== null) {
    return (
      <div className="run-undo">
        {/* 案内（キー）は先頭に置く（映す表示は 1 行で、はみ出すと後ろから省略されるため、大事な語を先に出す）。切断中は ← が効かないので、案内も出さない */}
        {keyHint !== undefined && canOperate && <p className="run-undo-text run-undo-key">{keyHint}</p>}
        <p className="run-undo-text">{undo.toId === null ? FINISHED_NOTICE : ADVANCED_NOTICE}</p>
        {keyHint === undefined && (
          <button type="button" className="ui-button ui-button--secondary ui-button--sm run-undo-button" disabled={!canOperate} onClick={() => onUndo(undo.toId, undo.seq)}>
            {UNDO_BUTTON}
          </button>
        )}
      </div>
    );
  }
  if (returnedTo !== null) {
    return (
      <div className="run-undo">
        <p className="run-undo-text">{backedNotice(returnedTo)}</p>
      </div>
    );
  }
  if (undone) {
    return (
      <div className="run-undo">
        <p className="run-undo-text">{UNDONE_NOTICE}</p>
      </div>
    );
  }
  return null;
}
