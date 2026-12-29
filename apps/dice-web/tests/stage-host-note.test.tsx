/**
 * 数字の盤の知らせ（#898）。数字の盤へ戻る 5 つの理由すべてで、理由と「出目はほかの人と同じ」を知らせ、閉じられる。
 * 3D の塊は偽物に差し替え、失敗は偽物の知らせ口から起こす。
 */
import { act, render, screen, waitFor, fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FALLBACK_NOTES, STAGE_NOTE_CLOSE_LABEL } from '../src/copy-stage';
import { STAGE_LABEL } from '../src/copy-result';
import { StageHost } from '../src/stage/StageHost';
import type { DiceStage3DProps } from '../src/stage/DiceStage3D';
import type { FallbackReason } from '../src/stage/stage-mode';
import { saveReducedMotionNoteDismissed, STAGE_NOTE_KEY } from '../src/storage/stage-note';
import { stageTray } from './support/stage-states';

const spy = vi.hoisted(() => ({ props: null as unknown, suspend: false }));

vi.mock('../src/stage/DiceStage3D', () => ({
  default: function FakeStage3D(props: unknown) {
    spy.props = props;
    if (spy.suspend) throw new Promise(() => undefined);
    return <div data-testid="stage3d" />;
  },
}));

let reduced = false;
const mediaListeners = new Set<() => void>();

/** 開いたまま「動きを減らす」の設定を入れる */
function turnOnReducedMotion(): void {
  reduced = true;
  act(() => mediaListeners.forEach((listener) => listener()));
}

beforeEach(() => {
  reduced = false;
  mediaListeners.clear();
  spy.props = null;
  spy.suspend = false;
  localStorage.clear();
  vi.stubGlobal('WebGL2RenderingContext', class {});
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches(): boolean {
      return query.includes('prefers-reduced-motion') ? reduced : false;
    },
    media: query,
    addEventListener: (_type: string, listener: () => void) => mediaListeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => mediaListeners.delete(listener),
  }));
});

afterEach(() => vi.unstubAllGlobals());

const trays = [stageTray({ durationMs: 1000, elapsedMs: 1500 })];
const threeD = (): DiceStage3DProps => spy.props as DiceStage3DProps;

function Page({ shown = trays }: { shown?: typeof trays }) {
  return <StageHost trays={shown} layout="single" />;
}

const note = (reason: FallbackReason) => screen.queryByText(FALLBACK_NOTES[reason]);
const closeButton = () => screen.queryByRole('button', { name: STAGE_NOTE_CLOSE_LABEL });

/** 理由ごとの起こし方。3D の失敗は、3D が出た後で知らせる */
const causes: Record<FallbackReason, () => Promise<void>> = {
  reducedMotion: async () => {
    reduced = true;
    render(<Page />);
  },
  webgl2: async () => {
    vi.stubGlobal('WebGL2RenderingContext', undefined);
    render(<Page />);
  },
  contextLost: async () => {
    render(<Page />);
    await screen.findByTestId('stage3d');
    threeD().onContextLost?.();
  },
  labelFailed: async () => {
    render(<Page />);
    await screen.findByTestId('stage3d');
    threeD().onLabelFailed?.();
  },
  importFailed: async () => {
    render(<Page />);
    await screen.findByTestId('stage3d');
    threeD().onRenderFailed?.();
  },
};

const REASONS = Object.keys(causes) as FallbackReason[];

describe('数字の盤へ戻る 5 つの理由すべてで知らせる', () => {
  it.each(REASONS)('Given %s / When 数字の盤になる / Then 理由と「出目はほかの人と同じ」を盤の中に出し、読み上げる役割を持ち、閉じられる', async (reason) => {
    await causes[reason]();
    const text = await screen.findByText(FALLBACK_NOTES[reason]);
    expect(text).toHaveTextContent('出目はほかの人と同じです');
    expect(text).toHaveAttribute('role', 'status');
    expect(screen.getByRole('region', { name: STAGE_LABEL })).toContainElement(text);
    expect(closeButton()).toBeInTheDocument();
  });

  it('Given 理由の文 / When 並べる / Then 理由ごとに違う', () => {
    expect(new Set(Object.values(FALLBACK_NOTES)).size).toBe(REASONS.length);
  });
});

describe('知らせを出さない場面', () => {
  it('Given 3D で描けている / When 見る / Then 知らせも閉じるボタンも無い', async () => {
    render(<Page />);
    await screen.findByTestId('stage3d');
    expect(document.querySelector('.dice-stage-note')).toBeNull();
    expect(closeButton()).toBeNull();
  });

  it('Given 3D の塊を読んでいる間（Suspense の数字の盤） / When 見る / Then 知らせは無い', async () => {
    spy.suspend = true;
    render(<Page />);
    await waitFor(() => expect(spy.props).not.toBeNull());
    expect(screen.getByRole('region', { name: STAGE_LABEL })).toBeInTheDocument();
    expect(document.querySelector('.dice-stage-note')).toBeNull();
  });
});

describe('知らせを閉じる', () => {
  it('Given 知らせ / When 閉じる / Then 消えて、フォーカスは盤へ移り、盤を離れると盤の tabindex は残らない', async () => {
    await causes.webgl2();
    fireEvent.click(closeButton()!);
    expect(note('webgl2')).toBeNull();
    expect(closeButton()).toBeNull();
    const board = screen.getByRole('region', { name: STAGE_LABEL });
    expect(board).toHaveFocus();
    fireEvent.blur(board);
    expect(board).not.toHaveAttribute('tabindex');
  });

  it.each(REASONS)('Given %s を閉じた / When 振り直す / Then 同じページの中では出さない', async (reason) => {
    const view = { current: null as ReturnType<typeof render> | null };
    if (reason === 'reducedMotion') reduced = true;
    if (reason === 'webgl2') vi.stubGlobal('WebGL2RenderingContext', undefined);
    view.current = render(<Page />);
    if (reason === 'contextLost' || reason === 'labelFailed' || reason === 'importFailed') {
      await screen.findByTestId('stage3d');
      if (reason === 'contextLost') threeD().onContextLost?.();
      if (reason === 'labelFailed') threeD().onLabelFailed?.();
      if (reason === 'importFailed') threeD().onRenderFailed?.();
    }
    await screen.findByText(FALLBACK_NOTES[reason]);
    fireEvent.click(closeButton()!);
    view.current.rerender(<Page shown={[stageTray({ key: 'r9', owner: 'ゆう' })]} />);
    expect(screen.getByText('ゆう')).toBeInTheDocument();
    expect(note(reason)).toBeNull();
  });

  it('Given webgl2 の知らせを閉じた / When 別の理由（動きを減らす設定）で数字の盤になる / Then その知らせは出す', () => {
    vi.stubGlobal('WebGL2RenderingContext', undefined);
    render(<Page />);
    fireEvent.click(closeButton()!);
    turnOnReducedMotion();
    expect(note('reducedMotion')).toBeInTheDocument();
  });
});

describe('閉じたことを端末に覚えるのは「動きを減らす」だけ', () => {
  it('Given 動きを減らすの知らせを閉じた / When ページを開き直す / Then 出さない', () => {
    reduced = true;
    const first = render(<Page />);
    fireEvent.click(closeButton()!);
    expect(localStorage.getItem(STAGE_NOTE_KEY)).not.toBeNull();
    first.unmount();
    render(<Page />);
    expect(screen.getByRole('region', { name: STAGE_LABEL })).toBeInTheDocument();
    expect(note('reducedMotion')).toBeNull();
  });

  it('Given 前に閉じたことを覚えている / When 開く / Then 出さない', async () => {
    saveReducedMotionNoteDismissed();
    await causes.reducedMotion();
    expect(note('reducedMotion')).toBeNull();
  });

  it('Given 前に「動きを減らす」を閉じた / When 障害（webgl2）で数字の盤になる / Then 出す', async () => {
    saveReducedMotionNoteDismissed();
    await causes.webgl2();
    expect(note('webgl2')).toBeInTheDocument();
  });

  it.each(['webgl2', 'contextLost', 'importFailed', 'labelFailed'] as const)('Given %s の知らせ / When 閉じる / Then 端末に何も書かない（開き直したらまた出す）', async (reason) => {
    await causes[reason]();
    await screen.findByText(FALLBACK_NOTES[reason]);
    fireEvent.click(closeButton()!);
    expect(localStorage.getItem(STAGE_NOTE_KEY)).toBeNull();
  });
});
