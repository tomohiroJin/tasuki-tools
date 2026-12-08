/**
 * 始める形（#573・設計 §4.1）。問い・候補（2〜10 個。足す・消す）・ひな形・型・見え方を書いて「始める」。
 *
 * - 送る前に前後の空白を落とす（`openInputOf`）。空・長さ・重複は送らずに理由を示す。長さと重複は書いている途中から、
 *   空は「始める」を押してから出す（書き始めの空欄で責めない）。最後はサーバーの返事（エラーフレームの文言）を画面が出す
 * - 型と見え方は fieldset と legend で組んだラジオ。見え方の既定は匿名
 * - 送ってから返事が来るまで（`sending`）と切断中（`canOperate` が偽）は「始める」を押させない。Enter で送るときも同じ判断を通す
 */
import { useId, useState, type FormEvent, type Ref } from 'react';
import { MAX_OPTION_LENGTH, MAX_QUESTION_LENGTH, VISIBILITIES } from '@tasuki/vote-core';
import {
  ADD_OPTION,
  BACK_TO_RESULT,
  KIND_LABEL,
  KIND_LEGEND,
  OPEN_BUTTON,
  OPEN_HEADING,
  OPTIONS_HINT,
  OPTIONS_LEGEND,
  PROBLEM_QUESTION_EMPTY,
  PROBLEMS_LABEL,
  QUESTION_HINT,
  QUESTION_LABEL,
  REMOVE_OPTION,
  REPLACE_NOTE,
  TEMPLATE_AB,
  TEMPLATE_AB_OPTIONS,
  TEMPLATE_YES_NO,
  TEMPLATE_YES_NO_OPTIONS,
  TEMPLATES_LABEL,
  VISIBILITY_HINT,
  VISIBILITY_LABEL,
  VISIBILITY_LEGEND,
  optionLabel,
  problemOptionDuplicate,
  problemOptionEmpty,
  problemOptionLong,
  problemQuestionLong,
  removeOptionLabel,
} from '../copy';
import {
  INITIAL_DRAFT,
  addOption,
  canAddOption,
  canRemoveOption,
  draftProblems,
  fillTemplate,
  isLiveProblem,
  openInputOf,
  removeOption,
  setOption,
  type Draft,
  type DraftProblem,
  type OpenInput,
} from '../draft';

interface Props {
  canOperate: boolean;
  sending: boolean;
  onOpen: (input: OpenInput) => void;
  /** 開票後に開いたときだけ渡す（結果の画面へ戻る。何も送らない） */
  onCancel?: (() => void) | undefined;
  headingRef?: Ref<HTMLHeadingElement> | undefined;
}

function problemText(problem: DraftProblem): string {
  switch (problem.kind) {
    case 'question-empty':
      return PROBLEM_QUESTION_EMPTY;
    case 'question-long':
      return problemQuestionLong(MAX_QUESTION_LENGTH);
    case 'option-empty':
      return problemOptionEmpty(problem.index + 1);
    case 'option-long':
      return problemOptionLong(problem.index + 1, MAX_OPTION_LENGTH);
    case 'option-duplicate':
      return problemOptionDuplicate(problem.index + 1);
  }
}

export function OpenForm({ canOperate, sending, onOpen, onCancel, headingRef }: Props) {
  const [draft, setDraft] = useState<Draft>(INITIAL_DRAFT);
  /** 「始める」を一度押した（空の問題も出す） */
  const [tried, setTried] = useState(false);
  const id = useId();
  const problems = draftProblems(draft);
  const shown = problems.filter((p) => tried || isLiveProblem(p));
  // 示している理由に当たる欄に印を付ける（読み上げで、どの欄を直すかが分かる。#573 のレビュー）
  const questionInvalid = shown.some((p) => p.kind === 'question-empty' || p.kind === 'question-long');
  const invalidOptions = new Set(shown.flatMap((p) => ('index' in p ? [p.index] : [])));
  const disabled = !canOperate || sending;

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (disabled) return;
    setTried(true);
    if (problems.length > 0) return;
    onOpen(openInputOf(draft));
  };

  return (
    <form className="ui-panel ui-stack vote-open" aria-labelledby={`${id}-heading`} onSubmit={submit} noValidate>
      <h2 id={`${id}-heading`} ref={headingRef} tabIndex={-1}>
        {OPEN_HEADING}
      </h2>
      {onCancel !== undefined && <p className="ui-note vote-hint">{REPLACE_NOTE}</p>}

      <div className="ui-stack ui-stack--tight">
        <label htmlFor={`${id}-question`}>{QUESTION_LABEL}</label>
        <input
          id={`${id}-question`}
          className="ui-input"
          type="text"
          value={draft.question}
          aria-describedby={`${id}-question-hint`}
          aria-invalid={questionInvalid || undefined}
          onChange={(e) => setDraft({ ...draft, question: e.target.value })}
        />
        <p id={`${id}-question-hint`} className="vote-hint">
          {QUESTION_HINT}
        </p>
      </div>

      <fieldset className="vote-fieldset ui-stack ui-stack--tight">
        <legend>{OPTIONS_LEGEND}</legend>
        <p className="vote-hint">{OPTIONS_HINT}</p>
        <div className="vote-templates" role="group" aria-label={TEMPLATES_LABEL}>
          <span className="vote-hint" aria-hidden="true">
            {TEMPLATES_LABEL}
          </span>
          <button type="button" className="ui-button ui-button--secondary ui-button--sm" onClick={() => setDraft(fillTemplate(draft, TEMPLATE_YES_NO_OPTIONS))}>
            {TEMPLATE_YES_NO}
          </button>
          <button type="button" className="ui-button ui-button--secondary ui-button--sm" onClick={() => setDraft(fillTemplate(draft, TEMPLATE_AB_OPTIONS))}>
            {TEMPLATE_AB}
          </button>
        </div>
        <ol className="vote-option-rows">
          {draft.options.map((option, index) => (
            // 欄は並びの位置で持つ（消すと後ろが詰まる。中身で鍵にすると同じ字の欄が重なる）
            <li key={index} className="vote-option-row">
              <input
                className="ui-input"
                type="text"
                aria-label={optionLabel(index + 1)}
                aria-invalid={invalidOptions.has(index) || undefined}
                value={option}
                onChange={(e) => setDraft(setOption(draft, index, e.target.value))}
              />
              <button
                type="button"
                className="ui-button ui-button--quiet ui-button--sm"
                aria-label={removeOptionLabel(index + 1)}
                disabled={!canRemoveOption(draft)}
                onClick={() => setDraft(removeOption(draft, index))}
              >
                {REMOVE_OPTION}
              </button>
            </li>
          ))}
        </ol>
        <div>
          <button type="button" className="ui-button ui-button--secondary ui-button--sm" disabled={!canAddOption(draft)} onClick={() => setDraft(addOption(draft))}>
            {ADD_OPTION}
          </button>
        </div>
      </fieldset>

      <fieldset className="vote-fieldset ui-stack ui-stack--tight">
        <legend>{KIND_LEGEND}</legend>
        {([false, true] as const).map((multiple) => (
          <label key={String(multiple)} className="vote-choice">
            <input type="radio" name={`${id}-kind`} checked={draft.multiple === multiple} onChange={() => setDraft({ ...draft, multiple })} />
            <span>{KIND_LABEL[multiple ? 'multiple' : 'single']}</span>
          </label>
        ))}
      </fieldset>

      <fieldset className="vote-fieldset ui-stack ui-stack--tight">
        <legend>{VISIBILITY_LEGEND}</legend>
        {VISIBILITIES.map((visibility) => (
          <label key={visibility} className="vote-choice">
            <input type="radio" name={`${id}-visibility`} checked={draft.visibility === visibility} onChange={() => setDraft({ ...draft, visibility })} />
            <span>{VISIBILITY_LABEL[visibility]}</span>
          </label>
        ))}
        <p className="vote-hint">{VISIBILITY_HINT[draft.visibility]}</p>
      </fieldset>

      {/* 理由は alert で読み上げる（目でしか分からないと、読み上げでは「始める」が何もしないように聞こえる。#573 のレビュー） */}
      {shown.length > 0 && (
        <div role="alert">
          <ul className="vote-problems" aria-label={PROBLEMS_LABEL}>
            {shown.map((problem) => (
              <li key={`${problem.kind}:${'index' in problem ? problem.index : ''}`} className="ui-note ui-note--error">
                {problemText(problem)}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="ui-actions">
        {onCancel !== undefined && (
          <button type="button" className="ui-button ui-button--quiet" onClick={onCancel}>
            {BACK_TO_RESULT}
          </button>
        )}
        <button type="submit" className="ui-button ui-button--lg" disabled={disabled}>
          {OPEN_BUTTON}
        </button>
      </div>
    </form>
  );
}
