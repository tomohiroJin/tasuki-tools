/**
 * 始める形（#573・設計 §4.1・#765 の得票板）。**問いは書かなくてよい**。ひな形を 1 回押すだけで投票が始まる。
 *
 * - 板: 問い（任意。例と添え書き）・始め方（ひな形で始める／自分で書く）。ひな形は押すとその場で `onOpen`（問い・選び方・見え方はその時点の欄の値）。
 *   自分で書くは、候補（2 個以上。上限は選び方で違う・足す・消す）を書いて「始める」
 * - 脇: 選び方（1 つ／いくつでも／持ち票と 1 人の票の数）と見え方（匿名／記名）。`role="group"` の箱と見出しの字で組んだラジオ。既定は 1 つ選ぶ・匿名。要約（「1 つ選ぶ・匿名」）を見出しの行に常に出し、たためる
 * - 直前が持ち票のとき（`previousDots`）は、持ち票と票の数を引き継ぎ「自分で書く」で開く（ひな形の候補が持ち票で始まらないように）。見え方は引き継がない
 * - 送る前に前後の空白を落とす。長さと重複は書いている途中から、空の候補は「始める」を押してから出す。最後はサーバーの返事（エラーフレームの文言）を画面が出す
 * - 送ってから返事が来るまで（`sending`）と切断中（`canOperate` が偽）は押させない。Enter で送るときも同じ判断を通す
 */
import { ExportSpace } from './ExportSpace';
import { useEffect, useId, useState, type FormEvent, type Ref } from 'react';
import { MAX_DOTS, MAX_OPTION_LENGTH, MAX_OPTIONS, MAX_QUESTION_LENGTH, VISIBILITIES } from '@tasuki/vote-core';
import {
  ADD_OPTION,
  BACK_TO_RESULT,
  DOTS_BEFORE,
  DOTS_GROUP,
  DOTS_KIND,
  DOTS_LESS,
  DOTS_MORE,
  DOTS_NOTE,
  MINUS_MARK,
  PLUS_MARK,
  COUNT_UNIT,
  dotsSummary,
  optionsHint,
  problemTooManyOptions,
  KIND_LABEL,
  KIND_LEGEND,
  MODE_OWN,
  MODE_TEMPLATE,
  OPEN_BUTTON,
  OPEN_HEADING,
  OPEN_LEAD,
  OPEN_SIDE_HEADING,
  OPEN_SIDE_NOTE,
  OPEN_SIDE_SUMMARY,
  OPTION_PLACEHOLDERS,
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
  TEMPLATE_ENTER_NOTE,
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
  maxOptionsOf,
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
  /** 直前の投票が持ち票だったときの票の数 */
  previousDots?: number | undefined;
  headingRef?: Ref<HTMLHeadingElement> | undefined;
}

function problemText(problem: DraftProblem): string {
  switch (problem.kind) {
    case 'too-many-options':
      return problemTooManyOptions(MAX_OPTIONS);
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

const DEFAULT_DOTS = 3;
const KINDS = ['single', 'multiple', 'dots'] as const;

/** 板の下に脇を積む狭い幅（64rem 未満）か。`matchMedia` を持たない環境は広い幅として扱う */
const NARROW_QUERY = '(width < 64rem)';
function isNarrow(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(NARROW_QUERY).matches;
}

export function OpenForm({ canOperate, sending, onOpen, onCancel, previousDots, headingRef }: Props) {
  const [draft, setDraft] = useState<Draft>(() => (previousDots === undefined ? INITIAL_DRAFT : { ...INITIAL_DRAFT, dots: previousDots }));
  /** 「始める」（または、ひな形）を一度押した（空の候補の問題も出す） */
  const [tried, setTried] = useState(false);
  const [mode, setMode] = useState<'template' | 'own'>(previousDots === undefined ? 'template' : 'own');
  // 持ち票の数（ほかの選び方へ移っても覚えておく）
  const [dotCount, setDotCount] = useState(previousDots ?? DEFAULT_DOTS);
  // 脇の「選び方と見え方」は、広い幅（右の脇）では開き、狭い幅（板の下）では要約の 1 行（「1 つ選ぶ・匿名」）にたたむ。
  // 狭い幅で脇まで開くと、作る段階だけ板の下が長くなり、段階の間で全体の高さが跳ねる
  const [sideOpen, setSideOpen] = useState(() => !isNarrow());
  // ひな形で始めるまま問いの欄で Enter を押した（Enter では始まらないので、案内を出す）
  const [enterNote, setEnterNote] = useState(false);
  const id = useId();
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(NARROW_QUERY);
    // 幅の段（64rem）をまたいだら、その段の既定（広い幅は開く・狭い幅はたたむ）に合わせる（右の脇に要約だけが残らないように）
    const onChange = (): void => setSideOpen(!query.matches);
    query.addEventListener('change', onChange);
    // 初回の読みから購読までの間に届いた change は落ちるので、購読の直後に合わせ直す（まだ誰も開閉していない）
    onChange();
    return () => query.removeEventListener('change', onChange);
  }, []);
  const problems = draftProblems(draft);
  // ひな形で始めるときは候補を見ない（ひな形の候補は検証済み）。問いの長さだけを見る
  const relevant = mode === 'template' ? problems.filter((p) => p.kind === 'question-long') : problems;
  const shown = relevant.filter((p) => tried || isLiveProblem(p));
  // 示している理由に当たる欄に印を付ける（読み上げで、どの欄を直すかが分かる。#573 のレビュー）
  const questionInvalid = shown.some((p) => p.kind === 'question-long');
  const invalidOptions = new Set(shown.flatMap((p) => ('index' in p ? [p.index] : [])));
  const disabled = !canOperate || sending;
  const kind = draft.dots !== undefined ? 'dots' : draft.multiple ? 'multiple' : 'single';
  const kindLabel = (value: (typeof KINDS)[number]): string => (value === 'dots' ? DOTS_KIND : KIND_LABEL[value]);

  const chooseKind = (value: (typeof KINDS)[number]): void =>
    setDraft({ ...draft, multiple: value === 'multiple', dots: value === 'dots' ? dotCount : undefined });

  const stepDots = (delta: number): void => {
    const next = Math.min(MAX_DOTS, Math.max(1, dotCount + delta));
    setDotCount(next);
    setDraft({ ...draft, dots: next });
  };

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (disabled) return;
    if (mode !== 'own') {
      setEnterNote(true);
      return;
    }
    setTried(true);
    if (problems.length > 0) return;
    onOpen(openInputOf(draft));
  };

  /** ひな形を 1 回押すだけで始める（問いは空でもよい） */
  const startWith = (template: Template): void => {
    if (disabled) return;
    // `tried` は立てない（立てると、自分で書くへ切り替えたとき、押す前に空の候補の理由が alert に出る）。
    // 問いの長さの理由は、押す前から出ている（`isLiveProblem`）
    if (questionProblem(draft.question) !== null) return;
    onOpen(templateInputOf(draft, template.options));
  };

  return (
    <form className="vote-stage vote-open" data-stage="form" aria-labelledby={`${id}-heading`} onSubmit={submit} noValidate>
      <div className="vote-board">
        <div className="vote-head">
          {/* 段階の札・見出し・短い説明を 1 行にまとめる（見出しは区画の名前。大きな見出しにして「問い」の欄と役割が重ならないようにする） */}
          <div className="vote-stagebar">
            <span className="vote-pill" data-live="false">
              {STAGE_FORM}
            </span>
            <h2 id={`${id}-heading`} ref={headingRef} tabIndex={-1} className="vote-stagetitle">
              {OPEN_HEADING}
            </h2>
            {onCancel === undefined && <span className="vote-lead">{OPEN_LEAD}</span>}
            {/* 開票の後に開いたときだけ、結果へ戻る口を段階の行の右端に置く（下の操作の帯を、作る・投票中・開票で同じ高さに保つ） */}
            {onCancel !== undefined && (
              <button type="button" className="ui-button ui-button--quiet ui-button--sm vote-back" onClick={onCancel}>
                {BACK_TO_RESULT}
              </button>
            )}
          </div>
        </div>

        <div className="vote-board-body">
          <div className="vote-form-main">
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
                  <input
                    className="vote-native"
                    type="radio"
                    name={`${id}-mode`}
                    checked={mode === value}
                    onChange={() => {
                      setMode(value);
                      setEnterNote(false);
                    }}
                  />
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
                        {/* 候補の並びは、どの幅でも隠さない（押すとすぐ始まるので、押す前に中身が分かるように） */}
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
              <div role="group" aria-labelledby={`${id}-options-legend`} className="vote-own">
                <div className="vote-own-head">
                  <p className="vote-own-title">
                    <span id={`${id}-options-legend`} className="vote-legend">
                      {OPTIONS_LEGEND}
                    </span>
                    <span className="vote-hint">{optionsHint(maxOptionsOf(draft))}</span>
                  </p>
                  <button type="button" className="ui-button ui-button--secondary ui-button--sm" disabled={!canAddOption(draft)} onClick={() => setDraft(addOption(draft))}>
                    {ADD_OPTION}
                  </button>
                </div>
                <ol className="vote-option-rows" data-many={draft.options.length > 6 ? 'true' : 'false'}>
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
          </div>

          <div className="vote-foot">
            <p role="status" className="vote-foot-note">
              {mode === 'own' ? OWN_NOTE : enterNote ? TEMPLATE_ENTER_NOTE : TEMPLATE_FOOT_NOTE}
              {onCancel !== undefined && <span className="vote-foot-warn">{REPLACE_NOTE}</span>}
            </p>
            {mode === 'own' && (
              <button type="submit" className="ui-button ui-button--lg" disabled={disabled}>
                {OPEN_BUTTON}
              </button>
            )}
          </div>
        </div>
      </div>

      <aside className="vote-side" aria-labelledby={`${id}-side`}>
        <h2 id={`${id}-side`}>{OPEN_SIDE_HEADING}</h2>
        <details className="vote-more" open={sideOpen} onToggle={(e) => setSideOpen(e.currentTarget.open)}>
          <summary>
            <span>{OPEN_SIDE_SUMMARY}</span>
            <b>{kindVisibilitySummary(draft.dots === undefined ? kindLabel(kind) : dotsSummary(draft.dots), VISIBILITY_LABEL[draft.visibility])}</b>
          </summary>
          <div className="vote-opts">
            <div role="group" aria-labelledby={`${id}-kind-legend`} className="vote-fieldset--seg">
              <span id={`${id}-kind-legend`} className="vote-legend">
                {KIND_LEGEND}
              </span>
              <div className="vote-seg vote-seg--kind">
                {KINDS.map((value) => (
                  <label key={value} className="vote-choice">
                    <input className="vote-native" type="radio" name={`${id}-kind`} checked={kind === value} onChange={() => chooseKind(value)} />
                    <span>{kindLabel(value)}</span>
                  </label>
                ))}
              </div>
              {draft.dots !== undefined && (
                <>
                  <div role="group" aria-label={DOTS_GROUP} className="vote-dots-setting">
                    <span>{DOTS_BEFORE}</span>
                    {/* 端では aria-disabled（disabled にすると、押していた人のフォーカスが外れる） */}
                    <button type="button" className="ui-button ui-button--secondary vote-step-btn" aria-label={DOTS_LESS} aria-disabled={draft.dots <= 1} onClick={() => stepDots(-1)}>
                      {MINUS_MARK}
                    </button>
                    <output className="vote-dots-count">{draft.dots}</output>
                    <button type="button" className="ui-button ui-button--secondary vote-step-btn" aria-label={DOTS_MORE} aria-disabled={draft.dots >= MAX_DOTS} onClick={() => stepDots(1)}>
                      {PLUS_MARK}
                    </button>
                    <span>{COUNT_UNIT}</span>
                  </div>
                  <p className="vote-hint">{DOTS_NOTE}</p>
                </>
              )}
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
        {/* 末尾（一言）。開票の後の持ち出しと同じ高さの見えない場所を同じ格子の同じ場所に重ねる（#766 の 9 回目） */}
        <div className="vote-side-tail">
          <div className="vote-side-tail-main">
            <p className="vote-hint">{OPEN_SIDE_NOTE}</p>
          </div>
          <ExportSpace bandOnly />
        </div>
      </aside>
    </form>
  );
}
