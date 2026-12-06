/**
 * 軽量版の切り替え（#725 3D の Task 7）。チェックボックス 1 つ。3D を描いているときだけ出す（数字の盤では意味が無い）。
 * 説明は `aria-describedby` で結ぶ。品質は文言ではなく状態で持つ（`'crystal'`・`'lite'`）。
 */
import { useId } from 'react';
import { QUALITY_LITE_HINT, QUALITY_LITE_LABEL } from '../copy-stage';
import type { StageQuality } from './types';

export interface QualityToggleProps {
  readonly quality: StageQuality;
  readonly onChange: (quality: StageQuality) => void;
}

export function QualityToggle({ quality, onChange }: QualityToggleProps) {
  const hintId = useId();
  return (
    <div className="dice-quality">
      <label className="dice-quality-label">
        <input type="checkbox" checked={quality === 'lite'} aria-describedby={hintId} onChange={(event) => onChange(event.target.checked ? 'lite' : 'crystal')} />
        {QUALITY_LITE_LABEL}
      </label>
      <p id={hintId} className="dice-hint">
        {QUALITY_LITE_HINT}
      </p>
    </div>
  );
}
