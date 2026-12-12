/**
 * 在席の人の名前と、入れ終えたかの印（#573・設計 §4.3・#765）。印は形（レ点）と字で出す（色だけに頼らない）。
 * 誰が**何に**入れたかは受けていない（サーバーが開票まで送らない）。
 */
import type { VoterView } from '@tasuki/vote-core';
import { VOTER_DONE, VOTER_WAITING, VOTERS_LABEL, YOU_MARK } from '../copy';
import { CheckMark } from './marks';

export function VoterList({ voters, you }: { voters: readonly VoterView[]; you: string }) {
  return (
    <ul className="vote-voters" aria-label={VOTERS_LABEL}>
      {voters.map((voter) => (
        <li key={voter.id} className="vote-voter" data-voted={voter.voted ? 'true' : 'false'}>
          <span className="vote-voter-name">
            {voter.name}
            {voter.id === you ? YOU_MARK : ''}
          </span>
          <span className="vote-voter-state">
            {voter.voted && <CheckMark />}
            {voter.voted ? VOTER_DONE : VOTER_WAITING}
          </span>
        </li>
      ))}
    </ul>
  );
}
