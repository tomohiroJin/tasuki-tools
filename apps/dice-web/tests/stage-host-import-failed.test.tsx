/**
 * 3D の塊の読み込みに失敗したとき（#725 3D の Task 7）。配り直しで古い塊が消えた・オフライン・404 の場面。
 * 塊を読めないので、数字の盤で出目が読め、例外で画面を落とさない。
 */
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FALLBACK_NOTES } from '../src/copy-stage';
import { STAGE_LABEL } from '../src/copy-result';
import { StageHost } from '../src/stage/StageHost';
import { stageTray } from './support/stage-states';

vi.mock('../src/stage/DiceStage3D', () => {
  throw new Error('塊が取れない');
});

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('WebGL2RenderingContext', class {});
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ({ getExtension: () => null })) as unknown as HTMLCanvasElement['getContext']);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('3D の塊を読めない', () => {
  it('Given import が失敗する / When 描く / Then NumbersStage が出て、出目が読め、例外で落ちない', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<StageHost trays={[stageTray({ durationMs: 1000, elapsedMs: 1500, dice: [{ sides: 6, color: 'ruby', value: 5 }] })]} layout="single" />);
    await waitFor(() => expect(screen.getByText(FALLBACK_NOTES.importFailed)).toBeInTheDocument());
    expect(screen.getByRole('region', { name: STAGE_LABEL })).toBeInTheDocument();
    expect(document.querySelector('.dice-card-value')?.textContent).toBe('5');
    errors.mockRestore();
  });
});
