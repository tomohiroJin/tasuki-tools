/**
 * 開票後の画面（#573・設計 §4.4・§4.5）。
 *
 * - 候補の順（票数の多い順でない）に、票数と横棒。横棒は飾りで読み上げから外し、数と字（「N 票」・「最多」）を正本にする（色だけに頼らない）
 * - 最多の印は同数なら全部、0 票には付けない（`topIndexes`）
 * - 記名なら候補ごとに入れた人の名前。匿名は名前のキーが無い（サーバーが作らない）ので出しようが無い
 * - 入れた人の数・「Markdown でコピー」と持ち帰り（`ResultExport`）・「新しく始める」（始める形へ。送るのは次の `vote.open`）
 */
import { useId, type CSSProperties, type Ref } from 'react';
import type { PollView } from '@tasuki/vote-core';
import type { TakeawayPort } from '@tasuki/web-kit/room';
import { KIND_LABEL, LIST_SEPARATOR, NEW_POLL_BUTTON, RESULT_LABEL, TOP_MARK, VISIBILITY_LABEL, ballotsText, countText, namesText, openedByText } from '../copy';
import { sharePercent, topIndexes } from '../vote-view';
import { ResultExport } from './ResultExport';

interface Props {
  /** 開票した投票（`result` を持つ。持たなければ何も描かない） */
  poll: PollView;
  you: string;
  /** 始める形へ移す（手元だけ。何も送らない） */
  onNew: () => void;
  takeaway?: TakeawayPort | undefined;
  headingRef?: Ref<HTMLHeadingElement> | undefined;
}

export function ResultPanel({ poll, you, takeaway, onNew, headingRef }: Props) {
  const id = useId();
  const result = poll.result;
  if (result === undefined) return null;
  const top = new Set(topIndexes(result.tallies));
  const named = poll.visibility === 'named';

  return (
    <section className="ui-panel ui-stack vote-result" aria-labelledby={`${id}-question`}>
      <div className="ui-stack ui-stack--tight">
        <h2 id={`${id}-question`} ref={headingRef} tabIndex={-1} className="vote-question">
          {poll.question}
        </h2>
        <p className="vote-meta">
          <span>{openedByText(poll.openedByName)}</span>
          <span className="vote-tag">{KIND_LABEL[poll.multiple ? 'multiple' : 'single']}</span>
          <span className="vote-tag">{VISIBILITY_LABEL[poll.visibility]}</span>
        </p>
      </div>

      <ol className="vote-tallies" aria-label={RESULT_LABEL}>
        {poll.options.map((option, index) => {
          const tally = result.tallies[index] ?? { count: 0 };
          const isTop = top.has(index);
          return (
            <li key={option} className="vote-tally" data-top={isTop ? 'true' : 'false'}>
              <div className="vote-tally-head">
                <span className="vote-tally-option">{option}</span>
                {isTop && <span className="vote-top">{TOP_MARK}</span>}
                <span className="vote-tally-count">{countText(tally.count)}</span>
              </div>
              <div className="vote-bar" aria-hidden="true" style={{ '--vote-share': `${sharePercent(tally.count, result.ballots)}%` } as CSSProperties}>
                <div className="vote-bar-fill" />
              </div>
              {named && tally.names !== undefined && tally.names.length > 0 && <p className="vote-tally-names">{namesText(tally.names.join(LIST_SEPARATOR))}</p>}
            </li>
          );
        })}
      </ol>
      <p className="vote-ballots">{ballotsText(result.ballots)}</p>

      <ResultExport view={{ you, poll }} takeaway={takeaway} />

      <div className="ui-actions">
        <button type="button" className="ui-button" onClick={onNew}>
          {NEW_POLL_BUTTON}
        </button>
      </div>
    </section>
  );
}
