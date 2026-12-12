/**
 * 開票後の画面（#573・設計 §4.4・§4.5・#765 の得票板）。
 *
 * - 投票中と**同じ位置・同じ形の行**。行の下辺に割合の帯が伸び、右に票数（大きく）と割合が出る。帯は字の地を変えない
 *   （字の後ろを塗らない）。候補の順（票数の多い順でない）。帯は飾りで読み上げから外し、数と字（「N 票」・「最多」）を正本にする
 * - 最多の印は同数なら全部、0 票には付けない（`topIndexes`）。自分が入れた行には「あなたの票」
 * - 記名なら候補ごとに入れた人の名前。匿名は名前のキーが無い（サーバーが作らない）ので出しようが無い
 * - 脇: 入れた人の数・「Markdown でコピー」と持ち帰り（`ResultExport`）。在席の人の並びは出さない（人数と「入れないまま」の数で足りる）。下の帯に「新しく始める」（始める形へ。送るのは次の `vote.open`）
 */
import { useId, type CSSProperties, type Ref } from 'react';
import type { PollView } from '@tasuki/vote-core';
import type { TakeawayPort } from '@tasuki/web-kit/room';
import {
  ALL_VOTED_CLOSED,
  COUNT_UNIT,
  LIST_SEPARATOR,
  NEW_POLL_BUTTON,
  RESULT_LABEL,
  ROW_CAST,
  SIDE_VOTED_HEADING,
  TOP_MARK,
  ballotsText,
  namesText,
  notVotedText,
  shareNote,
} from '../copy';
import { sharePercent, topIndexes } from '../vote-view';
import { Headcount, Meter, OptionText, PollHead, indexLetter } from './board-parts';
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
  // 見える人数・読み上げの文・割合の母数は、すべて開票した票の数（`result.ballots`）にそろえる。
  // 入れたあとに席を抜けた人の票も数えるので、開票時の在席（`voterCount`）より多いことがある。分母は票の数に、開票時に席にいて入れなかった人を足した数
  const voted = result.ballots;
  // 入れないまま開票した人は、開票時に席にいて入れなかった人（抜けた人の票で打ち消さない）。分母は票の数にその人数を足す
  const unvoted = poll.voterCount - poll.votedCount;
  const total = voted + unvoted;

  return (
    <div className="vote-stage" data-stage="closed">
      <section className="vote-board vote-result" aria-labelledby={`${id}-question`}>
        <PollHead poll={poll} live={false} headingId={`${id}-question`} headingRef={headingRef} />

        <div className="vote-board-body">
          {/* 候補の並びの見出し（投票中の群の見出しと同じ位置・同じ形。開票の行が約 1 行ずれないように、見える字で置く） */}
          <div className="vote-pick">
            <span id={`${id}-legend`} className="vote-legend">
              {RESULT_LABEL}
            </span>
            <ol className="vote-rows vote-tallies" data-many={poll.options.length > 6 ? 'true' : 'false'} aria-labelledby={`${id}-legend`}>
              {poll.options.map((option, index) => {
                const tally = result.tallies[index] ?? { count: 0 };
                const isTop = top.has(index);
                const mine = poll.yourChoices?.includes(index) === true;
                const share = sharePercent(tally.count, result.ballots);
                return (
                  <li key={option} className="vote-row vote-tally" data-result="true" data-top={isTop ? 'true' : 'false'}>
                    <span className="vote-idx" aria-hidden="true">
                      {indexLetter(index)}
                    </span>
                    <span className="vote-rowtext">
                      <span className="vote-tally-option">
                        <OptionText poll={poll} index={index} />
                      </span>
                      {(isTop || mine) && (
                        <span className="vote-badges">
                          {isTop && <span className="vote-badge vote-badge--top">{TOP_MARK}</span>}
                          {mine && <span className="vote-badge vote-badge--mine">{ROW_CAST}</span>}
                        </span>
                      )}
                      {named && tally.names !== undefined && tally.names.length > 0 && <span className="vote-tally-names">{namesText(tally.names.join(LIST_SEPARATOR))}</span>}
                    </span>
                    <span className="vote-num">
                      {/* 数字は大きく、単位は小さく（読み上げは「1 票」のまま） */}
                      <span className="vote-tally-count">
                        <span className="vote-count-n">{tally.count}</span> <span className="vote-count-unit">{COUNT_UNIT}</span>
                      </span>
                      <span className="vote-pct">{share}%</span>
                    </span>
                    <span className="vote-bar" aria-hidden="true" style={{ '--vote-share': `${share}%` } as CSSProperties}>
                      <span className="vote-bar-fill" />
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>

          <div className="vote-foot">
            <p className="vote-foot-note">{shareNote(result.ballots)}</p>
            <button type="button" className="ui-button ui-button--lg" onClick={onNew}>
              {NEW_POLL_BUTTON}
            </button>
          </div>
        </div>
      </section>

      <aside className="vote-side" aria-labelledby={`${id}-side`}>
        <h2 id={`${id}-side`}>{SIDE_VOTED_HEADING}</h2>
        <Headcount voted={voted} total={total} sentence={ballotsText(voted)} sentenceClass="vote-ballots" />
        <Meter total={total} voted={voted} />
        {unvoted <= 0 ? <p className="vote-all">{ALL_VOTED_CLOSED}</p> : <p className="vote-hint">{notVotedText(unvoted)}</p>}
        <ResultExport view={{ you, poll }} takeaway={takeaway} />
      </aside>
    </div>
  );
}
