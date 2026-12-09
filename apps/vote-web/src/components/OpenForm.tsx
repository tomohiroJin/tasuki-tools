/**
 * 始める形（#573・設計 §4.1・#765 の得票板）。**問いは書かなくてよい**。ひな形を 1 回押すだけで投票が始まる。
 *
 * - 板: 問い（任意。例と添え書き）・始め方（ひな形で始める／自分で書く）。ひな形は押すとその場で `onOpen`（問い・選び方・見え方はその時点の欄の値）。
 *   自分で書くは、候補（2〜10 個・足す・消す）を書いて「始める」
 * - 脇: 選び方（1 つ／いくつでも）と見え方（匿名／記名）。fieldset と legend で組んだラジオ。既定は 1 つ選ぶ・匿名。要約（「1 つ選ぶ・匿名」）を見出しの行に常に出し、たためる
 * - 送る前に前後の空白を落とす。長さと重複は書いている途中から、空の候補は「始める」を押してから出す。最後はサーバーの返事（エラーフレームの文言）を画面が出す
 * - 送ってから返事が来るまで（`sending`）と切断中（`canOperate` が偽）は押させない。Enter で送るときも同じ判断を通す
 */
import { useId, useState, type FormEvent, type Ref } from 'react';
import { MAX_OPTION_LENGTH, MAX_QUESTION_LENGTH, VISIBILITIES } from '@tasuki/vote-core';
import {
  ADD_OPTION,
  BACK_TO_RESULT,
  KIND_LABEL,
  KIND_LEGEND,
  MODE_OWN,
  MODE_TEMPLATE,
  OPEN_BUTTON,
  OPEN_HEADING,
  OPEN_SIDE_HEADING,
  OPEN_SIDE_NOTE,
  OPEN_SIDE_SUMMARY,
  OPTION_PLACEHOLDERS,
  OPTIONS_HINT,
  OPTIONS_LEGEND,
  OWN_NOTE,
  PROBLEMS_LABEL,
  QUESTION_HINT,
  QUESTION_LABEL,
  QUESTION_OPTIONAL,
  QUESTION_PLACEHOLDER,
  REMOVE_OPTION,
  REPLACE_NOTE,
  STAGE_FORM,
  START_MODE_LEGEND,
  TEMPLATE_FOOT_NOTE,
  TEMPLATE_NOTE,
  TEMPLATE_OPTIONS_SEPARATOR,
  TEMPLATES_LABEL,
  VISIBILITY_HINT,
  VISIBILITY_LABEL,
  VISIBILITY_LEGEND,
  kindVisibilitySummary,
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
  isLiveProblem,
  openInputOf,
  questionProblem,
  removeOption,
  setOption,
  templateInputOf,
  type Draft,
  type DraftProblem,
  type OpenInput,
} from '../draft';
import { TEMPLATES, type Template } from '../templates';
import { Thumb } from './marks';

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
  /** 「始める」（または、ひな形）を一度押した（空の候補の問題も出す） */
  const [tried, setTried] = useState(false);
  const [mode, setMode] = useState<'template' | 'own'>('template');
  // 脇は板の下（狭い幅）でも右（広い幅）でも最初は開いておく。要約の 1 行（「1 つ選ぶ・匿名」）は、たたんだときにも残る
  const [sideOpen, setSideOpen] = useState(true);
  const id = useId();
  const problems = draftProblems(draft);
  // ひな形で始めるときは候補を見ない（ひな形の候補は検証済み）。問いの長さだけを見る
  const relevant = mode === 'template' ? problems.filter((p) => p.kind === 'question-long') : problems;
  const shown = relevant.filter((p) => tried || isLiveProblem(p));
  // 示している理由に当たる欄に印を付ける（読み上げで、どの欄を直すかが分かる。#573 のレビュー）
  const questionInvalid = shown.some((p) => p.kind === 'question-long');
  const invalidOptions = new Set(shown.flatMap((p) => ('index' in p ? [p.index] : [])));
  const disabled = !canOperate || sending;
  const kind = draft.multiple ? 'multiple' : 'single';

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (disabled || mode !== 'own') return;
    setTried(true);
    if (problems.length > 0) return;
    onOpen(openInputOf(draft));
  };

  /** ひな形を 1 回押すだけで始める（問いは空でもよい） */
  const startWith = (template: Template): void => {
    if (disabled) return;
    setTried(true);
    if (questionProblem(draft.question) !== null) return;
    onOpen(templateInputOf(draft, template.options));
  };

  return (
    <form className="vote-stage vote-open" data-stage="form" aria-labelledby={`${id}-heading`} onSubmit={submit} noValidate>
      <div className="vote-board">
        <div className="vote-head">
          <p className="vote-stagebar">
            <span className="vote-pill" data-live="false">
              {STAGE_FORM}
            </span>
            {onCancel !== undefined && <span>{REPLACE_NOTE}</span>}
          </p>
          <h2 id={`${id}-heading`} ref={headingRef} tabIndex={-1} className="vote-question">
            {OPEN_HEADING}
          </h2>
        </div>

        <div className="vote-board-body">
          <div className="vote-qfield">
            <div className="vote-qlabel">
              <label htmlFor={`${id}-question`}>{QUESTION_LABEL}</label>
              <span>{QUESTION_OPTIONAL}</span>
            </div>
            <input
              id={`${id}-question`}
              className="ui-input"
              type="text"
              value={draft.question}
              placeholder={QUESTION_PLACEHOLDER}
              aria-describedby={`${id}-question-hint`}
              aria-invalid={questionInvalid || undefined}
              onChange={(e) => setDraft({ ...draft, question: e.target.value })}
            />
            <p id={`${id}-question-hint`} className="vote-hint">
              {QUESTION_HINT}
            </p>
          </div>

          <fieldset className="vote-fieldset vote-tabs">
            <legend className="ui-visually-hidden">{START_MODE_LEGEND}</legend>
            {(['template', 'own'] as const).map((value) => (
              <label key={value} className="vote-tab">
                <input className="vote-native" type="radio" name={`${id}-mode`} checked={mode === value} onChange={() => setMode(value)} />
                <span>{value === 'template' ? MODE_TEMPLATE : MODE_OWN}</span>
              </label>
            ))}
          </fieldset>

          {mode === 'template' ? (
            <div className="ui-stack ui-stack--tight">
              <p className="vote-hint">{TEMPLATE_NOTE}</p>
              <ul className="vote-templates" role="group" aria-label={TEMPLATES_LABEL}>
                {TEMPLATES.map((template) => (
                  <li key={template.id} className="vote-tpl-li" data-wide={template.title.length >= 8 ? 'true' : 'false'}>
                    <button
                      type="button"
                      className="vote-tpl"
                      disabled={disabled}
                      aria-labelledby={`${id}-${template.id}-title`}
                      aria-describedby={`${id}-${template.id}-opts`}
                      onClick={() => startWith(template)}
                    >
                      <span id={`${id}-${template.id}-title`} className="vote-tpl-title">
                        {template.thumbs && <Thumb down={false} />}
                        {template.title}
                      </span>
                      <span id={`${id}-${template.id}-opts`} className="vote-tpl-opts">
                        {template.options.join(TEMPLATE_OPTIONS_SEPARATOR)}
                        {template.note !== undefined && `（${template.note}）`}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div role="group" aria-labelledby={`${id}-options-legend`} className="ui-stack ui-stack--tight">
              <span id={`${id}-options-legend`} className="vote-legend">
                {OPTIONS_LEGEND}
              </span>
              <p className="vote-hint">{OPTIONS_HINT}</p>
              <ol className="vote-option-rows">
                {draft.options.map((option, index) => (
                  // 欄は並びの位置で持つ（消すと後ろが詰まる。中身で鍵にすると同じ字の欄が重なる）
                  <li key={index} className="vote-option-row">
                    <input
                      className="ui-input"
                      type="text"
                      aria-label={optionLabel(index + 1)}
                      aria-invalid={invalidOptions.has(index) || undefined}
                      placeholder={OPTION_PLACEHOLDERS[index] ?? ''}
                      value={option}
                      onChange={(e) => setDraft(setOption(draft, index, e.target.value))}
                    />
                    <button
                      type="button"
                      className="ui-button ui-button--quiet"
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
                <button type="button" className="ui-button ui-button--secondary" disabled={!canAddOption(draft)} onClick={() => setDraft(addOption(draft))}>
                  {ADD_OPTION}
                </button>
              </div>
            </div>
          )}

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

          <div className="vote-foot">
            <p className="vote-foot-note">{mode === 'own' ? OWN_NOTE : TEMPLATE_FOOT_NOTE}</p>
            <div className="ui-actions">
              {onCancel !== undefined && (
                <button type="button" className="ui-button ui-button--quiet" onClick={onCancel}>
                  {BACK_TO_RESULT}
                </button>
              )}
              {mode === 'own' && (
                <button type="submit" className="ui-button ui-button--lg" disabled={disabled}>
                  {OPEN_BUTTON}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <aside className="vote-side" aria-labelledby={`${id}-side`}>
        <h2 id={`${id}-side`}>{OPEN_SIDE_HEADING}</h2>
        <details className="vote-more" open={sideOpen} onToggle={(e) => setSideOpen(e.currentTarget.open)}>
          <summary>
            <span>{OPEN_SIDE_SUMMARY}</span>
            <b>{kindVisibilitySummary(KIND_LABEL[kind], VISIBILITY_LABEL[draft.visibility])}</b>
          </summary>
          <div className="vote-opts">
            <div role="group" aria-labelledby={`${id}-kind-legend`} className="vote-fieldset--seg">
              <span id={`${id}-kind-legend`} className="vote-legend">
                {KIND_LEGEND}
              </span>
              <div className="vote-seg">
                {([false, true] as const).map((multiple) => (
                  <label key={String(multiple)} className="vote-choice">
                    <input className="vote-native" type="radio" name={`${id}-kind`} checked={draft.multiple === multiple} onChange={() => setDraft({ ...draft, multiple })} />
                    <span>{KIND_LABEL[multiple ? 'multiple' : 'single']}</span>
                  </label>
                ))}
              </div>
            </div>
            <div role="group" aria-labelledby={`${id}-visibility-legend`} className="vote-fieldset--seg">
              <span id={`${id}-visibility-legend`} className="vote-legend">
                {VISIBILITY_LEGEND}
              </span>
              <div className="vote-seg">
                {VISIBILITIES.map((visibility) => (
                  <label key={visibility} className="vote-choice">
                    <input className="vote-native" type="radio" name={`${id}-visibility`} checked={draft.visibility === visibility} onChange={() => setDraft({ ...draft, visibility })} />
                    <span>{VISIBILITY_LABEL[visibility]}</span>
                  </label>
                ))}
              </div>
              <p className="vote-hint">{VISIBILITY_HINT[draft.visibility]}</p>
            </div>
          </div>
        </details>
        <p className="vote-hint">{OPEN_SIDE_NOTE}</p>
      </aside>
    </form>
  );
}
