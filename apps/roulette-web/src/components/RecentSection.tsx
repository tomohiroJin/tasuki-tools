import { useId, useState } from 'react';
import {
  RECENT_DELETE_BUTTON,
  RECENT_DELETE_FAILED,
  RECENT_EMPTY,
  RECENT_HEADING,
  RECENT_RESTORE_BUTTON,
  REGULARS_WHERE,
  recentDeleteLabel,
  recentDeletedText,
  recentNamesText,
  recentRestoreLabel,
} from '../copy';
import { recentSettingOf } from '../recent-view';
import { localTzOffsetMin } from '../platform/timezone';
import { stampText } from '../result-markdown';
import type { RecentGroup, RecentResult } from '../storage/recent';

interface Props {
  groups: readonly RecentGroup[];
  /** 切断中・回転中。「戻す」だけ止める。消すのは端末の中だけなので止めない */
  locked: boolean;
  /** 「戻す」を押したとき。名前を入れ、決め方・人数を戻し、知らせの文を返す */
  onRestore: (group: RecentGroup) => string;
  onRemove: (id: string) => RecentResult;
}

/**
 * 「いつものメンツ」の下の「最近のメンツ」（#672）。回したときの名前の列を 5 件まで、新しい順に出す。
 * 「戻す」はいつものメンツを入れるときと同じ道（名前の正規化・上限はサーバーが持つ）を通る。端末だけにあり、ルームには何も残さない。
 */
export function RecentSection({ groups, locked, onRestore, onRemove }: Props) {
  const headingId = useId();
  const [notice, setNotice] = useState('');
  const tzOffsetMin = localTzOffsetMin();

  return (
    <section className="roulette-regulars roulette-recent ui-stack" aria-labelledby={headingId}>
      <div className="roulette-regulars-head ui-section-head">
        <h3 id={headingId}>{RECENT_HEADING}</h3>
        <span className="roulette-regulars-where">{REGULARS_WHERE}</span>
      </div>
      {groups.length === 0 ? (
        <p className="roulette-regulars-empty">{RECENT_EMPTY}</p>
      ) : (
        <ul className="roulette-regulars-list" aria-labelledby={headingId}>
          {groups.map((g) => {
            const names = recentNamesText(...g.names);
            return (
              <li key={g.id} className="roulette-regulars-row" data-recent={g.id}>
                <button
                  type="button"
                  className="roulette-regulars-pick roulette-recent-pick"
                  disabled={locked}
                  aria-label={recentRestoreLabel(names)}
                  onClick={() => setNotice(onRestore(g))}
                >
                  <span className="roulette-regulars-name roulette-recent-names">{names}</span>{' '}
                  <span className="roulette-regulars-count">{recentSettingOf(g)}</span>
                  <span className="roulette-regulars-count roulette-recent-when">{stampText(g.usedAt, tzOffsetMin)}</span>
                  <span className="roulette-regulars-count roulette-recent-action" aria-hidden="true">
                    {RECENT_RESTORE_BUTTON}
                  </span>
                </button>
                <button
                  type="button"
                  className="ui-button ui-button--secondary ui-button--sm"
                  aria-label={recentDeleteLabel(names)}
                  onClick={() => setNotice(onRemove(g.id).ok ? recentDeletedText(names) : RECENT_DELETE_FAILED)}
                >
                  {RECENT_DELETE_BUTTON}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <p className={`roulette-regulars-notice ui-note${notice === '' ? ' ui-visually-hidden' : ''}`} role="status">
        {notice}
      </p>
    </section>
  );
}
