/**
 * ダイスの見た目の選び（#725 3D の Task 7・#913 で「軽い」を材質と分けた）。材質の選択と、「軽い表示にする」のチェック。
 * 3D を描いているときだけ出す（数字の盤では意味が無い）。`select` なので、押せる大きさ（44px）・読み上げ・矢印キーは部品が持つ。
 * 選択のラベルは `htmlFor` で結ぶ（`select` を `label` の中に入れると、選択肢の字までラベルの名前に混ざる）。軽い表示の説明は `aria-describedby` で結ぶ。
 * 見た目は文言ではなく状態で持つ（`StageQuality`）。片方を変えても、もう片方は変えない。
 */
import { useId } from 'react';
import { LITE_HINT, LITE_LABEL, MATERIAL_LABELS, QUALITY_LABEL } from '../copy-stage';
import { DICE_MATERIALS, type DiceMaterial, type StageQuality } from './types';

export interface QualityToggleProps {
  readonly quality: StageQuality;
  readonly onChange: (quality: StageQuality) => void;
}

const isMaterial = (value: string): value is DiceMaterial => (DICE_MATERIALS as readonly string[]).includes(value);

export function QualityToggle({ quality, onChange }: QualityToggleProps) {
  const baseId = useId();
  const selectId = `${baseId}-select`;
  const hintId = `${baseId}-hint`;
  return (
    <div className="dice-quality">
      <label htmlFor={selectId}>{QUALITY_LABEL}</label>
      <select
        id={selectId}
        className="ui-select"
        value={quality.material}
        onChange={(event) => {
          if (isMaterial(event.target.value)) onChange({ ...quality, material: event.target.value });
        }}
      >
        {DICE_MATERIALS.map((value) => (
          <option key={value} value={value}>
            {MATERIAL_LABELS[value]}
          </option>
        ))}
      </select>
      <label className="dice-lite">
        <input type="checkbox" checked={quality.lite} aria-describedby={hintId} onChange={(event) => onChange({ ...quality, lite: event.target.checked })} />
        {LITE_LABEL}
      </label>
      <p id={hintId} className="dice-hint">
        {LITE_HINT}
      </p>
    </div>
  );
}
