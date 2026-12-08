import { describe, expect, it } from 'vitest';
import { MAX_OPTION_LENGTH, MAX_OPTIONS, MAX_QUESTION_LENGTH, MIN_OPTIONS } from '@tasuki/vote-core';
import {
  INITIAL_DRAFT,
  addOption,
  canAddOption,
  canRemoveOption,
  draftProblems,
  templateInputOf,
  questionProblem,
  isLiveProblem,
  openInputOf,
  removeOption,
  setOption,
  type Draft,
} from '../src/draft';

const draft = (over: Partial<Draft> = {}): Draft => ({ ...INITIAL_DRAFT, question: 'お昼は', options: ['そば', 'カレー'], ...over });

/**
 * 始める形の下書き（設計 §4.1）。前後の空白を落としてから、空・長さ・重複を見る。長さは UTF-16 の長さ（wire と同じ物差し）。
 */
describe('始める形の下書き', () => {
  it('Given 最初の下書き / When 見る / Then 問いは空・候補は空の 2 つ・1 つ選ぶ・匿名（既定）', () => {
    expect(INITIAL_DRAFT).toEqual({ question: '', options: ['', ''], multiple: false, visibility: 'anonymous' });
  });

  it('Given 整った下書き / When 問題を探す / Then 無い', () => {
    expect(draftProblems(draft())).toEqual([]);
  });

  it('Given 空白だけの候補 / When 問題を探す / Then 空として拾う', () => {
    expect(draftProblems(draft({ options: ['そば', ' \t'] }))).toEqual([{ kind: 'option-empty', index: 1 }]);
  });

  // #765: 問い無しで始められる。空の問いは問題にしない
  it('Given 空・空白だけの問い / When 問題を探す / Then 問題にしない（問い無しで始められる）', () => {
    expect(draftProblems(draft({ question: '' }))).toEqual([]);
    expect(draftProblems(draft({ question: '  \n ' }))).toEqual([]);
    expect(questionProblem('')).toBeNull();
    expect(questionProblem('あ'.repeat(MAX_QUESTION_LENGTH))).toBeNull();
    expect(questionProblem(` ${'あ'.repeat(MAX_QUESTION_LENGTH)} `)).toBeNull();
    expect(questionProblem('あ'.repeat(MAX_QUESTION_LENGTH + 1))).toEqual({ kind: 'question-long' });
  });

  it('Given 上限ちょうどと 1 字超え / When 問題を探す / Then 超えた方だけを拾う（前後の空白は数えない）', () => {
    const atMax = draft({ question: ` ${'あ'.repeat(MAX_QUESTION_LENGTH)} `, options: ['い'.repeat(MAX_OPTION_LENGTH), 'う'] });
    expect(draftProblems(atMax)).toEqual([]);
    const over = draft({ question: 'あ'.repeat(MAX_QUESTION_LENGTH + 1), options: ['そば', 'い'.repeat(MAX_OPTION_LENGTH + 1)] });
    expect(draftProblems(over)).toEqual([{ kind: 'question-long' }, { kind: 'option-long', index: 1 }]);
  });

  it('Given 空白を落とすと同じになる候補 / When 問題を探す / Then 後の方を重複として拾う（空どうしは重複にしない）', () => {
    expect(draftProblems(draft({ options: ['そば', ' そば ', 'パン', 'そば'] }))).toEqual([
      { kind: 'option-duplicate', index: 1 },
      { kind: 'option-duplicate', index: 3 },
    ]);
    expect(draftProblems(draft({ options: ['', ''] }))).toEqual([
      { kind: 'option-empty', index: 0 },
      { kind: 'option-empty', index: 1 },
    ]);
  });

  it('Given 問題の種類 / When 書いている途中に出すか / Then 長さと重複は出し、空は押してから出す', () => {
    expect(isLiveProblem({ kind: 'question-long' })).toBe(true);
    expect(isLiveProblem({ kind: 'option-long', index: 0 })).toBe(true);
    expect(isLiveProblem({ kind: 'option-duplicate', index: 1 })).toBe(true);
    expect(isLiveProblem({ kind: 'option-empty', index: 0 })).toBe(false);
  });

  it('Given 前後に空白のある下書き / When 送る形にする / Then 前後の空白を落とし、型と見え方を写す', () => {
    const d = draft({ question: '  お昼は \n', options: [' そば', 'カレー  '], multiple: true, visibility: 'named' });
    expect(openInputOf(d)).toEqual({ question: 'お昼は', options: ['そば', 'カレー'], multiple: true, visibility: 'named' });
  });

  it('Given 候補の数 / When 足す・消す / Then 2〜10 個の外へは出ない', () => {
    let d = draft();
    expect(canRemoveOption(d)).toBe(false);
    expect(removeOption(d, 0)).toBe(d);
    while (canAddOption(d)) d = addOption(d);
    expect(d.options).toHaveLength(MAX_OPTIONS);
    expect(addOption(d)).toBe(d);
    d = removeOption(d, 0);
    expect(d.options).toHaveLength(MAX_OPTIONS - 1);
    expect(d.options[0]).toBe('カレー');
    expect(MIN_OPTIONS).toBe(2);
  });

  it('Given 候補の欄 / When 書き換える / Then その欄だけが変わる', () => {
    expect(setOption(draft(), 1, 'パン').options).toEqual(['そば', 'パン']);
  });

  it('Given ひな形 / When 1 押しで始める形にする / Then 候補はひな形のもの、問い（空でもよい）・型・見え方は下書きのまま', () => {
    const d = draft({ question: '  ', options: ['x', 'y', 'z', 'w'], multiple: true, visibility: 'named' });
    expect(templateInputOf(d, ['同意', '反対', 'どちらでもない'])).toEqual({
      question: '',
      options: ['同意', '反対', 'どちらでもない'],
      multiple: true,
      visibility: 'named',
    });
    expect(templateInputOf(draft({ question: ' どちら ' }), ['A', 'B']).question).toBe('どちら');
  });
});
