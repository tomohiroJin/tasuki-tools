/**
 * 選ぶだけの組み合わせ（#725 設計 §12.2）。押すと式を置き換える（足し込まない）。
 */
import { useId } from 'react';
import { PRESETS_HEADING } from '../../copy-input';
import { PRESETS, type Preset } from '../../input/presets';

export interface PresetListProps {
  readonly onPick: (preset: Preset) => void;
}

export function PresetList({ onPick }: PresetListProps) {
  const headingId = useId();
  return (
    <section className="dice-block ui-stack ui-stack--tight" data-slot="dice-presets" aria-labelledby={headingId}>
      <h2 id={headingId} className="dice-block-heading">
        {PRESETS_HEADING}
      </h2>
      <ul className="dice-presets">
        {PRESETS.map((preset) => (
          <li key={`${preset.count}D${preset.sides}`}>
            <button type="button" className="ui-button ui-button--secondary ui-button--sm" onClick={() => onPick(preset)}>
              {`${preset.count}D${preset.sides}`}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
