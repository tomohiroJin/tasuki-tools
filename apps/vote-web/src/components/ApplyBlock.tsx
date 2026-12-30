/**
 * 開票の「この順をお題の一覧に戻す」と、戻した結果（#423）。ほかの人が戻しても同じ表示になる。
 *
 * - 一覧に無くて入れなかった候補は名前で伝える。1 つも結べなければ「この順にしました」と言わない
 * - 結果と行き先の場所は、戻す前から取る（戻した後に下の並びや操作が動かない）。大きさは、見えない写し（いちばん長くなる形）が持つ
 */
import type { PollView } from '@tasuki/vote-core';
import {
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
  // いちばん長くなるのは、1 つだけ結べて、残り（長い名前から）が入らない時
  const longest = [...poll.options].sort((a, b) => b.length - a.length).slice(0, poll.options.length - 1);
  const link = (href: string, label: string, shown: boolean) => (
    <a className="ui-button ui-button--quiet" href={href} data-hidden={shown ? undefined : ''}>
      {label}
    </a>
  );

  return (
    <div className="vote-apply">
      {/* 送れない間も `disabled` にしない（フォーカスを保つ） */}
      <button type="button" className="ui-button ui-button--secondary" aria-disabled={!apply.enabled} onClick={() => apply.enabled && apply.run()}>
        {APPLY_BUTTON}
      </button>
      <div className="vote-apply-slot">
        <div className="vote-apply-text">
          <div className="vote-apply-result">
            <div role="status" className="vote-apply-status">
              <p key={apply.reply} className="vote-hint" data-done={applied ? '' : undefined}>
                {none ? APPLY_NONE : applied ? APPLY_DONE : APPLY_NOTE}
              </p>
              {ordered && skipped.length > 0 && <p className="vote-hint vote-apply-skipped">{skippedNotice(skipped.map((index) => poll.options[index] ?? ''))}</p>}
            </div>
            {ordered && <p className="vote-hint">{APPLY_AGAIN}</p>}
          </div>
          {/* 字は CSS が描く（文字ノードにすると、同じ文が画面に 2 つあることになる） */}
          <div className="vote-apply-sizer" aria-hidden="true">
            {[APPLY_DONE, skippedNotice(longest), APPLY_AGAIN].map((text, i) => (
              <p key={i} className="vote-hint" data-text={text} />
            ))}
          </div>
        </div>
        {link(apply.topicHref, APPLY_TOPIC_LINK, applied)}
        {link(apply.agendaHref, APPLY_AGENDA_LINK, ordered)}
      </div>
    </div>
  );
}
