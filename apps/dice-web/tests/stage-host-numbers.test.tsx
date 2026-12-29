/**
 * 舞台の差し込み口のうち、数字の盤になる場面（#725 3D の Task 7）。3D の塊（`DiceStage3D`）を読みに行かないことを数える。
 *
 * **このファイルには 3D を出す場面を置かない**: `vi.mock` の工場は塊を初めて読んだときに 1 度だけ走る。3D を出す場面が同じ
 * ファイルにあると、試験の順（CI はランダムな順でも流す）によって「読んでいない」が見られなくなる。3D を出す場面は
 * `stage-host.test.tsx`、読み込みの失敗は `stage-host-import-failed.test.tsx`。
 */
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FALLBACK_NOTES, QUALITY_LABEL } from '../src/copy-stage';
import { HIDDEN_VALUE, PENDING_VALUE, STAGE_LABEL } from '../src/copy-result';
import { StageHost } from '../src/stage/StageHost';
import type { DiceStage3DProps } from '../src/stage/DiceStage3D';
import { hiddenStageTray, stageTray } from './support/stage-states';

const spy = vi.hoisted(() => ({ imports: 0 }));

vi.mock('../src/stage/DiceStage3D', () => {
  spy.imports += 1;
  return {
    default: function FakeStage3D() {
      return <div data-testid="stage3d" />;
    },
  };
});

let reduced = false;
let webgl2 = true;

beforeEach(() => {
  reduced = false;
  webgl2 = true;
  localStorage.clear();
  vi.stubGlobal('WebGL2RenderingContext', class {});
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches(): boolean {
      return query.includes('prefers-reduced-motion') ? reduced : false;
    },
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((type: string) =>
    type === 'webgl2' && webgl2 ? { getExtension: () => null } : null) as unknown as HTMLCanvasElement['getContext']);
});

afterEach(() => {
  // どの場面の後でも、塊は 1 度も読まれていない（このファイルに 3D を出す場面を足すと、ここで落ちる）
  expect(spy.imports).toBe(0);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const props = (over: Partial<DiceStage3DProps> = {}) => ({ trays: [stageTray({ durationMs: 1000, elapsedMs: 300 })], layout: 'single' as const, ...over });

describe('数字の盤になる場面（3D の塊を読みに行かない）', () => {
  it('Given 動きを減らす設定 / When 描く / Then NumbersStage が出て、DiceStage3D の import は 0 回', () => {
    reduced = true;
    render(<StageHost {...props()} />);
    expect(screen.getByRole('region', { name: STAGE_LABEL })).toBeInTheDocument();
    expect(screen.queryByTestId('stage3d')).toBeNull();
    expect(spy.imports).toBe(0);
    // 設定を忘れている人も気づけるように、理由を知らせる（#898）
    expect(screen.getByText(FALLBACK_NOTES.reducedMotion)).toBeInTheDocument();
  });

  it('Given 動きを減らす設定 / When 描く / Then WebGL2 の下調べで文脈を作らない（getContext を呼ばない）', () => {
    reduced = true;
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
    render(<StageHost {...props()} />);
    expect(getContext).not.toHaveBeenCalled();
    expect(spy.imports).toBe(0);
  });

  it('Given WebGL2 の型そのものが無い環境 / When 描く / Then NumbersStage・import は 0 回で、理由を一言出す', () => {
    vi.stubGlobal('WebGL2RenderingContext', undefined);
    render(<StageHost {...props()} />);
    expect(screen.getByRole('region', { name: STAGE_LABEL })).toBeInTheDocument();
    expect(spy.imports).toBe(0);
    expect(screen.getByText(FALLBACK_NOTES.webgl2)).toBeInTheDocument();
  });

  it('Given WebGL2 の型そのものが無い環境 / When 描く / Then 文脈を作らずに数字の盤（import は 0 回）', () => {
    vi.stubGlobal('WebGL2RenderingContext', undefined);
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
    render(<StageHost {...props()} />);
    expect(getContext).not.toHaveBeenCalled();
    expect(screen.getByRole('region', { name: STAGE_LABEL })).toBeInTheDocument();
    expect(spy.imports).toBe(0);
  });

  it('Given WebGL2 が無い（数字の盤） / When 転がっている振りを受ける / Then 札の elapsedMs は受けたまま（durationMs へ進めない）で、数字は待ちの表示', () => {
    vi.stubGlobal('WebGL2RenderingContext', undefined);
    render(<StageHost {...props({ trays: [stageTray({ durationMs: 1000, elapsedMs: 300 })] })} />);
    const values = [...document.querySelectorAll('.dice-card-value')].map((el) => el.textContent);
    expect(values).toEqual([PENDING_VALUE, PENDING_VALUE]);
  });

  it('Given 数字の盤 / When 見る / Then 品質の切り替えは無い', () => {
    vi.stubGlobal('WebGL2RenderingContext', undefined);
    render(<StageHost {...props()} />);
    expect(screen.queryByLabelText(QUALITY_LABEL)).toBeNull();
  });

  it('Given 数字の盤 / When 受けた trays と layout / Then そのまま NumbersStage に渡す（区画を自分で決めない）', () => {
    vi.stubGlobal('WebGL2RenderingContext', undefined);
    const trays = [stageTray({ key: 'a', slot: 0 }), hiddenStageTray({ key: 'b', slot: 1 })];
    render(<StageHost trays={trays} layout="pair" />);
    expect(document.querySelector('.dice-stage')?.getAttribute('data-layout')).toBe('pair');
    expect([...document.querySelectorAll('.dice-tray')].map((t) => t.getAttribute('data-slot'))).toEqual(['0', '1']);
    expect(screen.getByText(HIDDEN_VALUE)).toBeInTheDocument();
  });
});
