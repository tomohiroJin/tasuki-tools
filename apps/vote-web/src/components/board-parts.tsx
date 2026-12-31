/**
 * 得票板の共通の部品（#765）。作る・投票中・開票の 3 段階が**同じ位置・同じ形**で使う。
 * 段階の間で見る場所が変わらないことが、高さが動かないことの土台になる（`docs/superpowers/specs/2026-12-09-vote-redesign-design.md`）。
 */
import type { CSSProperties, Ref } from 'react';
import type { PollView } from '@tasuki/vote-core';
import { KIND_LABEL, NO_QUESTION_TAG, STAGE_CLOSED, STAGE_OPEN, VISIBILITY_LABEL, dotsSummary, headcountOf, startedByText } from '../copy';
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
        {/* 型と見え方の札は、狭い幅では次の行にまとめる（段階の札の字の長さで、札の行の数が変わらないように） */}
        <span className="vote-tags">
          <span className="vote-tag">{poll.dots === undefined ? KIND_LABEL[poll.multiple ? 'multiple' : 'single'] : dotsSummary(poll.dots)}</span>
          <span className="vote-tag">{VISIBILITY_LABEL[poll.visibility]}</span>
        </span>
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

/**
 * 脇の人数。**人数を主役**（大きな数字）にし、総数は小さく添える（投票中も開票の後も同じ位置・同じ形）。
 * 読み上げは文（`sentence`。例「2 人中 1 人が入れました」）を見えない字で別に置き、見える側は飾りにする（数が二重に読まれない）。
 * 名前は出さない（匿名の約束。在席の並びは `VoterList` が別に持つ）。
 */
export function Headcount({ voted, total, sentence, sentenceClass, note }: { voted: number; total: number; sentence: string; sentenceClass: string; note?: string | undefined }) {
  return (
    <>
      <p className={`ui-visually-hidden ${sentenceClass}`}>{sentence}</p>
      {/* 補助の一言（例「あと 1 人」）は人数と同じ行に添える（脇の高さを段階で揃える）。読み上げは見えない字で別に置く */}
      {note !== undefined && <p className="ui-visually-hidden">{note}</p>}
      <p className="vote-people" aria-hidden="true">
        {/* 数字は金の縁の丸い札に大きく。分母と補足は右に小さく添える */}
        <b className="vote-people-n">{voted}</b>
        <span className="vote-people-text">
          <span className="vote-people-of">{headcountOf(total)}</span>
          {note !== undefined && <span className="vote-people-note">{note}</span>}
        </span>
      </p>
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

/** 行の頭の A〜Z（飾り）。持ち票は候補が 26 個を超えるので、その先は AA・AB と続ける */
export const indexLetter = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : indexLetter(Math.floor(i / 26) - 1) + indexLetter(i % 26));
