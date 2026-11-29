import { useId, useState } from 'react';
import { roundsOf, scenarioTotalSec, type ScenarioInput } from '@tasuki/agenda-core';
import { REMOVE_BUTTON, RECENT_FAILED, RECENT_HEADING, RECENT_NOTE, RECENT_RESTORE_BUTTON, recentRemoveLabel, recentRestoreLabel, scenarioDetail } from '../copy';
import { whenTextOf } from '../record-of';
import { scenarioKey } from '../scenario-draft';
import { deviceStorage } from '../storage/device-storage';
import { deleteRecent, loadRecent, type RecentResult, type RecentScenario } from '../storage/recent';

interface Props {
  /** 「戻す」を押したシナリオ。呼ぶ側が下書きへ入れる（保存済みを選んだときと同じ道。ルームへは送らない） */
  onPick: (scenario: ScenarioInput) => void;
}

/** 名前が空のシナリオは無い（検証を通る）が、並びの鍵にもするので、中身から引く */
const nameOf = (scenario: ScenarioInput): string => scenario.title;

/**
 * 最近使ったシナリオ（#672）。進行を始めた中身を端末が自動で覚えた一覧（最大 5 件・新しい順）。
 * 行は 名前・ステップ数と合計の分（`scenarioDetail`）・日時。「戻す」で下書きへ入れる。「消す」で 1 件消す。
 * 覚えたものが無ければ欄ごと出さない。読めない保存は空に見える（上書きも消しもしない）。
 */
export function RecentScenarioList({ onPick }: Props) {
  const headingId = useId();
  const [items, setItems] = useState<RecentScenario[]>(() => {
    const storage = deviceStorage();
    return storage === null ? [] : loadRecent(storage);
  });
  const [failed, setFailed] = useState(false);
  const tzOffsetMin = -new Date().getTimezoneOffset();

  const remove = (scenario: ScenarioInput): void => {
    const storage = deviceStorage();
    const result: RecentResult = storage === null ? { ok: false, reason: 'write-failed' } : deleteRecent(storage, scenario);
    if (result.ok) {
      setItems(result.items);
      setFailed(false);
    } else {
      setFailed(true);
    }
  };

  if (items.length === 0 && !failed) return null;
  return (
    <section className="ui-panel ui-stack" aria-labelledby={headingId}>
      <h2 id={headingId}>{RECENT_HEADING}</h2>
      <p className="ui-note">{RECENT_NOTE}</p>
      <ul className="builder-saved-list ui-stack ui-stack--tight" aria-labelledby={headingId}>
        {items.map((item) => {
          const name = nameOf(item.scenario);
          return (
            <li key={scenarioKey(item.scenario)} className="builder-saved-row">
              <div className="builder-recent-text">
                <span className="builder-saved-name">{name}</span>
                <span className="builder-saved-detail">
                  {scenarioDetail(item.scenario.steps.length, scenarioTotalSec(item.scenario) / 60, roundsOf(item.scenario))}
                  {'・'}
                  {whenTextOf(item.usedAtMs, tzOffsetMin)}
                </span>
              </div>
              <button
                type="button"
                className="ui-button ui-button--secondary ui-button--sm"
                aria-label={recentRestoreLabel(name)}
                onClick={() => onPick(item.scenario)}
              >
                {RECENT_RESTORE_BUTTON}
              </button>
              <button type="button" className="ui-button ui-button--danger ui-button--sm" aria-label={recentRemoveLabel(name)} onClick={() => remove(item.scenario)}>
                {REMOVE_BUTTON}
              </button>
            </li>
          );
        })}
      </ul>
      {failed && (
        <p className="builder-note ui-note ui-note--error" role="alert">
          {RECENT_FAILED}
        </p>
      )}
    </section>
  );
}
