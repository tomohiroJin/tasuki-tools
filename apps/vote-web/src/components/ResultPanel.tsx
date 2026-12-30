/**
 * 開票後の画面（#573・設計 §4.4・§4.5・#765 の得票板）。
 *
 * - 投票中と**同じ位置・同じ形の行**。行の下辺に割合の帯が伸び、右に票数（大きく）と割合が出る。帯は字の地を変えない
 *   （字の後ろを塗らない）。候補の順（票数の多い順でない）。**持ち票だけは**票の多い順に順位をつけて並べ、割合は出さない。帯は飾りで読み上げから外し、数と字（「N 票」・「最多」）を正本にする
 * - 最多の印は同数なら全部、0 票には付けない（`topIndexes`）。自分が入れた行には「あなたの票」
 * - 記名なら候補ごとに入れた人の名前。匿名は名前のキーが無い（サーバーが作らない）ので出しようが無い
 * - お題の一覧を候補にした持ち票（`canApply`）は、並びの上に「この順をお題の一覧に戻す」。戻した後（ほかの人が戻しても同じ）は、できた字とお題の一覧への行き方を同じ場所に出す
 * - 脇: 入れた人の数・「Markdown でコピー」と持ち帰り（`ResultExport`）。在席の人の並びは出さない（人数と「入れないまま」の数で足りる）。下の帯に「新しく始める」（始める形へ。送るのは次の `vote.open`）
 */
import { useId, type CSSProperties, type Ref } from 'react';
import { rankedIndexes, type PollView } from '@tasuki/vote-core';
import { dotCount, ranksOf } from '../dots-view';
import type { TakeawayPort } from '@tasuki/web-kit/room';
import {
  ALL_VOTED_CLOSED,
  APPLY_BUTTON,
  APPLY_DONE,
  APPLY_NOTE,
  APPLY_TOPIC_LINK,
  COUNT_UNIT,
  DOTS_BAR_NOTE,
  DOTS_NO_VOTES,
  DOT_VOTER_SEPARATOR,
  rankText,
  yourDots,
  LIST_SEPARATOR,
  NEW_POLL_BUTTON,
  NOT_CAST_BY_YOU,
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
  /** 順をお題の一覧に戻す操作（`poll.canApply` のときだけ描く） */
  apply?: ApplyOrder | undefined;
}

export interface ApplyOrder {
  /** 押して送れるか（切断中と返事待ちは偽） */
  readonly enabled: boolean;
  /** 自分の返事を受けた回数（知らせを作り直す） */
  readonly reply: number;
  readonly topicHref: string;
  readonly run: () => void;
}

export function ResultPanel({ poll, you, takeaway, onNew, headingRef, apply }: Props) {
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
  // 持ち票は票の多い順に並べる（wire の結果は候補の順のまま）。帯は最多を端にする（割合は人数を超えるので出さない）
  const dotted = poll.dots !== undefined;
  const order = dotted ? rankedIndexes(result.tallies) : poll.options.map((_, i) => i);
  const ranks = ranksOf(result.tallies);
  // 1 票も無いと全部が 1 番目になる。順位は出さず、候補の記号に戻す
  const ranked = dotted && result.tallies.some((t) => t.count > 0);
  const most = Math.max(1, ...result.tallies.map((t) => t.count));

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
              {order.map((index) => {
                const option = poll.options[index];
                const tally = result.tallies[index] ?? { count: 0 };
                const isTop = top.has(index);
                const mine = poll.yourChoices?.includes(index) === true;
                const share = dotted ? Math.round((tally.count / most) * 100) : sharePercent(tally.count, result.ballots);
                const myDots = dotted ? dotCount(poll.yourChoices ?? [], index) : 0;
                const namesLine = dotted
                  ? (tally.voters ?? []).map((v) => `${v.name} ${v.count}`).join(DOT_VOTER_SEPARATOR)
                  : (tally.names ?? []).join(LIST_SEPARATOR);
                return (
                  <li key={option} className="vote-row vote-tally" data-result="true" data-dots={dotted ? 'true' : undefined} data-top={isTop ? 'true' : 'false'}>
                    <span className="vote-idx" aria-hidden="true">
                      {ranked ? ranks[index] : indexLetter(index)}
                    </span>
                    <span className="vote-rowtext">
                      {ranked && <span className="ui-visually-hidden">{rankText(ranks[index] ?? 0)}</span>}
                      <span className="vote-tally-option">
                        <OptionText poll={poll} index={index} />
                      </span>
                      {(isTop || mine) && (
                        <span className="vote-badges">
                          {isTop && <span className="vote-badge vote-badge--top">{TOP_MARK}</span>}
                          {mine && <span className="vote-badge vote-badge--mine">{dotted ? yourDots(myDots) : ROW_CAST}</span>}
                        </span>
                      )}
                      {named && namesLine !== '' && <span className="vote-tally-names">{namesText(namesLine)}</span>}
                    </span>
                    <span className="vote-num">
                      {/* 数字は大きく、単位は小さく（読み上げは「1 票」のまま） */}
                      <span className="vote-tally-count">
                        <span className="vote-count-n">{tally.count}</span> <span className="vote-count-unit">{COUNT_UNIT}</span>
                      </span>
                      {!dotted && <span className="vote-pct">{share}%</span>}
                    </span>
                    <span className="vote-bar" aria-hidden="true" style={{ '--vote-share': `${share}%` } as CSSProperties}>
                      <span className="vote-bar-fill" />
                    </span>
                  </li>
                );
              })}
            </ol>
            {/* 結果を読み終えた所に置く（並びの上だと、狭い幅では開票した時に画面の上へ外れる） */}
            {poll.canApply === true && apply !== undefined && (
              <div className="vote-apply">
                {/* 送れない間も `disabled` にしない（フォーカスを保つ） */}
                <button type="button" className="ui-button ui-button--secondary" aria-disabled={!apply.enabled} onClick={() => apply.enabled && apply.run()}>
                  {APPLY_BUTTON}
                </button>
                {/* 知らせと行き方の場所は、戻す前から同じ大きさで取る（戻した後・ほかの人が戻した時に、下の並びや操作が動かない） */}
                <div className="vote-apply-slot">
                  <div className="vote-apply-text">
                    <div role="status" className="vote-apply-status">
                      <p key={apply.reply} className="vote-hint" data-done={poll.applied === true ? '' : undefined}>
                        {poll.applied === true ? APPLY_DONE : APPLY_NOTE}
                      </p>
                    </div>
                    {/* 戻す前の文（長い方）の大きさを、戻した後も保つ見えない写し */}
                    <p className="vote-hint vote-apply-sizer" aria-hidden="true">
                      {APPLY_NOTE}
                    </p>
                  </div>
                  <a className="ui-button ui-button--quiet" href={apply.topicHref} data-hidden={poll.applied === true ? undefined : ''}>
                    {APPLY_TOPIC_LINK}
                  </a>
                </div>
              </div>
            )}
          </div>

          <div className="vote-foot">
            <p className="vote-foot-note">{!dotted ? shareNote(result.ballots) : ranked ? DOTS_BAR_NOTE : DOTS_NO_VOTES}</p>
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
        {/* 押しただけで送らないうちに開票されると、自分の票が無いことが分からない。開票の時に席にいた本人にだけ言う（後から来た人には言わない） */}
        {poll.yourChoices === null && poll.voters.some((voter) => voter.id === you) && <p className="vote-hint">{NOT_CAST_BY_YOU}</p>}
        <ResultExport view={{ you, poll }} takeaway={takeaway} />
      </aside>
    </div>
  );
}
