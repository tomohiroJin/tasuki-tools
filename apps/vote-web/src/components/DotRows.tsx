/**
 * 持ち票の投票中の行（#423）。行の形は得票板の `.vote-row` のまま、右に丸の印と [−] 票の数 [+] の一組を持つ。
 *
 * - 票の数は数字が正本。丸の印は飾りで、数が多いと行を押し広げるので出さない
 * - 端（0 票・残り 0）のボタンは `aria-disabled`（`disabled` にすると、押していた人のフォーカスが body に落ちる）
 */
import { useId } from 'react';
import type { PollView } from '@tasuki/vote-core';
import { COUNT_UNIT, MINUS_MARK, PLUS_MARK, addDotLabel, removeDotLabel } from '../copy';
import { addDot, dotCount, removeDot } from '../dots-view';
import { OptionText, indexLetter } from './board-parts';

/** 丸の印を出す票の数の上限（超えたら数字だけ） */
const MAX_PIPS = 5;

interface Props {
  poll: PollView;
  /** 1 人の持ち票の数 */
  dots: number;
  selected: readonly number[];
  status: 'pick' | 'ready' | 'cast' | 'changed';
  onChange: (next: readonly number[]) => void;
  /** 残り 0 で [+] を押した。`allHere` は、票が全部その候補に入っているとき */
  onFull: (allHere: boolean) => void;
}

export function DotRows({ poll, dots, selected, status, onChange, onFull }: Props) {
  const id = useId();
  const full = selected.length >= dots;
  return (
    <ul className="vote-rows" data-many={poll.options.length > 6 ? 'true' : 'false'}>
      {poll.options.map((option, index) => {
        const count = dotCount(selected, index);
        const countId = `${id}-c${String(index)}`;
        return (
          <li key={option} className="vote-row" data-dots="true" data-on={count > 0 ? 'true' : 'false'} data-cast={count > 0 && status === 'cast' ? 'true' : 'false'}>
            <span className="vote-idx" aria-hidden="true">
              {indexLetter(index)}
            </span>
            <span className="vote-text">
              <OptionText poll={poll} index={index} />
            </span>
            <span className="vote-step">
              <span className="vote-pips" aria-hidden="true">
                {count <= MAX_PIPS && Array.from({ length: count }, (_, i) => <i key={i} />)}
              </span>
              <span className="vote-step-set">
                <button
                  type="button"
                  className="ui-button vote-step-btn vote-step-btn--minus"
                  aria-label={removeDotLabel(option)}
                  aria-describedby={countId}
                  aria-disabled={count === 0}
                  onClick={() => {
                    if (count > 0) onChange(removeDot(selected, index));
                  }}
                >
                  {MINUS_MARK}
                </button>
                <span id={countId} className="vote-step-count">
                  <span className="vote-step-n">{count}</span> <span className="vote-count-unit">{COUNT_UNIT}</span>
                </span>
                <button
                  type="button"
                  className="ui-button vote-step-btn"
                  aria-label={addDotLabel(option)}
                  aria-describedby={countId}
                  aria-disabled={full}
                  onClick={() => (full ? onFull(count === selected.length) : onChange(addDot(selected, index, dots)))}
                >
                  {PLUS_MARK}
                </button>
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
