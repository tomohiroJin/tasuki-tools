import { useEffect, useId, useRef, useState } from 'react';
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
  const rootRef = useRef<HTMLElement>(null);
  const [notice, setNotice] = useState('');
  const [asking, setAsking] = useState(false);
  /** 同じ文が続くときのため、いったん空にしてから入れる（読み上げ直される。`RegularsSection` と同じ作法） */
  const [pendingNotice, setPendingNotice] = useState<string | null>(null);
  /** 消した後のフォーカスの行き先。行の id（その行の戻す、押せなければ消す）か、null は見出し */
  const [focusRow, setFocusRow] = useState<{ id: string | null } | null>(null);
  const tzOffsetMin = localTzOffsetMin();

  const announce = (message: string): void => {
    setNotice('');
    setPendingNotice(message);
  };

  useEffect(() => {
    if (pendingNotice === null) return;
    setNotice(pendingNotice);
    setPendingNotice(null);
  }, [pendingNotice]);

  useEffect(() => {
    if (focusRow === null) return;
    const root = rootRef.current;
    const row = focusRow.id === null ? null : root?.querySelector<HTMLElement>(`[data-recent="${focusRow.id}"]`);
    const target = row?.querySelector<HTMLButtonElement>('button:not(:disabled)') ?? headingRef.current;
    target?.focus();
    setFocusRow(null);
  }, [focusRow, groups]);

  /** 1 件消したあと、消えたボタンからフォーカスが落ちないよう、次の行（無ければ前の行・無ければ見出し）へ移す */
  const removeOne = (g: RecentGroup, names: string): void => {
    const index = groups.findIndex((x) => x.id === g.id);
    const next = groups[index + 1] ?? groups[index - 1];
    const ok = onRemove(g.id).ok;
    announce(ok ? recentDeletedText(names) : RECENT_DELETE_FAILED);
    setFocusRow({ id: ok ? (next?.id ?? null) : g.id });
  };

  return (
    <section ref={rootRef} className="roulette-regulars roulette-recent ui-stack" aria-labelledby={headingId}>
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
                  onClick={() => announce(onRestore(g))}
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
                  onClick={() => removeOne(g, names)}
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
                  announce(ok ? RECENT_DELETED_ALL_TEXT : RECENT_DELETE_FAILED);
                  setAsking(false);
                  // 押したボタンは消える（成功なら一覧も）ので、残る見出しへフォーカスを移す（記録の画面の DeleteAll と同じ作法）
                  setFocusRow({ id: null });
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
