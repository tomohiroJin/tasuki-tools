/**
 * 振る欄（#725 設計 §4.1・§4.2・§12.2）。**ボタンが主役で、記法は近道**。
 *
 * - 組んでいる式は 1 つ（`Draft`）。ボタンと記法の欄は同じ式を指し、ボタンで式が変わると欄の文字を書き直す
 * - 欄を打つと `fromNotation` で読み、読めれば式を差し替える。読めない間は最後に読めた式を保つ
 *   （その間にボタンを押すと、最後に読めた式に足して欄を書き直す）。エラーの文言は送信か欄から離れたときに出す
 * - 自分の振りが転がっている間は「振る」を押せない（式はボタンで組める。サーバーが `DICE_STILL_ROLLING` で拒むのを先に止める）
 * - 振った後も式は残す。振ったとき、面ごとの色の並びを覚えた色へ重ね、端末にも書く（開いたときに端末から読む）
 */
import { useId, useState, type FormEvent } from 'react';
import { diceErrorMessageFor, validateSpec, type RollSpec } from '@tasuki/dice-core';
import { CLEAR_BUTTON_INPUT, ROLL_BUTTON, ROLLING_HINT, SECRET_LABEL } from '../copy-input';
import {
  addColorVariant,
  addDie,
  emptyDraft,
  fromNotation,
  notationOf,
  rememberColors,
  removeDie,
  setTermColor,
  shiftModifier,
  type Draft,
} from '../input/draft';
import { applyPreset } from '../input/presets';
import { loadFaceColors, saveRolledColors } from '../storage/dice-colors';
import { DicePreview } from './input/DicePreview';
import { FaceButtons } from './input/FaceButtons';
import { ModifierControl } from './input/ModifierControl';
import { NotationField } from './input/NotationField';
import { PresetList } from './input/PresetList';

export interface RollFormProps {
  /** 接続中か（切断中は押させない） */
  readonly canOperate: boolean;
  /** 自分の振りが転がっている */
  readonly rolling: boolean;
  readonly onRoll: (spec: RollSpec, secret: boolean) => void;
}

export function RollForm({ canOperate, rolling, onRoll }: RollFormProps) {
  // 開いたときに端末から面ごとの色の並びを読む（読めなければ空＝既定の順。読み込みは 1 回だけ）
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(loadFaceColors()));
  const [text, setText] = useState('');
  const [secret, setSecret] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errorId = useId();

  /** ボタンで式を変える。欄の文字は式から書き直す */
  const apply = (next: Draft): void => {
    setDraft(next);
    setText(notationOf(next));
    setError(null);
  };

  const typeNotation = (value: string): void => {
    setText(value);
    setError(null);
    const parsed = fromNotation(draft, value);
    if (parsed.isOk()) setDraft(parsed.value);
  };

  const leaveNotation = (): void => {
    const parsed = fromNotation(draft, text);
    if (parsed.isErr()) setError(diceErrorMessageFor(parsed.error.code));
  };

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (!canOperate || rolling) return;
    const parsed = fromNotation(draft, text);
    if (parsed.isErr()) {
      setError(diceErrorMessageFor(parsed.error.code));
      return;
    }
    const valid = validateSpec(draft.spec);
    if (valid.isErr()) {
      setError(diceErrorMessageFor(valid.error.code));
      return;
    }
    setError(null);
    onRoll(valid.value, secret);
    // 端末に覚えるのは振ったときだけ（読めない保存・書けない端末では書かない。失敗は知らせず、このタブの中では覚える）
    saveRolledColors(valid.value);
    setDraft((current) => ({ ...current, faceColors: rememberColors(current.faceColors, valid.value) }));
  };

  return (
    <form className="dice-form" onSubmit={submit} noValidate>
      <PresetList onPick={(preset) => apply(applyPreset(draft, preset))} />
      <FaceButtons draft={draft} onAdd={(sides) => apply(addDie(draft, sides))} onRemove={(sides) => apply(removeDie(draft, sides))} />
      <ModifierControl draft={draft} onShift={(delta) => apply(shiftModifier(draft, delta))} />
      <DicePreview
        draft={draft}
        onColor={(index, color) => apply(setTermColor(draft, index, color))}
        onVariant={(index) => apply(addColorVariant(draft, index))}
      />
      <NotationField value={text} invalid={error !== null} errorId={errorId} onChange={typeNotation} onBlur={leaveNotation} />
      <label className="dice-secret">
        <input type="checkbox" checked={secret} onChange={(event) => setSecret(event.target.checked)} />
        {SECRET_LABEL}
      </label>
      {/* 知らせの置き場は 1 か所。文言が無くても 1 行分の高さを持ち、出入りで下の「振る」が動かない */}
      <div className="dice-notice" data-slot="dice-notice">
        {error !== null ? (
          <p id={errorId} className="dice-notice-text ui-note ui-note--error" role="alert">
            {error}
          </p>
        ) : (
          rolling && <p className="dice-notice-text dice-hint ui-note">{ROLLING_HINT}</p>
        )}
      </div>
      {/* 操作の帯はフォームの最後の子（狭い幅では下端に留まる。「振る」は帯の最後） */}
      <div className="ui-actions ui-actions--dock">
        <button type="button" className="ui-button ui-button--secondary" onClick={() => apply(emptyDraft(draft.faceColors))}>
          {CLEAR_BUTTON_INPUT}
        </button>
        <button type="submit" className="ui-button ui-button--lg" disabled={!canOperate || rolling}>
          {ROLL_BUTTON}
        </button>
      </div>
    </form>
  );
}
