import { useEffect, useId, useRef, useState } from 'react';
import { roundsOf, scenarioTotalSec, type ScenarioInput } from '@tasuki/agenda-core';
import {
  RECENT_DELETE_ALL_BUTTON,
  RECENT_DELETE_ALL_CONFIRM,
  RECENT_DELETE_ALL_NO,
  RECENT_DELETE_ALL_YES,
  RECENT_FAILED,
  RECENT_HEADING,
  RECENT_NOTE,
  RECENT_REPLACE_CONFIRM,
  RECENT_REPLACE_NO,
  RECENT_REPLACE_YES,
  RECENT_RESTORE_BUTTON,
  REMOVE_BUTTON,
  recentRemoveLabel,
  recentRestoreLabel,
  scenarioDetail,
} from '../copy';
import { whenTextOf } from '../record-of';
import { deviceStorage } from '../storage/device-storage';
import { clearRecent, deleteRecent, loadRecent, type RecentResult, type RecentScenario } from '../storage/recent';

interface Props {
  /** 「戻す」を押したシナリオ。呼ぶ側が下書きへ入れる（保存済みを選んだときと同じ道。ルームへは送らない） */
  onPick: (scenario: ScenarioInput) => void;
  /** そのシナリオを戻すとき、いまの下書きを置き換えることになるので確かめるか（空・ルームの写しのまま・戻すものと同じなら確かめない） */
  needsConfirm: (scenario: ScenarioInput) => boolean;
  /** 別の確かめ（下書きを空にする・サンプルの置き換え）を開いている間は、こちらの確かめを出さない（同時に 2 つ並べない） */
  suppressed: boolean;
  /** 置き換えの確かめを開いた・閉じたを持ち主へ伝える */
  onAsk: (asking: boolean) => void;
}

/** 確かめを閉じたとき、フォーカスを「すべて消す」へ返す印（行の「戻す」は行の識別で返す） */
const CLEAR_FOCUS = '\u0000clear';

/** 開いている確かめ（同時に開くのは 1 つ）。戻す側は行を持つ */
type Asking = { readonly kind: 'replace'; readonly item: RecentScenario } | { readonly kind: 'clear' } | null;

/**
 * 前に使ったシナリオ（#672）。進行が始まった中身を端末が自動で覚えた一覧（最大 5 件・新しい順）。
 * 行は 名前・ステップ数と合計の分（`scenarioDetail`）・日時。「戻す」で下書きへ入れる（下書きを置き換えるときは、サンプルの置き換えと同じ作りで確かめる）。
 * 「消す」で 1 件、「すべて消す」（確かめてから）で全部。覚えたものが無ければ欄ごと出さない。読めない保存は空に見える（上書きも消しもしない）。
 */
export function RecentScenarioList({ onPick, needsConfirm, suppressed, onAsk }: Props) {
  const headingId = useId();
  const confirmId = useId();
  const [items, setItems] = useState<RecentScenario[]>(() => {
    const storage = deviceStorage();
    return storage === null ? [] : loadRecent(storage);
  });
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState<Asking>(null);
  const [returnFocusId, setReturnFocusId] = useState<string | null>(null);
  const restoreRefs = useRef(new Map<string, HTMLButtonElement>());
  const clearRef = useRef<HTMLButtonElement>(null);
  const noRef = useRef<HTMLButtonElement>(null);
  const tzOffsetMin = -new Date().getTimezoneOffset();

  const replaceAsking = asking?.kind === 'replace';
  // 確かめを開いたら安全な側＝やめる にフォーカスを置く
  useEffect(() => {
    if (asking !== null) noRef.current?.focus();
  }, [asking]);
  useEffect(() => {
    onAsk(replaceAsking);
  }, [replaceAsking, onAsk]);
  // 別の確かめが開いたら、こちらの置き換えの確かめは閉じる（フォーカスは開いた側が持つので返さない）
  useEffect(() => {
    if (suppressed && replaceAsking) setAsking(null);
  }, [suppressed, replaceAsking]);
  // 確かめを出している間に要らなくなったら（下書きが空になった・戻すものと同じになった）閉じる
  const pendingItem = asking?.kind === 'replace' ? asking.item : null;
  const pendingNeedsConfirm = pendingItem === null ? true : needsConfirm(pendingItem.scenario);
  useEffect(() => {
    if (pendingItem !== null && !pendingNeedsConfirm) setAsking(null);
  }, [pendingItem, pendingNeedsConfirm]);
  // 確かめを閉じたら、押した行の「戻す」へフォーカスを返す
  useEffect(() => {
    if (asking !== null || returnFocusId === null) return;
    (returnFocusId === CLEAR_FOCUS ? clearRef.current : restoreRefs.current.get(returnFocusId))?.focus();
    setReturnFocusId(null);
  }, [asking, returnFocusId]);

  const apply = (result: RecentResult): void => {
    if (result.ok) {
      setItems(result.items);
      setFailed(false);
    } else {
      setFailed(true);
    }
  };
  const run = (action: (storage: Storage) => RecentResult): void => {
    const storage = deviceStorage();
    apply(storage === null ? { ok: false, reason: 'write-failed' } : action(storage));
  };

  const restore = (item: RecentScenario): void => {
    if (!needsConfirm(item.scenario)) {
      onPick(item.scenario);
      return;
    }
    // 開く操作と同じ処理で伝える（effect を待つと、開いている別の確かめの側がこちらを閉じてしまう）
    onAsk(true);
    setAsking({ kind: 'replace', item });
  };

  if (items.length === 0 && !failed) return null;
  return (
    <section className="ui-panel ui-stack" aria-labelledby={headingId}>
      <h2 id={headingId}>{RECENT_HEADING}</h2>
      <p className="ui-note">{RECENT_NOTE}</p>
      <ul className="builder-saved-list ui-stack ui-stack--tight" aria-labelledby={headingId}>
        {items.map((item) => {
          const name = item.scenario.title;
          return (
            <li key={item.id} className="builder-saved-row">
              <div className="builder-recent-text">
                <span className="builder-saved-name">{name}</span>
                <span className="builder-saved-detail">
                  {scenarioDetail(item.scenario.steps.length, scenarioTotalSec(item.scenario) / 60, roundsOf(item.scenario))}
                  {'・'}
                  {whenTextOf(item.usedAtMs, tzOffsetMin)}
                </span>
              </div>
              <button
                ref={(el) => {
                  if (el === null) restoreRefs.current.delete(item.id);
                  else restoreRefs.current.set(item.id, el);
                }}
                type="button"
                className="ui-button ui-button--secondary ui-button--sm"
                aria-label={recentRestoreLabel(name)}
                onClick={() => restore(item)}
              >
                {RECENT_RESTORE_BUTTON}
              </button>
              <button
                type="button"
                className="ui-button ui-button--danger ui-button--sm"
                aria-label={recentRemoveLabel(name)}
                onClick={() => run((storage) => deleteRecent(storage, item.id))}
              >
                {REMOVE_BUTTON}
              </button>
            </li>
          );
        })}
      </ul>
      {pendingItem !== null && pendingNeedsConfirm && !suppressed && (
        <div className="builder-recent-confirm ui-stack ui-stack--tight" role="group" aria-labelledby={confirmId}>
          <p id={confirmId}>{RECENT_REPLACE_CONFIRM}</p>
          <div className="builder-recent-confirm-actions">
            <button
              ref={noRef}
              type="button"
              className="ui-button ui-button--secondary ui-button--sm"
              onClick={() => {
                setAsking(null);
                setReturnFocusId(pendingItem.id);
              }}
            >
              {RECENT_REPLACE_NO}
            </button>
            <button
              type="button"
              className="ui-button ui-button--danger ui-button--sm"
              onClick={() => {
                onPick(pendingItem.scenario);
                setAsking(null);
                setReturnFocusId(pendingItem.id);
              }}
            >
              {RECENT_REPLACE_YES}
            </button>
          </div>
        </div>
      )}
      {items.length > 0 && asking?.kind !== 'clear' && (
        <div className="builder-recent-confirm-actions">
          <button ref={clearRef} type="button" className="ui-button ui-button--quiet ui-button--sm" onClick={() => setAsking({ kind: 'clear' })}>
            {RECENT_DELETE_ALL_BUTTON}
          </button>
        </div>
      )}
      {asking?.kind === 'clear' && (
        <div className="builder-recent-confirm ui-stack ui-stack--tight" role="group" aria-labelledby={confirmId}>
          <p id={confirmId}>{RECENT_DELETE_ALL_CONFIRM}</p>
          <div className="builder-recent-confirm-actions">
            <button
              ref={noRef}
              type="button"
              className="ui-button ui-button--secondary ui-button--sm"
              onClick={() => {
                setAsking(null);
                setReturnFocusId(CLEAR_FOCUS);
              }}
            >
              {RECENT_DELETE_ALL_NO}
            </button>
            <button
              type="button"
              className="ui-button ui-button--danger ui-button--sm"
              onClick={() => {
                run((storage) => clearRecent(storage));
                setAsking(null);
              }}
            >
              {RECENT_DELETE_ALL_YES}
            </button>
          </div>
        </div>
      )}
      {failed && (
        <p className="builder-note ui-note ui-note--error" role="alert">
          {RECENT_FAILED}
        </p>
      )}
    </section>
  );
}
