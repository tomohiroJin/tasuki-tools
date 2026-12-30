/**
 * 組む画面の下書き（#429 第 2 段・回数）。純粋関数だけを確かめる。
 */
import { INITIAL_AGENDA_STATE, MAX_ROUNDS, MAX_STEP_NAME, MIN_ROUNDS, replaceScenario, roundsOf, toView, type ScenarioInput } from '@tasuki/agenda-core';
import { describe, expect, it } from 'vitest';
import { NEED_STEP_TEXT, plannedStepsTooManyText, stepNameBlankText, roundsRangeText, totalTooLongText } from '../src/copy';
import {
  addBlockedByItems,
  addTopicSteps,
  importBlock,
  removeStepsByKey,
  topicsToAdd,
  changeSampleRepeats,
  bumpRounds,
  canAddStep,
  canClearDraft,
  clearedDraft,
  isEmptyDraft,
  checkDraft,
  draftFromInput,
  inputFromDraft,
  inputFromView,
  perRoundMinutes,
  previewView,
  roundsOfDraft,
  scenarioKey,
  totalMinutes,
  moveStep,
  removeStep,
  updateStep,
  type Draft,
} from '../src/scenario-draft';

const step = (name: string, durationSec: number) => ({ name, durationSec, onTimeout: 'advance' as const });
const input = (steps: ScenarioInput['steps'], rounds?: number): ScenarioInput =>
  rounds === undefined ? { title: '会', steps } : { title: '会', steps, rounds };
const draftOf = (steps: ScenarioInput['steps'], rounds: string): Draft => ({ ...draftFromInput(input(steps)), rounds });

/**
 * @requirements #429 第 2 段（シナリオの回数）
 */
describe('下書きの回数', () => {
  it('回数の欄が 1 でない下書きは、題もステップも空でも空と見なさない', () => {
    const empty = draftFromInput({ title: '', steps: [] });
    expect(isEmptyDraft(empty)).toBe(true);
    expect(isEmptyDraft({ ...empty, rounds: '5' })).toBe(false);
    expect(isEmptyDraft({ ...empty, rounds: '' })).toBe(false);
  });

  it('ステップの追加は「(ステップ + 1) × 回数」が 60 を超えると止まる。回数が読めなければ 1 回として数える', () => {
    const ten = Array.from({ length: 10 }, (_, i) => step(`s${i}`, 60));
    expect(canAddStep(draftOf(ten, '6'))).toBe(false);
    expect(canAddStep(draftOf(ten, '5'))).toBe(true);
    expect(canAddStep(draftOf(ten, ''))).toBe(true);
    expect(canAddStep(draftOf(Array.from({ length: 40 }, (_, i) => step(`s${i}`, 60)), '1'))).toBe(false);
    expect(canAddStep(draftOf(Array.from({ length: 39 }, (_, i) => step(`s${i}`, 60)), '1'))).toBe(true);
    expect(addBlockedByItems(draftOf(ten, '6'))).toBe(false);
  });

  it('回数が範囲外（99・0）でも、ステップの追加は 1 回として数える（範囲の理由は回数の欄が示す）', () => {
    const ten = Array.from({ length: 10 }, (_, i) => step(`s${i}`, 60));
    expect(canAddStep(draftOf([], '99'))).toBe(true);
    expect(canAddStep(draftOf(ten, '99'))).toBe(true);
    expect(canAddStep(draftOf(ten, '0'))).toBe(true);
    expect(canAddStep(draftOf(Array.from({ length: 40 }, (_, i) => step(`s${i}`, 60)), '99'))).toBe(false);
    expect(canAddStep(draftOf(Array.from({ length: 39 }, (_, i) => step(`s${i}`, 60)), '99'))).toBe(true);
  });

  it('回数 6 のルームのシナリオを下書きへ写すと 1 区切りと回数 6 になる（m455）', () => {
    const state = replaceScenario(INITIAL_AGENDA_STATE, input([step('朝会', 120)], 6));
    const view = toView(state._unsafeUnwrap(), 0);
    expect(view.steps).toHaveLength(6);
    const got = inputFromView(view);
    expect(got.steps).toHaveLength(1);
    expect(got.rounds).toBe(6);
    expect(draftFromInput(got).rounds).toBe('6');
  });

  it('回数だけ違う下書きはルームと同じと見なさない（m456）', () => {
    const steps = [step('a', 60)];
    expect(scenarioKey(input(steps, 2))).not.toBe(scenarioKey(input(steps, 3)));
    expect(scenarioKey(input(steps))).toBe(scenarioKey(input(steps, 1)));
  });

  it('回数 1 の下書きは回数のキーを送らない（m457）', () => {
    const steps = [step('a', 60)];
    expect('rounds' in inputFromDraft(draftOf(steps, '1'))).toBe(false);
    expect(inputFromDraft(draftOf(steps, '3')).rounds).toBe(3);
  });

  it('draftFromInput は省略を 1 として文字で持つ', () => {
    expect(draftFromInput(input([step('a', 60)])).rounds).toBe('1');
    expect(draftFromInput(input([step('a', 60)], 4)).rounds).toBe('4');
  });

  it('1 回あたり 120 分 × 7 回は合計の理由で止まる', () => {
    const d = draftOf([step('a', 7200)], '7');
    expect(perRoundMinutes(d)).toBe(120);
    expect(totalMinutes(d)).toBe(840);
    const r = checkDraft(d, '汎用');
    expect(r).toEqual({ ok: false, reason: totalTooLongText(840) });
  });

  it('合計 720 分ちょうどは通り、721 分は上限といまの合計を示して止まる', () => {
    const six = Array.from({ length: 6 }, (_, i) => step(`s${i}`, 7200));
    expect(checkDraft(draftOf(six, '1'), '汎用').ok).toBe(true);
    expect(checkDraft(draftOf([...six, step('x', 60)], '1'), '汎用')).toEqual({ ok: false, reason: totalTooLongText(721) });
    expect(totalTooLongText(721)).toBe('合計は 720 分までです（いま 721 分）');
  });

  it('回数 0・31・空欄は回数の理由で止まる', () => {
    for (const rounds of ['0', '31', '', 'x']) {
      expect(checkDraft(draftOf([step('a', 60)], rounds), '汎用')).toEqual({ ok: false, reason: roundsRangeText() });
    }
    expect(checkDraft(draftOf([step('a', 60)], '30'), '汎用').ok).toBe(true);
  });

  it('行の理由と空欄の回数が重なると、行の理由が先に出る', () => {
    const d = draftOf([step('a', 60), step('b', 60)], '');
    const blank = { ...d, steps: d.steps.map((s, i) => (i === 1 ? { ...s, name: '' } : s)) };
    expect(checkDraft(blank, '汎用')).toEqual({ ok: false, reason: stepNameBlankText(2) });
  });

  it('ステップ 0 件で回数が空欄なら、ステップを足す理由が出る', () => {
    expect(checkDraft(draftOf([], ''), '汎用')).toEqual({ ok: false, reason: NEED_STEP_TEXT });
  });

  it('4 区切り × 16 回は区切りの数の理由で止まる', () => {
    const steps = [step('a', 60), step('b', 60), step('c', 60), step('d', 60)];
    expect(checkDraft(draftOf(steps, '16'), '汎用')).toEqual({ ok: false, reason: plannedStepsTooManyText(64) });
    expect(checkDraft(draftOf(steps, '15'), '汎用').ok).toBe(true);
  });

  it('回数 6 の下書きは検証を通り、回数つきで送る', () => {
    const r = checkDraft(draftOf([step('話す', 120)], '6'), '汎用');
    expect(r.ok && roundsOf(r.input)).toBe(6);
  });

  it('bumpRounds は 1 と 30 で止まる', () => {
    const at = (rounds: string) => draftOf([step('a', 60)], rounds);
    expect(bumpRounds(at('1'), -1)).toBe(String(MIN_ROUNDS));
    expect(bumpRounds(at('30'), 1)).toBe(String(MAX_ROUNDS));
    expect(bumpRounds(at('3'), 1)).toBe('4');
    expect(bumpRounds(at('3'), -1)).toBe('2');
    expect(bumpRounds(at(''), 1)).toBe('1');
  });

  it('roundsOfDraft は整数でなければ null', () => {
    expect(roundsOfDraft(draftOf([], ' 7 '))).toBe(7);
    expect(roundsOfDraft(draftOf([], ''))).toBeNull();
    expect(roundsOfDraft(draftOf([], '1.5'))).toBeNull();
  });

  it('previewView は回数ぶん展開し、読めない・範囲外の回数は 1 として展開する', () => {
    const steps = [step('a', 60), step('b', 60)];
    const six = previewView(draftOf(steps, '3'));
    expect(six?.rounds).toBe(3);
    expect(six?.steps).toHaveLength(6);
    expect(six?.steps.map((s) => s.round)).toEqual([1, 1, 2, 2, 3, 3]);
    for (const bad of ['', '0', '31']) {
      const v = previewView(draftOf(steps, bad));
      expect(v?.rounds).toBe(1);
      expect(v?.steps).toHaveLength(2);
    }
  });
});

/**
 * @requirements #667（組む画面で下書きをまとめて空に戻す）
 */
describe('下書きを空にする', () => {
  it('Given サンプルのくりかえしを持つ下書き / When 空にする / Then isEmptyDraft が真で、sampleRepeat も消える', () => {
    const repeat = { start: 0, count: 2, steps: [step('話す', 60)] };
    const sample: Draft = { ...draftFromInput({ title: '朝会', steps: [step('話す', 60), step('話す', 60)], rounds: 3 }), sampleRepeat: repeat };
    const cleared = clearedDraft();
    expect(isEmptyDraft(cleared)).toBe(true);
    expect(cleared.sampleRepeat).toBeUndefined();
    expect(canClearDraft(sample)).toBe(true);
  });

  it('Given 空の下書き / When 空にできるか見る / Then できない。会の名前・行・回数のどれかがあればできる', () => {
    const empty = clearedDraft();
    expect(canClearDraft(empty)).toBe(false);
    expect(canClearDraft({ ...empty, title: 'x' })).toBe(true);
    expect(canClearDraft({ ...empty, rounds: '3' })).toBe(true);
    expect(canClearDraft(draftOf([step('a', 60)], '1'))).toBe(true);
  });
});

/**
 * @requirements #423 段 2（お題の一覧から時間割を作る）
 */
describe('お題の一覧を下書きへ足す', () => {
  const titles = (n: number): string[] => Array.from({ length: n }, (_, i) => `話題 ${i + 1}`);
  const filled = (n: number, sec = 60, rounds = '1'): Draft => draftOf(Array.from({ length: n }, (_, i) => step(`元 ${i + 1}`, sec)), rounds);

  it('Given 2 行の下書き / When 3 件を 5 分で足す / Then 一覧の順に末尾へ足し、時間切れは wait・元の行と会の名前は変わらない', () => {
    const before = filled(2);
    const after = addTopicSteps(before, ['甲', '乙', '丙'], 5);
    expect(after.title).toBe(before.title);
    expect(after.rounds).toBe(before.rounds);
    expect(after.steps.slice(0, 2)).toEqual(before.steps);
    expect(after.steps.slice(2).map((s) => [s.name, s.minutes, s.onTimeout])).toEqual([['甲', '5', 'wait'], ['乙', '5', 'wait'], ['丙', '5', 'wait']]);
    expect(new Set(after.steps.map((s) => s.key)).size).toBe(5);
  });

  it('Given くりかえし 1 回 / When 40 件と 41 件 / Then 40 は足せて 41 は区切りの上限', () => {
    expect(importBlock(filled(37), 3, 1)).toBeNull();
    expect(importBlock(filled(38), 3, 1)).toBe('items');
    expect(addTopicSteps(filled(37), titles(3), 1).steps).toHaveLength(40);
  });

  it('Given くりかえし 2 回 / When 30 件と 31 件 / Then 展開後 60 が上限', () => {
    expect(importBlock(filled(27, 60, '2'), 3, 1)).toBeNull();
    expect(importBlock(filled(28, 60, '2'), 3, 1)).toBe('planned');
  });

  it('Given 合計 720 分ちょうどと超える所 / When 足す / Then ちょうどは足せて超えると total', () => {
    // 600 分 + 24 件 × 5 分 = 720 分
    expect(importBlock(filled(5, 7200), 24, 5)).toBeNull();
    expect(importBlock(filled(5, 7200), 25, 5)).toBe('total');
    // くりかえしは合計にも掛かる（(300 + 60) × 2 = 720）
    expect(importBlock(filled(5, 3600, '2'), 12, 5)).toBeNull();
    expect(importBlock(filled(5, 3600, '2'), 13, 5)).toBe('total');
  });

  it('Given 足せない・件数 0 / When 足す / Then 同じ参照を返し、一部だけは足さない', () => {
    const full = filled(38);
    expect(addTopicSteps(full, titles(3), 1)).toBe(full);
    const empty = filled(1);
    expect(addTopicSteps(empty, [], 5)).toBe(empty);
  });

  it('Given 題と同じ名前のステップがある / When 残りを数える / Then 切った後の字で比べて、足してある話題を除く', () => {
    const long = 'あ'.repeat(MAX_STEP_NAME + 5);
    const items = [{ title: '甲' }, { title: '乙' }, { title: long }];
    expect(topicsToAdd(draftOf([], '1'), items)).toEqual(items);
    const added = addTopicSteps(draftOf([], '1'), ['甲', long], 5);
    expect(topicsToAdd(added, items)).toEqual([{ title: '乙' }]);
  });

  it('Given 足した行の一部を消した下書き / When 覚えた key の行を消す / Then 残っている足した行だけが消え、ほかの行の直しは残る', () => {
    const added = addTopicSteps(filled(1), ['甲', '乙', '丙'], 5);
    const keys = new Set(added.steps.slice(1).map((s) => s.key));
    const edited = updateStep(updateStep(removeStep(added, 2), 0, { name: '直した' }), 1, { name: '甲を直した' });
    const removed = removeStepsByKey(edited, keys);
    expect(removed.steps.map((s) => s.name)).toEqual(['直した']);
    expect(removeStepsByKey(removed, keys)).toBe(removed);
  });

  it('Given サンプルのくりかえしの組へ足した行を移した下書き / When 足した行を消す / Then くりかえしの欄は行の実態に合う', () => {
    const repeat = { start: 0, count: 2, steps: [step('話す', 60)] };
    const added = addTopicSteps({ ...filled(2), sampleRepeat: repeat }, ['甲'], 5);
    const moved = moveStep(added, 2, -1);
    expect(removeStepsByKey(moved, new Set([moved.steps[1]!.key])).sampleRepeat).toBeUndefined();
  });

  it('Given サンプルのくりかえしを持つ下書き / When 足す / Then くりかえしの組は壊れず、足した行は組の後ろに残る', () => {
    const repeat = { start: 0, count: 2, steps: [step('話す', 60)] };
    const sample: Draft = { ...filled(2), sampleRepeat: repeat };
    const after = addTopicSteps(sample, ['甲'], 5);
    expect(after.sampleRepeat).toEqual(repeat);
    const more = changeSampleRepeats(after, 3);
    expect(more.steps.map((s) => s.name)).toEqual(['元 1', '元 2', '話す', '甲']);
  });
});
