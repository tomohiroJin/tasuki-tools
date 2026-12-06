/**
 * ダイスの見た目の選択（#725 3D の Task 7・2026-12-07 に「軽い表示にする」のチェック 1 つから 3 つの選択へ）。
 * 3D を描いているときだけ出す（数字の盤では意味が無い）。`select` なので、押せる大きさ（44px）・読み上げ・矢印キーは部品が持つ。
 * ラベルは `htmlFor` で結ぶ（`select` を `label` の中に入れると、選択肢の字までラベルの名前に混ざる）。説明は `aria-describedby` で結ぶ。
 * 見た目は文言ではなく状態で持つ（`'standard'`・`'crystal'`・`'lite'`）。
 */
import { useId } from 'react';
import { QUALITY_HINT, QUALITY_LABEL, QUALITY_OPTION_LABELS } from '../copy-stage';
import { STAGE_QUALITIES, type StageQuality } from './types';

export interface QualityToggleProps {
  readonly quality: StageQuality;
  readonly onChange: (quality: StageQuality) => void;
}

const isQuality = (value: string): value is StageQuality => (STAGE_QUALITIES as readonly string[]).includes(value);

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
        value={quality}
        aria-describedby={hintId}
        onChange={(event) => {
          if (isQuality(event.target.value)) onChange(event.target.value);
        }}
      >
        {STAGE_QUALITIES.map((value) => (
          <option key={value} value={value}>
            {QUALITY_OPTION_LABELS[value]}
          </option>
        ))}
      </select>
      <p id={hintId} className="dice-hint">
        {QUALITY_HINT}
      </p>
    </div>
  );
}
