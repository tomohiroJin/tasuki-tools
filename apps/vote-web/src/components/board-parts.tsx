/**
 * 得票板の共通の部品（#765）。作る・投票中・開票の 3 段階が**同じ位置・同じ形**で使う。
 * 段階の間で見る場所が変わらないことが、高さが動かないことの土台になる（`docs/superpowers/specs/2026-12-09-vote-redesign-design.md`）。
 */
import type { CSSProperties, Ref } from 'react';
import type { PollView } from '@tasuki/vote-core';
import { KIND_LABEL, NO_QUESTION_TAG, STAGE_CLOSED, STAGE_OPEN, VISIBILITY_LABEL, startedByText } from '../copy';
import { pollHeading } from '../vote-view';
import { templateOf } from '../templates';
import { Thumb } from './marks';

/** 板の上部。段階の札・始めた人・型と見え方の札・見出し（問い。空なら見出しを作る）。見出しは区画の名前になる */
export function PollHead({ poll, live, headingId, headingRef }: { poll: PollView; live: boolean; headingId: string; headingRef?: Ref<HTMLHeadingElement> | undefined }) {
  const { text, questionless } = pollHeading(poll);
  return (
    <div className="vote-head">
      <p className="vote-stagebar">
        <span className="vote-pill" data-live={live ? 'true' : 'false'}>
          {live ? STAGE_OPEN : STAGE_CLOSED}
        </span>
        <span>{startedByText(poll.openedByName)}</span>
        <span className="vote-tag">{KIND_LABEL[poll.multiple ? 'multiple' : 'single']}</span>
        <span className="vote-tag">{VISIBILITY_LABEL[poll.visibility]}</span>
      </p>
      <div className="vote-title">
        <h2 id={headingId} ref={headingRef} tabIndex={-1} className="vote-question" data-empty={questionless ? 'true' : 'false'}>
          {text}
        </h2>
        {questionless && <span className="vote-tag">{NO_QUESTION_TAG}</span>}
      </div>
    </div>
  );
}

/** 候補の字。ひな形（いいね／いまいち）と同じ並びのときだけ、親指の絵を前に添える */
export function OptionText({ poll, index }: { poll: Pick<PollView, 'options'>; index: number }) {
  const template = templateOf(poll.options);
  return (
    <>
      {template?.thumbs === true && <Thumb down={index === 1} />}
      {poll.options[index]}
    </>
  );
}

/** 入れた人の数だけ灯る目盛り（飾り。数は字で出す） */
export function Meter({ total, voted }: { total: number; voted: number }) {
  return (
    <div className="vote-meter" aria-hidden="true" style={{ '--vote-total': Math.max(1, total) } as CSSProperties}>
      {Array.from({ length: total }, (_, i) => (
        <i key={i} data-on={i < voted ? 'true' : 'false'} />
      ))}
    </div>
  );
}

/** 行の頭の A〜J（飾り） */
export const indexLetter = (i: number): string => String.fromCharCode(65 + i);
