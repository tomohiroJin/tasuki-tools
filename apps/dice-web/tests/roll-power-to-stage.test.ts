/**
 * 「振る」の強さが、受けた振りから転がりの計算まで届くこと（#900）。途中のどこかで落ちると、いつも「ふつう」になって気づけない。
 * 段ごとに固定する: 盤の札（`traysFromPlan`）→ 描くループ → `stepChoice` → `createSimulation`。
 */
import { describe, expect, it, vi } from 'vitest';
import { ROLL_POWERS } from '@tasuki/dice-core';
import { EMPTY_PLAN, planTrays, traysFromPlan } from '../src/result/tray-plan';
import * as chooseRoll from '../src/stage/choose-roll';
import { stepChoice, START_CHOICE, type StepChoiceInput } from '../src/stage/choose-roll';
import { simulate, type Recording } from '../src/stage/simulate';
import { PHYSICS } from '../src/stage/stage-params';
import { createTrayEngine, type TrayEngineDeps } from '../src/stage/use-tray-rolls';
import { diceView, rollView } from './support/dice-states';
import { seeded, stageTray } from './support/stage-states';

vi.mock('../src/stage/choose-roll', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/stage/choose-roll')>();
  return { ...actual, stepChoice: vi.fn(actual.stepChoice) };
});

const trayOf = (power: (typeof ROLL_POWERS)[number] | undefined) => {
  const view = diceView([rollView({ elapsedMs: 0, ...(power === undefined ? {} : { power }) })]);
  const plan = planTrays({ rolls: view.rolls, sinceReceivedMs: 0, nowMs: 0, previous: EMPTY_PLAN, narrow: false });
  return traysFromPlan(plan, view, 0, false)[0]!;
};

describe('強さが転がりの計算まで届く', () => {
  it.each(ROLL_POWERS)('Given %s の振り / When 盤の札にする / Then 札が同じ強さを持つ', (power) => {
    expect(trayOf(power).power).toBe(power);
  });

  it('Given 古いサーバーの振り（強さが無い） / When 盤の札にする / Then ふつう', () => {
    expect(trayOf(undefined).power).toBe('normal');
  });

  it('Given 強の盤 / When 描くループが計算を進める / Then stepChoice に強が渡る', () => {
    const queue: (() => void)[] = [];
    const deps: TrayEngineDeps = {
      now: () => 0,
      requestFrame: (callback) => queue.push(callback),
      cancelFrame: () => {},
      visibility: () => 'visible',
      random: seeded(1),
    };
    const engine = createTrayEngine(deps, { draw: () => true, atlasFor: null, onLabelFailed: () => {}, onFailure: () => {} });

    engine.setTrays([stageTray({ durationMs: 2200, power: 'strong' })]);
    queue.shift()!();

    expect(vi.mocked(chooseRoll.stepChoice).mock.calls[0]![1].power).toBe('strong');
  });

  it.each(ROLL_POWERS)('Given %s / When stepChoice が 1 回の試行を終える / Then 記録は同じ強さの計算と同じ', (power) => {
    const dice = [{ kind: 'd6' as const }, { kind: 'd6' as const }];
    let recorded: Recording | null = null;
    const input: StepChoiceInput = {
      dice,
      durationMs: 2200,
      power,
      random: seeded(7),
      measureMs: (run) => {
        while (recorded === null) recorded = run();
        return { recording: recorded, ms: 0 };
      },
    };

    stepChoice(START_CHOICE, input);

    expect(recorded!.frames).toEqual(simulate(dice, seeded(7), PHYSICS.limitMs, power).frames);
  });
});
