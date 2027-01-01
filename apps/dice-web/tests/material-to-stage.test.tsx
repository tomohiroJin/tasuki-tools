/**
 * 選んだ材質が、転がりの計算まで届くこと（#913 の 8）。途中のどこかで落ちると、どの材質も「ふつう」の転がりになって気づけない。
 * 段ごとに固定する: フック → 描くループ → `stepChoice` → `createSimulation`。
 */
import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as chooseRoll from '../src/stage/choose-roll';
import { START_CHOICE, stepChoice, type StepChoiceInput } from '../src/stage/choose-roll';
import { simulate, type Recording } from '../src/stage/simulate';
import { PHYSICS } from '../src/stage/stage-params';
import { DICE_MATERIALS, type DiceMaterial, type StageTray } from '../src/stage/types';
import { createTrayEngine, useTrayRolls, type TrayDraw, type TrayEngine } from '../src/stage/use-tray-rolls';
import { seeded, stageTray } from './support/stage-states';

vi.mock('../src/stage/choose-roll', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/stage/choose-roll')>();
  return { ...actual, stepChoice: vi.fn(actual.stepChoice) };
});

/** 手で 1 フレームずつ進めるループ。時計は 1 回読むごとに 4ms 進み、1 フレームでは試行が終わらない */
function harness(): { readonly engine: TrayEngine; frame(): void; readonly draws: (readonly TrayDraw[])[] } {
  const queue: (() => void)[] = [];
  const draws: (readonly TrayDraw[])[] = [];
  let now = 0;
  const engine = createTrayEngine(
    { now: () => (now += 4), requestFrame: (callback) => queue.push(callback), cancelFrame: () => {}, visibility: () => 'visible', random: seeded(1) },
    { draw: (frames) => (draws.push(frames), true), atlasFor: null, numerals: 'digits' as const, onLabelFailed: () => {}, onFailure: () => {} },
  );
  return {
    engine,
    draws,
    frame(): void {
      const next = queue.shift();
      if (next === undefined) throw new Error('前提の構築に失敗した: 描くループが次のフレームを予約していない');
      next();
    },
  };
}

const materialsPassed = (): readonly DiceMaterial[] => vi.mocked(chooseRoll.stepChoice).mock.calls.map((call) => call[1].material);

beforeEach(() => {
  vi.mocked(chooseRoll.stepChoice).mockClear();
});

describe('材質が転がりの計算まで届く', () => {
  it('Given 石を選んだ描くループ / When 盤が届いて計算を進める / Then 転がりを選ぶ計算に石が渡る', () => {
    // Given
    const h = harness();
    h.engine.setMaterial('stone');

    // When
    h.engine.setTrays([stageTray({ durationMs: 2200 })]);
    h.frame();

    // Then
    expect(materialsPassed()).toEqual(['stone']);
  });

  it('Given 石で選んでいる途中の盤 / When 木に変えて続ける / Then その盤は石のまま選び終える（1 つの振りの中で混ざらない）', () => {
    // Given
    const h = harness();
    h.engine.setMaterial('stone');
    h.engine.setTrays([stageTray({ durationMs: 2200 })]);
    h.frame();

    // When
    h.engine.setMaterial('wood');
    h.frame();

    // Then
    expect(materialsPassed()).toEqual(['stone', 'stone']);
  });

  it('Given 転がりを選び終えた盤 / When 材質を変えて描き直す / Then 選び直さない', () => {
    // Given
    const h = harness();
    h.engine.setTrays([stageTray({ durationMs: 2200, elapsedMs: 2150 })]);
    h.frame();

    // When
    h.engine.setMaterial('metal');
    h.engine.requestFrame();
    h.frame();

    // Then
    expect(materialsPassed()).toEqual([]);
    expect(h.draws.at(-1)![0]!.pose).toEqual(h.draws[0]![0]!.pose);
  });

  it.each(DICE_MATERIALS)('Given %s / When 転がりを選ぶ計算が 1 回の試行を終える / Then 記録は同じ材質の計算と同じ', (material) => {
    // Given
    const dice = [{ kind: 'd6' as const }, { kind: 'd6' as const }];
    let recorded: Recording | null = null;
    const input: StepChoiceInput = {
      dice,
      durationMs: 2200,
      power: 'strong',
      material,
      random: seeded(7),
      measureMs: (run) => {
        while (recorded === null) recorded = run();
        return { recording: recorded, ms: 0 };
      },
    };

    // When
    stepChoice(START_CHOICE, input);

    // Then
    expect(recorded!.frames).toEqual(simulate(dice, seeded(7), PHYSICS.limitMs, 'strong', material).frames);
  });
});

describe('材質がフックから描くループへ届く', () => {
  let queue: FrameRequestCallback[] = [];
  beforeEach(() => {
    queue = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => queue.push(callback));
    vi.stubGlobal('cancelAnimationFrame', () => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function Probe({ trays, material }: { readonly trays: readonly StageTray[]; readonly material: DiceMaterial }) {
    useTrayRolls({ trays, material, draw: () => true, atlasFor: null, numerals: 'digits' as const, onLabelFailed: () => {}, onFailure: () => {} });
    return null;
  }

  it('Given 最初から石 / When 盤と一緒に描く / Then 最初の振りから石で選ぶ', () => {
    // When
    render(<Probe trays={[stageTray({ durationMs: 2200 })]} material="stone" />);
    queue.shift()!(0);

    // Then
    expect(materialsPassed()).toEqual(['stone']);
  });

  it('Given ふつうで描いた後 / When 材質と次の振りが同時に届く / Then 次の振りは新しい材質で選ぶ', () => {
    // Given
    const { rerender } = render(<Probe trays={[]} material="standard" />);

    // When
    rerender(<Probe trays={[stageTray({ durationMs: 2200 })]} material="wood" />);
    queue.shift()!(0);

    // Then
    expect(materialsPassed()).toEqual(['wood']);
  });
});
