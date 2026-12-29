/**
 * ログを誰の振りにするかの切り替え（#899）。見出し「ログ」のすぐ隣に置く、1 つの枠の中の 2 つのボタンで、選んだ側は `aria-pressed`。
 * 書き出しのボタンと見分けられるよう、部品の `.ui-button`（丸いチップ）は使わない（#910）。
 * 状態は持たない（作り直されない親の `DiceRail` が持つ）。
 */
import { LOG_SCOPE_ALL, LOG_SCOPE_LABEL, LOG_SCOPE_MINE } from '../../copy-result';
import type { LogScope } from '../../dice-view';

const CHOICES: readonly (readonly [LogScope, string])[] = [
  ['all', LOG_SCOPE_ALL],
  ['mine', LOG_SCOPE_MINE],
];

export function LogScopeToggle({ scope, onChange }: { scope: LogScope; onChange: (scope: LogScope) => void }) {
  return (
    <div className="dice-log-scope" role="group" aria-label={LOG_SCOPE_LABEL}>
      {CHOICES.map(([value, label]) => (
        <button
          key={value}
          type="button"
          className="dice-log-scope-option"
          aria-pressed={scope === value}
          onClick={() => onChange(value)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
