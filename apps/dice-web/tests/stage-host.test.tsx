/**
 * 舞台の差し込み口（#725 3D の Task 7）。3D の塊（`DiceStage3D`）は偽物に差し替え、読みに行ったか・何を渡したかを数える。
 *
 * **並びに意味がある**: `vi.mock` の工場は塊を初めて読んだときに 1 度だけ走る。数字の盤になるはずの場面（動きを減らす設定・
 * WebGL2 なし）を先に流し、そこで塊を 1 度も読んでいないことを見てから、3D を出す場面へ進む。
 * 読み込みの失敗は `stage-host-import-failed.test.tsx`（別の塊の差し替えが要る）。
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FALLBACK_NOTES, QUALITY_LITE_LABEL } from '../src/copy-stage';
import { HIDDEN_VALUE, PENDING_VALUE, STAGE_LABEL } from '../src/copy-result';
import { STAGE_QUALITY_KEY } from '../src/storage/stage-quality';
import { StageHost } from '../src/stage/StageHost';
import type { DiceStage3DProps } from '../src/stage/DiceStage3D';
import { hiddenStageTray, stageTray } from './support/stage-states';

const spy = vi.hoisted(() => ({ imports: 0, last: null as null | { props: unknown }, renders: 0, throwOnRender: false }));

vi.mock('../src/stage/DiceStage3D', () => {
  spy.imports += 1;
  return {
    default: function FakeStage3D(props: unknown) {
      spy.renders += 1;
      spy.last = { props };
      if (spy.throwOnRender) throw new Error('描画の例外');
      return <div data-testid="stage3d" data-quality={(props as { quality: string }).quality} />;
    },
  };
});

let reduced = false;
let mediaListeners: ((event: MediaQueryListEvent) => void)[] = [];
let webgl2 = true;

beforeEach(() => {
  reduced = false;
  webgl2 = true;
  mediaListeners = [];
  spy.last = null;
  spy.renders = 0;
  spy.throwOnRender = false;
  localStorage.clear();
  vi.stubGlobal('WebGL2RenderingContext', class {});
  vi.stubGlobal('matchMedia', (query: string) => ({
    // 設定は後から変わる（`matches` はそのときの値を読む）
    get matches(): boolean {
      return query.includes('prefers-reduced-motion') ? reduced : false;
    },
    media: query,
    addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => void mediaListeners.push(listener),
    removeEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => {
      mediaListeners = mediaListeners.filter((l) => l !== listener);
    },
  }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((type: string) =>
    type === 'webgl2' && webgl2 ? { getExtension: () => null } : null) as unknown as HTMLCanvasElement['getContext']);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const props = (over: Partial<DiceStage3DProps> = {}) => ({ trays: [stageTray({ durationMs: 1000, elapsedMs: 300 })], layout: 'single' as const, ...over });

const threeDProps = (): DiceStage3DProps => (spy.last as { props: DiceStage3DProps }).props;

describe('数字の盤になる場面（3D の塊を読みに行かない）', () => {
  it('Given 動きを減らす設定 / When 描く / Then NumbersStage が出て、DiceStage3D の import は 0 回', () => {
    reduced = true;
    render(<StageHost {...props()} />);
    expect(screen.getByRole('region', { name: STAGE_LABEL })).toBeInTheDocument();
    expect(screen.queryByTestId('stage3d')).toBeNull();
    expect(spy.imports).toBe(0);
    // 利用者自身の選びなので、理由は出さない
    expect(document.body.textContent).not.toContain('数字だけで表示');
  });

  it("Given getContext('webgl2') が null / When 描く / Then NumbersStage・import は 0 回で、理由を一言出す", () => {
    webgl2 = false;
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

  it('Given getContext が投げる / When 描く / Then 数字の盤（例外で落ちない）', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
      throw new Error('文脈を作れない');
    });
    render(<StageHost {...props()} />);
    expect(screen.getByRole('region', { name: STAGE_LABEL })).toBeInTheDocument();
    expect(spy.imports).toBe(0);
  });

  it('Given WebGL2 が無い（数字の盤） / When 転がっている振りを受ける / Then 札の elapsedMs は受けたまま（durationMs へ進めない）で、数字は待ちの表示', () => {
    webgl2 = false;
    render(<StageHost {...props({ trays: [stageTray({ durationMs: 1000, elapsedMs: 300 })] })} />);
    const values = [...document.querySelectorAll('.dice-card-value')].map((el) => el.textContent);
    expect(values).toEqual([PENDING_VALUE, PENDING_VALUE]);
  });

  it('Given 数字の盤 / When 見る / Then 品質の切り替えは無い', () => {
    webgl2 = false;
    render(<StageHost {...props()} />);
    expect(screen.queryByLabelText(QUALITY_LITE_LABEL)).toBeNull();
  });

  it('Given 数字の盤 / When 受けた trays と layout / Then そのまま NumbersStage に渡す（区画を自分で決めない）', () => {
    webgl2 = false;
    const trays = [stageTray({ key: 'a', slot: 0 }), hiddenStageTray({ key: 'b', slot: 1 })];
    render(<StageHost trays={trays} layout="pair" />);
    expect(document.querySelector('.dice-stage')?.getAttribute('data-layout')).toBe('pair');
    expect([...document.querySelectorAll('.dice-tray')].map((t) => t.getAttribute('data-slot'))).toEqual(['0', '1']);
    expect(screen.getByText(HIDDEN_VALUE)).toBeInTheDocument();
  });

  it('Given 3D が出ていない理由が WebGL2 以外 / When 見る / Then 塊は 1 度も読まれていない（この後の場面の前提）', () => {
    expect(spy.imports).toBe(0);
  });
});

describe('3D が出る場面', () => {
  it('Given WebGL2 が取れて動きを減らさない / When 描く / Then DiceStage3D が出て、trays と layout をそのまま受ける', async () => {
    const p = props({ layout: 'pair' });
    render(<StageHost {...p} />);
    expect(await screen.findByTestId('stage3d')).toBeInTheDocument();
    expect(spy.imports).toBe(1);
    expect(threeDProps().trays).toBe(p.trays);
    expect(threeDProps().layout).toBe('pair');
    expect(threeDProps().quality).toBe('crystal');
    // 数字の盤の理由は出さない
    expect(document.body.textContent).not.toContain('数字だけで表示');
  });

  it('Given 3D が出ている / When 描く / Then 軽量版の切り替えがあり、外れている', async () => {
    render(<StageHost {...props()} />);
    await screen.findByTestId('stage3d');
    expect(screen.getByLabelText(QUALITY_LITE_LABEL)).not.toBeChecked();
  });

  it("Given 保存が 'lite' / When 描く / Then DiceStage3D は quality 'lite' を受け、切り替えはチェック済み", async () => {
    localStorage.setItem(STAGE_QUALITY_KEY, JSON.stringify({ version: 1, items: ['lite'] }));
    render(<StageHost {...props()} />);
    expect((await screen.findByTestId('stage3d')).getAttribute('data-quality')).toBe('lite');
    expect(screen.getByLabelText(QUALITY_LITE_LABEL)).toBeChecked();
  });

  it("Given 切り替えを押す / When 外す・付ける / Then 保存に書き、3D は新しい品質を受ける", async () => {
    render(<StageHost {...props()} />);
    await screen.findByTestId('stage3d');
    fireEvent.click(screen.getByLabelText(QUALITY_LITE_LABEL));
    expect(JSON.parse(localStorage.getItem(STAGE_QUALITY_KEY) as string)).toEqual({ version: 1, items: ['lite'] });
    expect(screen.getByTestId('stage3d').getAttribute('data-quality')).toBe('lite');
    fireEvent.click(screen.getByLabelText(QUALITY_LITE_LABEL));
    expect(JSON.parse(localStorage.getItem(STAGE_QUALITY_KEY) as string)).toEqual({ version: 1, items: ['crystal'] });
    expect(screen.getByTestId('stage3d').getAttribute('data-quality')).toBe('crystal');
  });

  it('Given 切り替えの説明 / When aria-describedby を辿る / Then 説明の文', async () => {
    render(<StageHost {...props()} />);
    await screen.findByTestId('stage3d');
    expect(screen.getByLabelText(QUALITY_LITE_LABEL)).toHaveAccessibleDescription(/動きが重いとき/);
  });

  it('Given 3D が出ている / When 文脈の喪失を知らせる / Then NumbersStage に戻り、理由を出し、切り替えは消える', async () => {
    render(<StageHost {...props()} />);
    await screen.findByTestId('stage3d');
    act(() => threeDProps().onContextLost());
    expect(screen.queryByTestId('stage3d')).toBeNull();
    expect(screen.getByRole('region', { name: STAGE_LABEL })).toBeInTheDocument();
    expect(screen.getByText(FALLBACK_NOTES.contextLost)).toBeInTheDocument();
    expect(screen.queryByLabelText(QUALITY_LITE_LABEL)).toBeNull();
  });

  it('Given 3D が出ている / When 割り付けの失敗を知らせる / Then NumbersStage に戻り、数字の無いダイスのまま残らない', async () => {
    render(<StageHost {...props({ trays: [stageTray({ durationMs: 1000, elapsedMs: 1500, dice: [{ sides: 6, color: 'ruby', value: 3 }] })] })} />);
    await screen.findByTestId('stage3d');
    act(() => threeDProps().onLabelFailed());
    expect(screen.queryByTestId('stage3d')).toBeNull();
    expect(screen.getByText(FALLBACK_NOTES.labelFailed)).toBeInTheDocument();
    expect(document.querySelector('.dice-card-value')?.textContent).toBe('3');
  });

  it('Given 3D が出ている / When 描画の失敗を知らせる / Then NumbersStage に戻る', async () => {
    render(<StageHost {...props()} />);
    await screen.findByTestId('stage3d');
    act(() => threeDProps().onRenderFailed());
    expect(screen.queryByTestId('stage3d')).toBeNull();
    expect(screen.getByRole('region', { name: STAGE_LABEL })).toBeInTheDocument();
    expect(screen.getByText(FALLBACK_NOTES.importFailed)).toBeInTheDocument();
  });

  it('Given 3D が出ている / When 動きを減らす設定に変わる / Then NumbersStage に戻り、3D を外す', async () => {
    render(<StageHost {...props()} />);
    await screen.findByTestId('stage3d');
    reduced = true;
    act(() => mediaListeners.forEach((listener) => listener({ matches: true } as MediaQueryListEvent)));
    expect(screen.queryByTestId('stage3d')).toBeNull();
    expect(screen.getByRole('region', { name: STAGE_LABEL })).toBeInTheDocument();
  });

  it('Given 3D の部品が描画で例外を出す / When 描く / Then 画面を落とさず NumbersStage に戻る', async () => {
    spy.throwOnRender = true;
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<StageHost {...props()} />);
    await waitFor(() => expect(screen.getByRole('region', { name: STAGE_LABEL })).toBeInTheDocument());
    expect(screen.queryByTestId('stage3d')).toBeNull();
    expect(screen.getByText(FALLBACK_NOTES.importFailed)).toBeInTheDocument();
    errors.mockRestore();
  });

  it('Given 戻した後 / When 札が更新される / Then 同じページの中では 3D に戻さない', async () => {
    const view = render(<StageHost {...props()} />);
    await screen.findByTestId('stage3d');
    act(() => threeDProps().onContextLost());
    view.rerender(<StageHost {...props({ trays: [stageTray({ durationMs: 1000, elapsedMs: 600 })] })} />);
    expect(screen.queryByTestId('stage3d')).toBeNull();
  });
});
