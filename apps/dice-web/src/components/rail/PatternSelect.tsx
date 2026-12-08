/**
 * 保存したパターンを選ぶ欄（狭い幅・#769 設計 §2.2）。件数と名前の長さに左右されない 1 つの `select`。
 * 選ぶと式を置き換え、欄は「選ぶ」に戻る（同じパターンをもう一度選べる）。ラベルは `htmlFor` で結ぶ（選択肢の字が名前に混ざらない）。
 */
import { useId } from 'react';
import { PATTERNS_HEADING, PATTERN_SELECT_PLACEHOLDER } from '../../copy-input';
import { patternLabel, type Pattern } from '../../input/patterns';

export interface PatternSelectProps {
  readonly items: readonly Pattern[];
  readonly onPick: (pattern: Pattern) => void;
}

export function PatternSelect({ items, onPick }: PatternSelectProps) {
  const selectId = useId();
  return (
    <div className="dice-pick-field">
      <label htmlFor={selectId}>{PATTERNS_HEADING}</label>
      <select
        id={selectId}
        className="ui-select"
        value=""
        onChange={(event) => {
          const picked = items.find((pattern) => pattern.id === event.target.value);
          if (picked !== undefined) onPick(picked);
        }}
      >
        <option value="">{PATTERN_SELECT_PLACEHOLDER}</option>
        {items.map((pattern) => (
          <option key={pattern.id} value={pattern.id}>
            {patternLabel(pattern)}
          </option>
        ))}
      </select>
    </div>
  );
}
