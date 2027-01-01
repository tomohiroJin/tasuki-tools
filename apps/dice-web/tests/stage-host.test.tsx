/**
 * 舞台の差し込み口（#725 3D の Task 7）。3D の塊（`DiceStage3D`）は偽物に差し替え、読みに行ったか・何を渡したかを数える。
 *
 * このファイルは 3D を出す場面だけを置く。数字の盤になる場面（塊を 1 度も読まないことを数える）は、試験の順に依らないように
 * `stage-host-numbers.test.tsx` へ分けた（`vi.mock` の工場は塊を初めて読んだときに 1 度だけ走る）。
 * 読み込みの失敗は `stage-host-import-failed.test.tsx`（別の塊の差し替えが要る）。
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FALLBACK_NOTES, LITE_HINT, LITE_LABEL, NUMERALS_LABEL, QUALITY_LABEL } from '../src/copy-stage';
import { STAGE_LABEL } from '../src/copy-result';
import { STAGE_QUALITY_KEY } from '../src/storage/stage-quality';
import { StageHost } from '../src/stage/StageHost';
import type { DiceStage3DProps } from '../src/stage/DiceStage3D';
import { stageTray } from './support/stage-states';

const spy = vi.hoisted(() => ({ imports: 0, last: null as null | { props: unknown }, renders: 0, throwOnRender: false }));

vi.mock('../src/stage/DiceStage3D', () => {
  spy.imports += 1;
  return {
    default: function FakeStage3D(props: unknown) {
      spy.renders += 1;
      spy.last = { props };
      if (spy.throwOnRender) throw new Error('描画の例外');
      const { quality } = props as { quality: { material: string; lite: boolean } };
      return <div data-testid="stage3d" data-quality={`${quality.material}${quality.lite ? ' lite' : ''}`} />;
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

describe('3D が出る場面', () => {
  it('Given 3D が出ている / When ダイスの目を漢数字にする / Then 端末に書き、3D はその表記を受ける（初めは数字）', async () => {
    render(<StageHost {...props()} />);
    await screen.findByTestId('stage3d');
    const select = screen.getByLabelText(NUMERALS_LABEL) as HTMLSelectElement;
    expect(select.value).toBe('digits');
    expect(threeDProps().numerals).toBe('digits');

    fireEvent.change(select, { target: { value: 'kanji' } });

    expect(threeDProps().numerals).toBe('kanji');
    expect(JSON.parse(localStorage.getItem('tasuki.dice.numerals') as string)).toEqual({ version: 1, items: ['kanji'] });
  });

  it('Given WebGL2 が取れて動きを減らさない / When 描く / Then DiceStage3D が出て、trays と layout をそのまま受ける', async () => {
    const p = props({ layout: 'pair' });
    render(<StageHost {...p} />);
    expect(await screen.findByTestId('stage3d')).toBeInTheDocument();
    expect(spy.imports).toBe(1);
    expect(threeDProps().trays).toBe(p.trays);
    expect(threeDProps().layout).toBe('pair');
    expect(threeDProps().quality).toEqual({ material: 'standard', lite: false });
    // 数字の盤の理由は出さない
    expect(document.body.textContent).not.toContain('数字だけで表示');
  });

  it('Given 3D が出ている / When 描く / Then 材質の選択（ふつう・クリスタル・宝石・金属・石・木・骨）は「ふつう」、「軽い表示にする」は切', async () => {
    render(<StageHost {...props()} />);
    await screen.findByTestId('stage3d');
    const select = screen.getByLabelText(QUALITY_LABEL) as HTMLSelectElement;
    expect(select.value).toBe('standard');
    expect([...select.options].map((option) => option.textContent)).toEqual(['ふつう', 'クリスタル', '宝石', '金属', '石', '木', '骨']);
    const lite = screen.getByRole('checkbox', { name: LITE_LABEL });
    expect(lite).not.toBeChecked();
    expect(lite).toHaveAccessibleDescription(LITE_HINT);
  });

  it('Given 材質と軽い表示の両方の保存 / When 描く / Then 3D も選びもその組で出る', async () => {
    localStorage.setItem(STAGE_QUALITY_KEY, JSON.stringify({ version: 3, items: ['crystal', 'lite'] }));
    render(<StageHost {...props()} />);
    expect((await screen.findByTestId('stage3d')).getAttribute('data-quality')).toBe('crystal lite');
    expect((screen.getByLabelText(QUALITY_LABEL) as HTMLSelectElement).value).toBe('crystal');
    expect(screen.getByRole('checkbox', { name: LITE_LABEL })).toBeChecked();
  });

  it("Given 版 1 の保存（'crystal' = 前の既定） / When 描く / Then 「ふつう」で出る（新しいクリスタルにはならない）", async () => {
    localStorage.setItem(STAGE_QUALITY_KEY, JSON.stringify({ version: 1, items: ['crystal'] }));
    render(<StageHost {...props()} />);
    expect((await screen.findByTestId('stage3d')).getAttribute('data-quality')).toBe('standard');
  });

  it('Given 見た目を選ぶ / When 材質と軽い表示を順に変える / Then 片方を変えても他方は残り、そのつど保存に書き、3D は新しい見た目を受ける', async () => {
    render(<StageHost {...props()} />);
    await screen.findByTestId('stage3d');
    const select = screen.getByLabelText(QUALITY_LABEL);
    const lite = screen.getByRole('checkbox', { name: LITE_LABEL });
    const saved = (): unknown => JSON.parse(localStorage.getItem(STAGE_QUALITY_KEY) as string);
    const shown = (): string | null => screen.getByTestId('stage3d').getAttribute('data-quality');
    fireEvent.click(lite);
    expect([saved(), shown()]).toEqual([{ version: 3, items: ['standard', 'lite'] }, 'standard lite']);
    fireEvent.change(select, { target: { value: 'crystal' } });
    expect([saved(), shown()]).toEqual([{ version: 3, items: ['crystal', 'lite'] }, 'crystal lite']);
    fireEvent.click(lite);
    expect([saved(), shown()]).toEqual([{ version: 3, items: ['crystal'] }, 'crystal']);
    fireEvent.change(select, { target: { value: 'standard' } });
    expect([saved(), shown()]).toEqual([{ version: 3, items: ['standard'] }, 'standard']);
  });

  it('Given 知らない値が選ばれた / When 変える / Then 見た目も保存も変えない', async () => {
    render(<StageHost {...props()} />);
    await screen.findByTestId('stage3d');
    const select = screen.getByLabelText(QUALITY_LABEL) as HTMLSelectElement;
    const option = document.createElement('option');
    option.value = 'gold';
    select.append(option);
    fireEvent.change(select, { target: { value: 'gold' } });
    expect(screen.getByTestId('stage3d').getAttribute('data-quality')).toBe('standard');
    expect(localStorage.getItem(STAGE_QUALITY_KEY)).toBeNull();
  });

  it('Given 3D が出ている / When 文脈の喪失を知らせる / Then NumbersStage に戻り、理由を出し、切り替えは消える', async () => {
    render(<StageHost {...props()} />);
    await screen.findByTestId('stage3d');
    act(() => threeDProps().onContextLost());
    expect(screen.queryByTestId('stage3d')).toBeNull();
    expect(screen.getByRole('region', { name: STAGE_LABEL })).toBeInTheDocument();
    expect(screen.getByText(FALLBACK_NOTES.contextLost)).toBeInTheDocument();
    expect(screen.queryByLabelText(QUALITY_LABEL)).toBeNull();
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

  it('Given 3D が出ている / When 描画器を作れなかったと知らせる / Then NumbersStage に戻り、WebGL2 の理由（数字の盤と同じ注記）を出し、切り替えは消える', async () => {
    render(<StageHost {...props()} />);
    await screen.findByTestId('stage3d');
    act(() => threeDProps().onRendererUnavailable());
    expect(screen.queryByTestId('stage3d')).toBeNull();
    expect(screen.getByRole('region', { name: STAGE_LABEL })).toBeInTheDocument();
    expect(screen.getByText(FALLBACK_NOTES.webgl2)).toBeInTheDocument();
    expect(screen.queryByText(FALLBACK_NOTES.importFailed)).toBeNull();
    expect(screen.queryByLabelText(QUALITY_LABEL)).toBeNull();
  });

  it('Given 3D が出ている / When 描画器を作れなかったと知らせる / Then 理由の一言は数字の盤の中に出る（盤の区画の子は盤 1 つのまま。盤の箱を縮めない・#785）', async () => {
    const view = render(<StageHost {...props()} />);
    await screen.findByTestId('stage3d');
    act(() => threeDProps().onRendererUnavailable());
    const board = screen.getByRole('region', { name: STAGE_LABEL });
    expect(board).toContainElement(screen.getByText(FALLBACK_NOTES.webgl2));
    expect(view.container.children).toHaveLength(1);
    expect(view.container.firstElementChild).toBe(board);
  });

  it('Given 描画器を作れなかった後 / When 札が更新される / Then 同じページの中では 3D に戻さない', async () => {
    const view = render(<StageHost {...props()} />);
    await screen.findByTestId('stage3d');
    act(() => threeDProps().onRendererUnavailable());
    view.rerender(<StageHost {...props({ trays: [stageTray({ durationMs: 1000, elapsedMs: 600 })] })} />);
    expect(screen.queryByTestId('stage3d')).toBeNull();
  });

  it('Given getContext(webgl2) が null を返す端末 / When 描く / Then 下調べで文脈を作らず（getContext を呼ばず）、3D の舞台へ任せる', async () => {
    webgl2 = false;
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
    render(<StageHost {...props()} />);
    await screen.findByTestId('stage3d');
    expect(getContext).not.toHaveBeenCalled();
  });

  it('Given WebGL2 の型が無い環境 / When 描く / Then WebGL2 の理由で数字の盤', () => {
    vi.stubGlobal('WebGL2RenderingContext', undefined);
    render(<StageHost {...props()} />);
    expect(screen.getByText(FALLBACK_NOTES.webgl2)).toBeInTheDocument();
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
    // 待つのは理由の文（例外を受けた後にだけ出る）。数字の盤（region）は待たない:
    // 3D の塊がまだ解決していない回（このテストがファイルの最初に来た回）は、Suspense の代わりの表示も同じ NumbersStage で、
    // 例外の前に region が見えてしまう
    expect(await screen.findByText(FALLBACK_NOTES.importFailed)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: STAGE_LABEL })).toBeInTheDocument();
    expect(screen.queryByTestId('stage3d')).toBeNull();
    // 読み込み中の表示でなく、戻した後の盤（切り替えは 3D のときだけ出る）
    expect(screen.queryByLabelText(QUALITY_LABEL)).toBeNull();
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
