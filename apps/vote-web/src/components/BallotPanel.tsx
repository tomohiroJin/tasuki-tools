/**
 * 投票中の画面（#573・設計 §4.2・§4.3）。
 *
 * - 問い・「◯◯さんの問い」・型と見え方・候補（1 つ選ぶはラジオ、いくつでも選ぶはチェック。fieldset と legend で組む）
 * - 「入れる」。入れた後は「入れ直す」と自分の票。開票するまで何度でも入れ直せる（取り下げは無い）
 * - 進み具合（N 人中 M 人）と、在席の人の名前と入れ終えたかの印（字で出す。色だけに頼らない）。全員なら「全員が入れました」
 * - 「開票する」（誰でも押せる）
 * - 送ってから返事が来るまで（`sending`）と切断中は押させない（二重に送らない）
 *
 * 選びは手元だけの状態。最初は自分の票で埋める。投票が替わったら作り直す（呼ぶ側が `key={seq}` を付ける）。
 * 他人の票の中身は受けていない（サーバーが送らない）ので、ここには無い。
 */
import { useId, useState, type Ref } from 'react';
import type { PollView } from '@tasuki/vote-core';
import {
  ALL_VOTED,
  BALLOT_LEGEND,
  CAST_BUTTON,
  CLOSE_POLL_BUTTON,
  CLOSE_POLL_NOTE,
  KIND_LABEL,
  RECAST_BUTTON,
  VISIBILITY_LABEL,
  openedByText,
  progressText,
  yourVoteText,
} from '../copy';
import { allVoted, choicesText } from '../vote-view';
import { VoterList } from './VoterList';

interface Props {
  poll: PollView;
  you: string;
  canOperate: boolean;
  sending: boolean;
  onCast: (choices: number[]) => void;
  onClose: () => void;
  headingRef?: Ref<HTMLHeadingElement> | undefined;
}

export function BallotPanel({ poll, you, canOperate, sending, onCast, onClose, headingRef }: Props) {
  const id = useId();
  const [selected, setSelected] = useState<readonly number[]>(() => poll.yourChoices ?? []);
  const disabled = !canOperate || sending;
  const kind = poll.multiple ? 'multiple' : 'single';

  const toggle = (index: number, checked: boolean): void => {
    if (!poll.multiple) {
      setSelected([index]);
      return;
    }
    // 添字は昇順・重複なしで持つ（サーバーが持つ形と同じ）
    setSelected((prev) => [...prev.filter((i) => i !== index), ...(checked ? [index] : [])].sort((a, b) => a - b));
  };

  return (
    <section className="ui-panel ui-stack vote-ballot" aria-labelledby={`${id}-question`}>
      <div className="ui-stack ui-stack--tight">
        <h2 id={`${id}-question`} ref={headingRef} tabIndex={-1} className="vote-question">
          {poll.question}
        </h2>
        <p className="vote-meta">
          <span>{openedByText(poll.openedByName)}</span>
          <span className="vote-tag">{KIND_LABEL[kind]}</span>
          <span className="vote-tag">{VISIBILITY_LABEL[poll.visibility]}</span>
        </p>
      </div>

      <form
        className="ui-stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (disabled || selected.length === 0) return;
          onCast([...selected]);
        }}
      >
        <fieldset className="vote-fieldset ui-stack ui-stack--tight">
          <legend>{BALLOT_LEGEND[kind]}</legend>
          {poll.options.map((option, index) => (
            <label key={option} className="vote-choice">
              <input
                type={poll.multiple ? 'checkbox' : 'radio'}
                name={`${id}-choice`}
                value={String(index)}
                checked={selected.includes(index)}
                onChange={(e) => toggle(index, e.target.checked)}
              />
              <span>{option}</span>
            </label>
          ))}
        </fieldset>
        {poll.yourChoices !== null && <p className="vote-your">{yourVoteText(choicesText(poll.options, poll.yourChoices))}</p>}
        <div className="ui-actions">
          <button type="submit" className="ui-button" disabled={disabled || selected.length === 0}>
            {poll.yourChoices === null ? CAST_BUTTON : RECAST_BUTTON}
          </button>
        </div>
      </form>

      <div className="ui-stack ui-stack--tight">
        <p className="vote-progress">{progressText(poll.voterCount, poll.votedCount)}</p>
        {allVoted(poll) && <p className="vote-all">{ALL_VOTED}</p>}
        <VoterList voters={poll.voters} you={you} />
      </div>

      <div className="ui-stack ui-stack--tight">
        <p className="vote-hint">{CLOSE_POLL_NOTE}</p>
        <div className="ui-actions">
          <button type="button" className="ui-button ui-button--secondary" disabled={disabled} onClick={onClose}>
            {CLOSE_POLL_BUTTON}
          </button>
        </div>
      </div>
    </section>
  );
}
