/**
 * ダイスの目の表記の選び（#914）。「ダイスの見た目」（`QualityToggle`）の隣に出す。3D を描いているときだけ出す。
 * `select` なので、押せる大きさ（44px）・読み上げ・矢印キーは部品が持つ。
 */
import { useId } from 'react';
import { NUMERALS_LABEL, NUMERALS_OPTIONS } from '../copy-stage';
import { DICE_NUMERALS, type DiceNumerals } from './types';

export interface NumeralsSelectProps {
  readonly numerals: DiceNumerals;
  readonly onChange: (numerals: DiceNumerals) => void;
}

const isNumerals = (value: string): value is DiceNumerals => (DICE_NUMERALS as readonly string[]).includes(value);

export function NumeralsSelect({ numerals, onChange }: NumeralsSelectProps) {
  const selectId = useId();
  return (
    <div className="dice-quality">
      <label htmlFor={selectId}>{NUMERALS_LABEL}</label>
      <select
        id={selectId}
        className="ui-select"
        value={numerals}
        onChange={(event) => {
          if (isNumerals(event.target.value)) onChange(event.target.value);
        }}
      >
        {DICE_NUMERALS.map((value) => (
          <option key={value} value={value}>
            {NUMERALS_OPTIONS[value]}
          </option>
        ))}
      </select>
    </div>
  );
}
