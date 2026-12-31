import { GROUP_COUNT_MAX, GROUP_COUNT_MIN, GROUP_SIZE_MAX, GROUP_SIZE_MIN, groupSizesOf, type Grouping } from '@tasuki/roulette-core';
import { GROUP_COUNT_LABEL, GROUP_SIZE_LABEL, groupCountOption, groupSizeOption } from '../copy';

const range = (min: number, max: number): number[] => Array.from({ length: max - min + 1 }, (_, i) => min + i);
const SIZES = range(GROUP_SIZE_MIN, GROUP_SIZE_MAX);
const COUNTS = range(GROUP_COUNT_MIN, GROUP_COUNT_MAX);

interface Props {
  value: Grouping;
  /** いまの入る人の数 */
  poolCount: number;
  disabled: boolean;
  onPick: (grouping: Grouping) => void;
}

/**
 * 脇の「組の分け方」（#940）。組の人数とグループの数の 2 つの並びで、押せるのはどちらか 1 つ。
 * 部品は選ぶ人数（`PickCountPicker`）と同じ副のボタンに `aria-pressed`。
 * **各組 2 人以上にできないグループの数は押せない**。組の人数は、入る人が後から増えることがあるので押せる
 * （足りなければ一言が「{n} 人から分けられます」と言う）。
 */
export function GroupingPicker({ value, poolCount, disabled, onPick }: Props) {
  const rows = [
    { by: 'size' as const, label: GROUP_SIZE_LABEL, options: SIZES, text: groupSizeOption },
    { by: 'count' as const, label: GROUP_COUNT_LABEL, options: COUNTS, text: groupCountOption },
  ];
  return (
    <>
      {rows.map((row) => (
        <div key={row.by} className="roulette-pick">
          <p id={`roulette-group-${row.by}-label`} className="roulette-pick-label">
            {row.label}
          </p>
          <div
            className={`roulette-pick-options${row.by === 'count' ? ' roulette-pick-options--five' : ''}`}
            role="group"
            aria-labelledby={`roulette-group-${row.by}-label`}
          >
            {row.options.map((n) => (
              <button
                key={n}
                type="button"
                className="ui-button ui-button--secondary ui-button--sm"
                aria-pressed={value.by === row.by && value.value === n}
                disabled={disabled || (row.by === 'count' && groupSizesOf(poolCount, { by: 'count', value: n }) === null)}
                onClick={() => onPick({ by: row.by, value: n })}
              >
                {row.text(n)}
              </button>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
