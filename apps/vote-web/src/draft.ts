/**
 * 始める形の下書き（#573・設計 §4.1）。純粋な判断だけを持つ（画面の状態は `OpenForm` が持つ）。
 *
 * - 前後の空白を落としてから、空・長さ・重複を見る。**問いは空でもよい**（#765: 問い無しで始められる。上限だけを見る）。長さは書記素でなく UTF-16 の長さ（`String#length`。wire の上限と同じ物差し）
 * - 上限の数の正本は vote-core（`limits.ts`）。ここで写さない
 * - 画面で先に示すのは目安で、最後はサーバーの返事（エラーフレームの文言）を出す
 */
import { MAX_OPTION_LENGTH, MAX_OPTIONS, MAX_QUESTION_LENGTH, MIN_OPTIONS, type Visibility } from '@tasuki/vote-core';

export interface Draft {
  readonly question: string;
  readonly options: readonly string[];
  readonly multiple: boolean;
  readonly visibility: Visibility;
}

/** `vote.open` で送る中身（前後の空白を落とした後） */
export interface OpenInput {
  readonly question: string;
  readonly options: readonly string[];
  readonly multiple: boolean;
  readonly visibility: Visibility;
}

/** 最初の下書き。見え方の既定は匿名（設計 §3 の 3） */
export const INITIAL_DRAFT: Draft = { question: '', options: ['', ''], multiple: false, visibility: 'anonymous' };

export type DraftProblem =
  | { readonly kind: 'question-long' }
  | { readonly kind: 'option-empty'; readonly index: number }
  | { readonly kind: 'option-long'; readonly index: number }
  | { readonly kind: 'option-duplicate'; readonly index: number };

/** 問いの問題（長すぎるだけ。空は問い無しで、問題にしない） */
export function questionProblem(question: string): DraftProblem | null {
  return question.trim().length > MAX_QUESTION_LENGTH ? { kind: 'question-long' } : null;
}

/** 下書きの問題を、問い → 候補の順に並べる。候補の重複は、前に同じ候補がある後の方に付ける（空どうしは重複にしない） */
export function draftProblems(draft: Draft): DraftProblem[] {
  const problems: DraftProblem[] = [];
  const questionIssue = questionProblem(draft.question);
  if (questionIssue !== null) problems.push(questionIssue);
  const seen = new Set<string>();
  draft.options.forEach((raw, index) => {
    const option = raw.trim();
    if (option.length === 0) {
      problems.push({ kind: 'option-empty', index });
      return;
    }
    if (option.length > MAX_OPTION_LENGTH) problems.push({ kind: 'option-long', index });
    else if (seen.has(option)) problems.push({ kind: 'option-duplicate', index });
    seen.add(option);
  });
  return problems;
}

/** 書いている途中から出す問題か。空の候補は書き始めの状態なので、「始める」を押してから出す */
export function isLiveProblem(problem: DraftProblem): boolean {
  return problem.kind !== 'option-empty';
}

/** 送る形にする（前後の空白を落とす） */
export function openInputOf(draft: Draft): OpenInput {
  return {
    question: draft.question.trim(),
    options: draft.options.map((option) => option.trim()),
    multiple: draft.multiple,
    visibility: draft.visibility,
  };
}

export const canAddOption = (draft: Draft): boolean => draft.options.length < MAX_OPTIONS;
export const canRemoveOption = (draft: Draft): boolean => draft.options.length > MIN_OPTIONS;

/** 末尾に空の候補を足す（上限なら同じ参照） */
export function addOption(draft: Draft): Draft {
  return canAddOption(draft) ? { ...draft, options: [...draft.options, ''] } : draft;
}

/** 候補を 1 つ消す（下限なら同じ参照） */
export function removeOption(draft: Draft, index: number): Draft {
  return canRemoveOption(draft) ? { ...draft, options: draft.options.filter((_, i) => i !== index) } : draft;
}

export function setOption(draft: Draft, index: number, value: string): Draft {
  return { ...draft, options: draft.options.map((option, i) => (i === index ? value : option)) };
}

/** ひな形を押したときに送る形（候補はひな形のもの。問い・型・見え方はその時点の下書きのまま。問いは空でもよい） */
export function templateInputOf(draft: Draft, options: readonly string[]): OpenInput {
  return { question: draft.question.trim(), options: [...options], multiple: draft.multiple, visibility: draft.visibility };
}
