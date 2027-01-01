/**
 * 描いた舞台の文字は書体の常用の層に収まる（#725 3D の Task 4・7）。舞台の場面の DOM の字を当てる。
 * WebGL は jsdom に無いので、描画器は作れないまま（`onRenderFailed` を受けるだけ）で、字（名前・隠した数字の盤・切り替え・理由）を見る。
 */
import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { outsideBase } from '@tasuki/test-css/font-base';
import { FALLBACK_NOTES } from '../src/copy-stage';
import DiceStage3D from '../src/stage/DiceStage3D';
import { QualityToggle } from '../src/stage/QualityToggle';
import { StageHost } from '../src/stage/StageHost';
import type { StageTray } from '../src/stage/types';
import { hiddenStageTray, stageTray } from './support/stage-states';

const TOKENS: Record<string, string> = {
  '--felt-800': '#10382a',
  '--felt-950': '#071f18',
  '--ivory': '#f5efdd',
  '--coal': '#26231c',
  '--font-body': "'Zen', sans-serif",
  '--font-display': "'Fraunces', serif",
  '--space-2': '0.5rem',
  '--dice-ruby': '#e0405a',
  '--dice-sapphire': '#4a7fe0',
  '--dice-emerald': '#2fbf71',
  '--dice-amethyst': '#a56be0',
  '--dice-amber': '#e8a33a',
  '--dice-clear': '#a7b1a0',
};

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: (name: string) => TOKENS[name] ?? '', fontSize: '16px' }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const renderedText = (container: HTMLElement): string => container.textContent ?? '';

const SCENES: readonly (readonly [string, readonly StageTray[]])[] = [
  ['転がっている', [stageTray({ durationMs: 1000, elapsedMs: 300 })]],
  ['止まった', [stageTray({ durationMs: 1000, elapsedMs: 1500 })]],
  ['数字なし（他人の伏せた振り）', [hiddenStageTray({ durationMs: 800, elapsedMs: 900 })]],
  ['D100', [stageTray({ durationMs: 1000, elapsedMs: 1500, dice: [{ sides: 100, color: 'amber', value: 47 }] })]],
  ['長い名前', [stageTray({ owner: 'とてもながいなまえのひとのなまえです', durationMs: 1000, elapsedMs: 1500 })]],
  ['4 盤', [0, 1, 2, 3].map((slot) => stageTray({ key: `r${slot}`, slot: slot as 0 | 1 | 2 | 3, durationMs: 1000, elapsedMs: 1500 }))],
];

describe('描いた舞台の文字は書体の常用の層に収まる', () => {
  it('対照: 検査は base 層に無い字を拾う（拾えない検査は常に緑になる）', () => {
    expect(outsideBase(['薔薇'])).not.toEqual([]);
  });

  it.each(SCENES)('Given %s / When 3D の部品を描く / Then 外れる字は無く、描けている', (_label, trays) => {
    const { container } = render(<DiceStage3D trays={trays} quality={{ material: 'crystal', lite: false }} numerals="digits" layout={trays.length > 2 ? 'quad' : 'single'} onContextLost={vi.fn()} onLabelFailed={vi.fn()} onRenderFailed={vi.fn()} onRendererUnavailable={vi.fn()} />);
    expect(renderedText(container).length).toBeGreaterThan(3);
    expect(outsideBase([renderedText(container)])).toEqual([]);
  });

  it.each([true, false])('Given 軽い表示 %s / When 選択を描く / Then 外れる字は無い', (lite) => {
    const { container } = render(<QualityToggle quality={{ material: 'standard', lite }} onChange={vi.fn()} />);
    expect(renderedText(container).length).toBeGreaterThan(5);
    expect(outsideBase([renderedText(container)])).toEqual([]);
  });

  it('Given 数字の盤へ戻した理由 / When 全部を描く / Then 外れる字は無い', () => {
    for (const note of Object.values(FALLBACK_NOTES)) expect(outsideBase([note])).toEqual([]);
  });

  it('Given 動きを減らす設定で数字の盤 / When 描く / Then 外れる字は無い', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined }));
    const { container } = render(<StageHost trays={[stageTray({ durationMs: 1000, elapsedMs: 1500 })]} layout="single" />);
    expect(outsideBase([renderedText(container)])).toEqual([]);
    expect(renderedText(container).length).toBeGreaterThan(3);
  });
});
