/**
 * 脇の「開票する」（#974）。入れていない人がいる（自分の選びが票になっていない場合を含む）ときは、押してもすぐには開票せず、
 * その場で確かめる。開票はだれでも押せる決め（ADR 0041）はそのままで、確かめを 1 回挟むだけ。
 *
 * - 確かめの文は今の写しから作る。確かめている間に人数が変わっても閉じない（全員が入れたら「全員が入れました」）
 * - 元のボタンがあった場所は、見えない写し（`vote-close-sizer`）と文が持つ。二度押しの 2 回目は操作に当たらない。
 *   画面が送られてずれた場合のために、開いた直後の指の押下は「開票する」として受け付けない
 * - 文の高さは、いちばん長い文の写し（data-reserve）で先に取る。文が替わっても「やめる」「開票する」は動かない
 */
import { useRef } from 'react';
import type { PollView } from '@tasuki/vote-core';
import { useInlineConfirm } from '@tasuki/web-kit/room';
import { CLOSE_CONFIRM_NO, CLOSE_POLL_BUTTON, closeConfirmText } from '../copy';
import { GUARD_MS } from './OpenForm';

interface Props {
  poll: PollView;
  you: string;
  /** 手元の選びが票になっていない（`uncastSelection`） */
  uncast: boolean;
  disabled: boolean;
  onClose: () => void;
}

export function CloseControl({ poll, you, uncast, disabled, onClose }: Props) {
  const confirm = useInlineConfirm();
  const openedAt = useRef(0);
  const missing = poll.voterCount - poll.votedCount;
  // 自分が 1 回も入れていなければ、人数には自分が入っている。「ほかに N 人」からは除く
  const selfMissing = poll.yourChoices === null && poll.voters.some((voter) => voter.id === you);

  if (!confirm.asking) {
    return (
      <button
        ref={confirm.openRef}
        type="button"
        className="ui-button ui-button--secondary"
        disabled={disabled}
        onClick={() => {
          if (missing === 0 && !uncast) {
            onClose();
            return;
          }
          openedAt.current = performance.now();
          confirm.open();
        }}
      >
        {CLOSE_POLL_BUTTON}
      </button>
    );
  }
  return (
    <div className="vote-close-confirm" role="group" aria-labelledby={confirm.textId}>
      <div className="vote-close-head">
        <span className="ui-button ui-button--secondary vote-close-sizer" aria-hidden="true">
          {CLOSE_POLL_BUTTON}
        </span>
        <p className="vote-close-text" data-reserve={closeConfirmText(true, poll.voterCount)}>
          <span id={confirm.textId}>{closeConfirmText(uncast, uncast && selfMissing ? missing - 1 : missing)}</span>
        </p>
      </div>
      <div className="vote-close-actions">
        <button ref={confirm.noRef} type="button" className="ui-button ui-button--secondary" onClick={confirm.cancel}>
          {CLOSE_CONFIRM_NO}
        </button>
        <button
          type="button"
          className="ui-button ui-button--secondary"
          disabled={disabled}
          onClick={(e) => {
            // 鍵盤の押下（detail 0）は、フォーカスが「やめる」にあるので通す
            if (e.detail > 0 && performance.now() - openedAt.current < GUARD_MS) return;
            onClose();
          }}
        >
          {CLOSE_POLL_BUTTON}
        </button>
      </div>
    </div>
  );
}
