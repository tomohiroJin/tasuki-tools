/**
 * 済んだステップへ戻る確認（#771 の 2 切れ目）。「最初から」（`ResetControl`）と同じ形で、確認を開いたら安全な側（やめる）に
 * フォーカスを置き、閉じたら押した行のボタンへ返す。確認の文に「後ろのステップの所要は消えます」を含める。
 *
 * 行の並びの途中に確認を差し込むので、尋ねている行の ID は呼ぶ側（進行表・終了の一覧）が持つ（`useBackAsking`）。
 * 押した瞬間に写しが運ぶ `advanceSeq` を載せる（古い画面・2 人目の押下はサーバーが捨てる）。
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { AgendaView } from '@tasuki/agenda-core';
import { BACK_CONFIRM_NO, BACK_CONFIRM_YES, backConfirmText } from '../copy';

/** 戻るボタンの目印（確認を閉じたときにフォーカスを返す先） */
export const BACK_BUTTON_ATTR = 'data-back-button';

/** 戻れる行か（所要が確定し、飛ばしておらず、いまのステップでない） */
export const isBackable = (view: AgendaView, id: string): boolean => {
  const step = view.steps.find((x) => x.id === id);
  return step !== undefined && !step.skipped && step.spentMs !== null && view.currentId !== id;
};

export interface BackAsking {
  /** いま尋ねている行（無ければ null） */
  readonly askingId: string | null;
  ask(id: string): void;
  cancel(): void;
  /** 確認の「戻る」。尋ねている行へ戻す */
  confirm(): void;
}

/**
 * 戻る確認の状態。`onBack` には尋ねていた行の ID を渡す。
 * 尋ねている間に、進みの通番が変わったとき・その行が済んだ行でなくなったとき（別の人が戻した・進めたとき）は確認を下ろす
 * （残すと、その行が後でもう一度済んだときに確認が出直してフォーカスを奪う）。
 */
export function useBackAsking(onBack: (toId: string) => void, seq: number, askable: (id: string) => boolean): BackAsking {
  const [asked, setAsked] = useState<{ id: string; seq: number } | null>(null);
  const askingId = asked !== null && asked.seq === seq && askable(asked.id) ? asked.id : null;
  const stale = asked !== null && askingId === null;
  useEffect(() => {
    if (stale) setAsked(null);
  }, [stale]);
  const setAskingId = useCallback((id: string | null): void => setAsked(id === null ? null : { id, seq }), [seq]);
  /** 閉じた後にフォーカスを返す行 */
  const [returnId, setReturnId] = useState<string | null>(null);
  useEffect(() => {
    if (askingId !== null || returnId === null) return;
    document.querySelector<HTMLElement>(`[${BACK_BUTTON_ATTR}="${CSS.escape(returnId)}"]`)?.focus();
    setReturnId(null);
  }, [askingId, returnId]);
  const ask = useCallback((id: string) => setAskingId(id), [setAskingId]);
  const cancel = useCallback(() => {
    setReturnId(askingId);
    setAskingId(null);
  }, [askingId, setAskingId]);
  const confirm = useCallback(() => {
    if (askingId !== null) onBack(askingId);
    setAskingId(null);
  }, [askingId, onBack, setAskingId]);
  return { askingId, ask, cancel, confirm };
}

interface Props {
  /** 戻り先のステップの名前（利用者の入力） */
  name: string;
  canOperate: boolean;
  onYes: () => void;
  onNo: () => void;
}

export function BackConfirm({ name, canOperate, onYes, onNo }: Props) {
  const noRef = useRef<HTMLButtonElement>(null);
  const textId = useId();
  useEffect(() => {
    noRef.current?.focus();
  }, []);
  return (
    <div className="reset-confirm back-confirm" role="group" aria-labelledby={textId}>
      <p id={textId} className="reset-confirm-text">
        {backConfirmText(name)}
      </p>
      <div className="reset-confirm-actions">
        <button ref={noRef} type="button" className="ui-button ui-button--secondary ui-button--sm" onClick={onNo}>
          {BACK_CONFIRM_NO}
        </button>
        <button type="button" className="ui-button ui-button--danger ui-button--sm" disabled={!canOperate} onClick={onYes}>
          {BACK_CONFIRM_YES}
        </button>
      </div>
    </div>
  );
}
