/**
 * 開票の「この順をお題の一覧に戻す」と、戻した結果（#423）。ほかの人が戻しても同じ表示になる。
 *
 * - **戻しても高さが変わらない**（「戻す」と「新しく始める」が、押した人以外の画面でも動かない）。
 *   出し得る形の大きさを、見えない写しが先に持つ
 * - 入れなかった候補は、件数を先に書いた折り返さない 1 行にする（はみ出しは「…」。字は読み上げに全部届く）。
 *   その時は「もう一度戻すと…」の代わりに出す（段を増やさない）。1 つも結べなければ「この順にしました」と言わない
 */
import { useLayoutEffect, useRef } from 'react';
import type { PollView } from '@tasuki/vote-core';
import {
  APPLY_ADD_LINK,
  APPLY_AGAIN,
  APPLY_AGENDA_LINK,
  APPLY_BUTTON,
  APPLY_DONE,
  APPLY_NONE,
  APPLY_NOTE,
  APPLY_TOPIC_LINK,
} from '../copy';
import { skippedNotice } from '../vote-view';

export interface ApplyOrder {
  /** 押して送れるか（切断中と返事待ちは偽） */
  readonly enabled: boolean;
  /** 自分の返事を受けた回数（知らせを作り直す） */
  readonly reply: number;
  readonly topicHref: string;
  readonly agendaHref: string;
  readonly run: () => void;
}

export function ApplyBlock({ poll, apply }: { poll: PollView; apply: ApplyOrder }) {
  const applied = poll.applied === true;
  const skipped = applied ? (poll.skipped ?? []) : [];
  const none = applied && skipped.length === poll.options.length;
  const ordered = applied && !none;
  const left = ordered && skipped.length > 0;
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  // ほかの人の操作で、フォーカスのある行き先が隠れる（隠れた要素のフォーカスは body に落ちる）。中にいた時だけ「戻す」へ移す
  useLayoutEffect(() => {
    const focused = document.activeElement;
    if (focused?.parentElement === rootRef.current && focused?.hasAttribute('data-hidden')) buttonRef.current?.focus({ preventScroll: true });
  }, [applied, ordered]);
  const link = (href: string, label: string, shown: boolean) => (
    <a className="ui-button ui-button--quiet" href={href} data-hidden={shown ? undefined : ''}>
      {label}
    </a>
  );

  return (
    <div ref={rootRef} className="vote-apply">
      {/* 送れない間も `disabled` にしない（フォーカスを保つ） */}
      <button ref={buttonRef} type="button" className="ui-button ui-button--secondary" aria-disabled={!apply.enabled} onClick={() => apply.enabled && apply.run()}>
        {APPLY_BUTTON}
      </button>
      <div className="vote-apply-text">
        <div className="vote-apply-result">
          <div role="status" className="vote-apply-status">
            <p key={apply.reply} className="vote-hint" data-done={applied ? '' : undefined}>
              {none ? APPLY_NONE : applied ? APPLY_DONE : APPLY_NOTE}
            </p>
            {left && <p className="vote-hint vote-apply-skipped">{skippedNotice(skipped.map((index) => poll.options[index] ?? ''))}</p>}
          </div>
          {ordered && !left && <p className="vote-hint">{APPLY_AGAIN}</p>}
        </div>
        {/* 字は CSS が描く（文字ノードにすると、同じ文が画面に 2 つあることになる） */}
        <div className="vote-apply-sizer" aria-hidden="true">
          <div>
            <p className="vote-hint" data-text={APPLY_NOTE} />
          </div>
          <div>
            <p className="vote-hint" data-text={APPLY_DONE} />
            <p className="vote-hint" data-text={APPLY_AGAIN} />
          </div>
          <div>
            <p className="vote-hint" data-text={APPLY_NONE} />
          </div>
          <div>
            <p className="vote-hint" data-text={APPLY_DONE} />
            {/* 1 行で切るので、字はどれでも同じ高さ */}
            <p className="vote-hint vote-apply-skipped" data-text={skippedNotice(['あ'])} />
          </div>
        </div>
      </div>
      {link(apply.topicHref, left ? APPLY_ADD_LINK : APPLY_TOPIC_LINK, applied)}
      {link(apply.agendaHref, APPLY_AGENDA_LINK, ordered)}
    </div>
  );
}
