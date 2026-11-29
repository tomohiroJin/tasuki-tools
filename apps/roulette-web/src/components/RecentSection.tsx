import { useId, useRef, useState } from 'react';
import {
  HISTORY_UNAVAILABLE,
  RECENT_DELETE_ALL_BUTTON,
  RECENT_DELETE_ALL_CONFIRM,
  RECENT_DELETE_ALL_NO,
  RECENT_DELETE_ALL_YES,
  RECENT_DELETE_BUTTON,
  RECENT_DELETE_FAILED,
  RECENT_DELETED_ALL_TEXT,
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
  /** 端末の保存が使えない（書けない・読めない）。残せないので 1 行で知らせる */
  unavailable: boolean;
  /** 切断中・回転中。「戻す」だけ止める。消すのは端末の中だけなので止めない */
  locked: boolean;
  /** 「戻す」を押したとき。名前を入れ、決め方・人数を戻し、知らせの文を返す */
  onRestore: (group: RecentGroup) => string;
  onRemove: (id: string) => RecentResult;
  onRemoveAll: () => RecentResult;
}

/**
 * 「いつものメンツ」の下の「前に使ったメンツ」（#672）。回したときの名前の列を 5 件まで、新しい順に出す。
 * 「戻す」はいつものメンツを入れるときと同じ道（名前の正規化・上限はサーバーが持つ）を通る。端末だけにあり、ルームには何も残さない。
 * 「すべて消す」は、押す前にその場で確かめる。
 */
export function RecentSection({ groups, unavailable, locked, onRestore, onRemove, onRemoveAll }: Props) {
  const headingId = useId();
  const confirmId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [notice, setNotice] = useState('');
  const [asking, setAsking] = useState(false);
  const tzOffsetMin = localTzOffsetMin();

  return (
    <section className="roulette-regulars roulette-recent ui-stack" aria-labelledby={headingId}>
      <div className="roulette-regulars-head ui-section-head">
        <h3 id={headingId} ref={headingRef} tabIndex={-1}>{RECENT_HEADING}</h3>
        <span className="roulette-regulars-where">{REGULARS_WHERE}</span>
      </div>
      {unavailable && <p className="roulette-regulars-empty">{HISTORY_UNAVAILABLE}</p>}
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
                  <span className="roulette-regulars-count roulette-recent-when">{stampText(g.usedAtMs, tzOffsetMin)}</span>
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
      {groups.length > 0 &&
        (asking ? (
          <div className="roulette-regulars-confirm" role="group" aria-labelledby={confirmId}>
            <p id={confirmId}>{RECENT_DELETE_ALL_CONFIRM}</p>
            <div className="roulette-regulars-actions">
              <button type="button" className="ui-button ui-button--secondary ui-button--sm" autoFocus onClick={() => setAsking(false)}>
                {RECENT_DELETE_ALL_NO}
              </button>
              <button
                type="button"
                className="ui-button ui-button--danger ui-button--sm"
                onClick={() => {
                  const ok = onRemoveAll().ok;
                  setNotice(ok ? RECENT_DELETED_ALL_TEXT : RECENT_DELETE_FAILED);
                  setAsking(false);
                  // 押したボタンと一覧は消えるので、残る見出しへフォーカスを移す（記録の画面の DeleteAll と同じ作法）
                  if (ok) headingRef.current?.focus();
                }}
              >
                {RECENT_DELETE_ALL_YES}
              </button>
            </div>
          </div>
        ) : (
          <div className="roulette-regulars-tools">
            <button type="button" className="ui-button ui-button--danger ui-button--sm" onClick={() => setAsking(true)}>
              {RECENT_DELETE_ALL_BUTTON}
            </button>
          </div>
        ))}
      <p className={`roulette-regulars-notice ui-note${notice === '' ? ' ui-visually-hidden' : ''}`} role="status">
        {notice}
      </p>
    </section>
  );
}
