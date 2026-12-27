/**
 * 区切りの「作業名と種類」の 2 欄。抜けを足す欄（`InsertForm`）と区切りを直す欄（`SegmentEditor`）が使う。
 * 休憩は作業名を持たないので、名前の欄は空にして無効にする（打った字は親が持ち、作業へ戻すと出直す）。
 * 並べる行（`.track-editor-row`）は親が持つ。
 */
import { useId } from 'react';
import { MAX_LABEL_INPUT, type SegmentKind } from '@tasuki/track-core';
import { EDIT_KIND_FIELD, EDIT_NAME_FIELD, KIND_BREAK, KIND_WORK } from '../copy';

interface Props {
  label: string;
  kind: SegmentKind;
  onLabelChange: (label: string) => void;
  onKindChange: (kind: SegmentKind) => void;
}

export function NameKindFields({ label, kind, onLabelChange, onKindChange }: Props) {
  const nameId = useId();
  const kindId = useId();
  return (
    <>
      <div className="track-field">
        <label htmlFor={nameId}>{EDIT_NAME_FIELD}</label>
        <input
          id={nameId}
          className="ui-input"
          type="text"
          value={kind === 'break' ? '' : label}
          maxLength={MAX_LABEL_INPUT}
          disabled={kind === 'break'}
          autoComplete="off"
          onChange={(event) => onLabelChange(event.target.value)}
        />
      </div>
      <div className="track-field">
        <label htmlFor={kindId}>{EDIT_KIND_FIELD}</label>
        <select id={kindId} className="ui-select" value={kind} onChange={(event) => onKindChange(event.target.value === 'break' ? 'break' : 'work')}>
          <option value="work">{KIND_WORK}</option>
          <option value="break">{KIND_BREAK}</option>
        </select>
      </div>
    </>
  );
}
