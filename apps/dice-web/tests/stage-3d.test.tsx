/**
 * 3D の舞台の部品（#725 3D の Task 6）。jsdom に WebGL は無いので、three の `WebGLRenderer`・`PMREMGenerator` を偽物に差し替える
 * （場面・材質・UV・区画・ループの配線は本物が通る）。**伏せた札の DOM に出目が出ないこと**・region が 1 つで隠した数字の盤が読み上げること・
 * 転がりを計算し直さないこと・後片付けを見る。
 */
import { act, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { Texture } from 'three';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as chooseRoll from '../src/stage/choose-roll';
import { STAGE_EMPTY, STAGE_LABEL, HIDDEN_VALUE } from '../src/copy-result';
import DiceStage3D from '../src/stage/DiceStage3D';
import { buildCrystalEnvironmentScene, buildEnvironmentScene } from '../src/stage/die-looks';
import { preloadDiceRenderer } from '../src/stage/use-dice-renderer';
import type { StageTray } from '../src/stage/types';
import { fakeContext } from './support/stage-canvas';
import { hiddenStageTray, stageTray } from './support/stage-states';
import { LOOKS, type LookName } from './support/looks';

const fake = vi.hoisted(() => ({
  renderers: [] as { calls: string[]; viewports: number[][]; rendered: number; disposed: number; lost: number; sizes: number[][] }[],
  failConstruct: false,
  failEnvironment: false,
  /** 偽の `fromScene` に渡された環境の場面の網の数と sigma */
  environments: [] as { meshes: number; sigma: number | undefined }[],
}));

vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  class FakeRenderer {
    readonly calls: string[] = [];
    readonly viewports: number[][] = [];
    rendered = 0;
    disposed = 0;
    lost = 0;
    readonly sizes: number[][] = [];
    autoClear = true;
    shadowMap = { enabled: false };
    constructor(readonly params: unknown) {
      if (fake.failConstruct) throw new Error('WebGL2 が取れない');
      fake.renderers.push(this);
    }
    setClearColor(): void {}
    setPixelRatio(): void {}
    setSize(w: number, h: number): void {
      this.sizes.push([w, h]);
    }
    setScissorTest(): void {}
    setScissor(): void {}
    setViewport(x: number, y: number, w: number, h: number): void {
      this.viewports.push([x, y, w, h]);
    }
    clear(): void {
      this.calls.push('clear');
    }
    render(): void {
      this.rendered += 1;
    }
    dispose(): void {
      this.disposed += 1;
    }
    forceContextLoss(): void {
      this.lost += 1;
    }
  }
  class FakePmrem {
    fromScene(scene: { children: readonly unknown[] }, sigma?: number) {
      fake.environments.push({ meshes: scene.children.length, sigma });
      if (fake.failEnvironment) throw new Error('環境の地図が作れない');
      return { texture: new actual.Texture(), dispose: vi.fn() };
    }
    dispose(): void {}
  }
  return { ...actual, WebGLRenderer: FakeRenderer, PMREMGenerator: FakePmrem };
});

vi.mock('../src/stage/choose-roll', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/stage/choose-roll')>();
  return { ...actual, stepChoice: vi.fn(actual.stepChoice) };
});

const stepChoice = chooseRoll.stepChoice as unknown as ReturnType<typeof vi.fn>;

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

let queue: Map<number, FrameRequestCallback>;
const cancelFrame = vi.fn();

/** 偽の予約を、新しい予約が無くなるか上限まで流す */
function frames(count: number): void {
  for (let i = 0; i < count; i++) {
    const first = [...queue.entries()][0];
    if (first === undefined) return;
    queue.delete(first[0]);
    act(() => first[1](0));
  }
}

/**
 * 選ぶ計算が終わるまでフレームを流す。終わったかは、1 フレーム流しても stepChoice が呼ばれないことで見る
 * （選んでいる盤があれば、1 フレームに 1 回必ず呼ばれる）。
 * 1 フレームに進む計算の量は本物の時計（`COMPUTE.frameBudgetMs`）で決まるので、決まった回数（例 12）を流す形は、
 * 遅い機械や混んだ CI では終わり切らずに落ちる（2026-12-12、PR #776 の CI で 13 ≠ 12）。回数でなく終わりを待つ。
 */
function settle(limit = 5000): void {
  for (let i = 0; i < limit; i++) {
    const before = stepChoice.mock.calls.length;
    const first = [...queue.entries()][0];
    if (first === undefined) return;
    queue.delete(first[0]);
    act(() => first[1](0));
    if (i > 0 && stepChoice.mock.calls.length === before) return;
  }
  throw new Error(`選ぶ計算が ${limit} フレームで終わらない`);
}

// 描画器の塊は動的 import（ADR 0044）。初めの 1 度は非同期なので、先に読んでおき、各試験は同期の作り直しで見る
// （読み込みの失敗は stage-3d-main-renderer-import.test.tsx が見る）
beforeAll(async () => {
  await preloadDiceRenderer();
});

beforeEach(() => {
  fake.renderers.length = 0;
  fake.failConstruct = false;
  fake.failEnvironment = false;
  fake.environments.length = 0;
  queue = new Map();
  let next = 1;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    queue.set(next, cb);
    return next++;
  });
  cancelFrame.mockImplementation((handle: number) => {
    queue.delete(handle);
  });
  vi.stubGlobal('cancelAnimationFrame', cancelFrame);
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: (name: string) => TOKENS[name] ?? '', fontSize: '16px' }));
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}) });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => fakeContext().ctx) as unknown as HTMLCanvasElement['getContext']);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const handlers = () => ({ onContextLost: vi.fn(), onLabelFailed: vi.fn(), onRenderFailed: vi.fn(), onRendererUnavailable: vi.fn() });

function stage(trays: readonly StageTray[], over: Partial<{ quality: LookName; layout: 'single' | 'pair' | 'quad' }> = {}, h = handlers()) {
  const element = (
    <DiceStage3D trays={trays} quality={LOOKS[over.quality ?? 'standard']} numerals="digits" layout={over.layout ?? 'single'} onContextLost={h.onContextLost} onLabelFailed={h.onLabelFailed} onRenderFailed={h.onRenderFailed} onRendererUnavailable={h.onRendererUnavailable} />
  );
  return { element, h };
}

describe('読み上げと DOM', () => {
  it('Given 他人の伏せた札 / When 描く / Then 3D の部品の DOM（属性・aria・字）に数字が無く、隠した NumbersStage の札は「？」', () => {
    const { element } = stage([hiddenStageTray({ durationMs: 60000 })]);
    const { container } = render(element);
    frames(3);
    const board = container.querySelector('.dice-stage3d-board') as HTMLElement;
    // 3D の部品（canvas と名前）に、数字の字も、数字を含む属性も無い
    expect(board.textContent).toBe('ゆう');
    // 区画の位置（style の left・top の px）を除くと、数字が 1 つも出てこない
    expect(board.outerHTML.replace(/ (style|class)="[^"]*"/g, '')).not.toMatch(/\d/);
    const attributes = [board, ...board.querySelectorAll('*')].flatMap((el) => [...el.attributes].map((a) => `${a.name}=${a.value}`));
    expect(attributes.filter((a) => /value|data-(?!layout)|aria-(?!hidden)/.test(a))).toEqual([]);
    expect(screen.getByRole('region', { name: STAGE_LABEL }).textContent).toContain(HIDDEN_VALUE);
  });

  it('Given 値つきの札 / When 描く / Then 3D の部品（canvas と名前）の DOM に出目の字が出ない', () => {
    const { element } = stage([stageTray({ durationMs: 60000, dice: [{ sides: 20, color: 'ruby', value: 17 }] })]);
    const { container } = render(element);
    frames(3);
    const board = container.querySelector('.dice-stage3d-board') as HTMLElement;
    expect(board.innerHTML).not.toContain('17');
    expect(board.textContent).toBe('あや');
  });

  it('Given 3D の舞台 / When region を数える / Then 名前「ダイスの数字」の region は 1 つで、祖先に ui-visually-hidden があり、hidden 属性は無い', () => {
    const { element } = stage([stageTray({ durationMs: 60000 })]);
    const { container } = render(element);
    const regions = screen.getAllByRole('region', { name: STAGE_LABEL });
    expect(regions).toHaveLength(1);
    expect((regions[0] as HTMLElement).closest('.ui-visually-hidden')).not.toBeNull();
    expect(container.querySelector('[hidden]')).toBeNull();
    expect(container.querySelector('.dice-stage3d')?.getAttribute('role')).toBeNull();
  });

  it('Given canvas と区画の名前 / When aria を見る / Then どちらも aria-hidden（二重に読ませない）で、canvas は操作を奪わない', () => {
    const { element } = stage([stageTray({ durationMs: 60000 })]);
    const { container } = render(element);
    expect(container.querySelector('canvas')?.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('.dice-stage3d-name')?.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('canvas')?.hasAttribute('tabindex')).toBe(false);
  });
});

describe('区画', () => {
  it('Given pair の 2 盤 / When 描く / Then 区画の名前が slotRects の左右に付き、描画器は区画ごとのビューポートへ描く', () => {
    const trays = [stageTray({ key: 'a', slot: 0, durationMs: 60000 }), hiddenStageTray({ key: 'b', slot: 1, durationMs: 60000 })];
    const { element } = stage(trays, { layout: 'pair' });
    const { container } = render(element);
    frames(4);
    const names = [...container.querySelectorAll<HTMLElement>('.dice-stage3d-name')];
    expect(names.map((n) => n.textContent)).toEqual(['あや', 'ゆう']);
    expect(names[0]?.style.left).toBe('0px');
    expect(Number.parseFloat(names[1]?.style.left ?? '0')).toBeGreaterThan(300);
    const viewports = (fake.renderers[0] as (typeof fake.renderers)[number]).viewports;
    expect(viewports.length).toBeGreaterThanOrEqual(2);
    const x = new Set(viewports.map((v) => v[0]));
    expect(x.size).toBe(2);
  });
});

describe('計算し直さない', () => {
  it('Given 盤の slot が 0 から 1 に変わる / When 描き直す / Then 同じ鍵の転がりを使い、stepChoice を呼び直さない', () => {
    const { element } = stage([stageTray({ durationMs: 60000, slot: 0 })], { layout: 'pair' });
    const view = render(element);
    settle();
    const calls = stepChoice.mock.calls.length;
    expect(calls).toBeGreaterThan(0);
    view.rerender(stage([stageTray({ durationMs: 60000, slot: 1 })], { layout: 'pair' }).element);
    frames(4);
    expect(stepChoice.mock.calls.length).toBe(calls);
  });

  it('Given 遅い端末（時計が 1 回見るごとに 9ms 進み、1 フレームに 1 刻みしか進まない）/ When 選び終えてから layout を変える / Then stepChoice を呼び直さない', () => {
    let t = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (t += 9));
    const tray = stageTray({ durationMs: 60000 });
    const view = render(stage([tray], { layout: 'single' }).element);
    settle();
    const calls = stepChoice.mock.calls.length;
    // 選ぶ計算が実際に走ったこと（0 回のまま 0 = 0 で通る偽の緑を止める）
    expect(calls).toBeGreaterThan(0);
    view.rerender(stage([tray], { layout: 'pair' }).element);
    frames(4);
    expect(stepChoice.mock.calls.length).toBe(calls);
  });

  it('Given layout が single から pair に変わる / When 描き直す / Then stepChoice を呼び直さない', () => {
    const tray = stageTray({ durationMs: 60000 });
    const view = render(stage([tray], { layout: 'single' }).element);
    settle();
    const calls = stepChoice.mock.calls.length;
    // 選ぶ計算が実際に走ったこと（0 回のまま 0 = 0 で通る偽の緑を止める）
    expect(calls).toBeGreaterThan(0);
    view.rerender(stage([tray], { layout: 'pair' }).element);
    frames(4);
    expect(stepChoice.mock.calls.length).toBe(calls);
    expect(fake.renderers).toHaveLength(1);
  });

  it('Given 石を選んだ舞台 / When 盤が届いて転がりを選ぶ / Then 選ぶ計算に石が渡る（材質ごとの重さの感じ。#913）', () => {
    // Given
    stepChoice.mockClear();

    // When
    render(stage([stageTray({ durationMs: 60000 })], { quality: 'stone' }).element);
    settle();

    // Then
    expect(new Set(stepChoice.mock.calls.map((call) => (call[1] as { material: string }).material))).toEqual(new Set(['stone']));
  });

  it('Given 品質を切り替える / When 描き直す / Then stepChoice を呼び直さず、描画器は作り直して古いものを解く', () => {
    const tray = stageTray({ durationMs: 60000 });
    const view = render(stage([tray], { quality: 'crystal' }).element);
    settle();
    const calls = stepChoice.mock.calls.length;
    view.rerender(stage([tray], { quality: 'lite' }).element);
    frames(4);
    expect(stepChoice.mock.calls.length).toBe(calls);
    expect(fake.renderers).toHaveLength(2);
    const [old, current] = fake.renderers as [(typeof fake.renderers)[number], (typeof fake.renderers)[number]];
    expect(old.disposed).toBe(1);
    expect(old.lost).toBe(1);
    expect(current.disposed).toBe(0);
    expect(current.rendered).toBeGreaterThan(0);
  });
});

describe('後片付け', () => {
  it('Given 部品が外れる / When アンマウント / Then 描画器を解いて文脈を手放し、フレームの予約を取り消す', () => {
    const view = render(stage([stageTray({ durationMs: 60000 })]).element);
    frames(2);
    expect(queue.size).toBeGreaterThan(0);
    view.unmount();
    const renderer = fake.renderers[0] as (typeof fake.renderers)[number];
    expect(renderer.disposed).toBe(1);
    expect(renderer.lost).toBe(1);
    expect(cancelFrame).toHaveBeenCalled();
    expect(queue.size).toBe(0);
  });

  it('Given 品質を 20 回切り替える / When 最後まで見る / Then 描画器は作るたびに 1 つ前を解き、生きているのは 1 つだけ', () => {
    const tray = stageTray({ durationMs: 60000 });
    const view = render(stage([tray], { quality: 'crystal' }).element);
    for (let i = 0; i < 20; i++) {
      view.rerender(stage([tray], { quality: i % 2 === 0 ? 'lite' : 'crystal' }).element);
    }
    const alive = fake.renderers.filter((r) => r.disposed === 0);
    expect(fake.renderers).toHaveLength(21);
    expect(alive).toHaveLength(1);
    expect(fake.renderers.filter((r) => r.lost === 1)).toHaveLength(20);
  });
});

describe('React の StrictMode（開発時の二重の effect）', () => {
  it('Given StrictMode で描く / When 描いたあとアンマウントする / Then 描画器は 1 つだけ作り、描いている間に文脈を手放さず、アンマウントで 1 度だけ手放す（捨てた canvas に作り直さない）', () => {
    const { element, h } = stage([stageTray({ durationMs: 60000 })]);
    const view = render(<StrictMode>{element}</StrictMode>);
    frames(3);
    // 描画器は canvas ごとに 1 つ。表面（canvas）が決まる前の二重の effect は何も作らず、決まった後は 1 回だけ作る
    expect(fake.renderers).toHaveLength(1);
    const [renderer] = fake.renderers as [(typeof fake.renderers)[number]];
    expect(renderer.disposed, '描いている間は解かない').toBe(0);
    expect(renderer.lost, '描いている間は文脈を手放さない').toBe(0);
    expect(h.onContextLost).not.toHaveBeenCalled();
    expect(h.onRenderFailed).not.toHaveBeenCalled();
    view.unmount();
    expect(renderer.disposed).toBe(1);
    expect(renderer.lost).toBe(1);
  });
});

describe('退避の知らせ', () => {
  it('Given 描画器を作れない（WebGL2 が取れない） / When 描く / Then onRendererUnavailable を呼ぶ（onRenderFailed ではない）', () => {
    fake.failConstruct = true;
    const { element, h } = stage([stageTray({ durationMs: 60000 })]);
    render(element);
    expect(h.onRendererUnavailable).toHaveBeenCalled();
    expect(h.onRenderFailed).not.toHaveBeenCalled();
  });

  it('Given 環境の地図が作れない / When 描く / Then onRendererUnavailable を呼び、作りかけの描画器を解く', () => {
    fake.failEnvironment = true;
    const { element, h } = stage([stageTray({ durationMs: 60000 })]);
    render(element);
    expect(h.onRendererUnavailable).toHaveBeenCalled();
    expect(fake.renderers[0]?.disposed).toBe(1);
    expect(fake.renderers[0]?.lost).toBe(1);
  });

  it('Given 文脈の喪失 / When canvas に webglcontextlost が届く / Then onContextLost を呼ぶ', () => {
    const { element, h } = stage([stageTray({ durationMs: 60000 })]);
    const { container } = render(element);
    act(() => {
      container.querySelector('canvas')?.dispatchEvent(new Event('webglcontextlost'));
    });
    expect(h.onContextLost).toHaveBeenCalledTimes(1);
  });

  it('Given 自分の片付け / When アンマウント / Then 文脈の喪失として知らせない', () => {
    const { element, h } = stage([stageTray({ durationMs: 60000 })]);
    const view = render(element);
    const canvas = view.container.querySelector('canvas') as HTMLCanvasElement;
    view.unmount();
    canvas.dispatchEvent(new Event('webglcontextlost'));
    expect(h.onContextLost).not.toHaveBeenCalled();
  });

  it('Given 範囲外の値（d6 の 7） / When 選び終える / Then onLabelFailed を呼ぶ', () => {
    const { element, h } = stage([stageTray({ durationMs: 1000, elapsedMs: 1500, dice: [{ sides: 6, color: 'ruby', value: 7 }] })]);
    render(element);
    frames(3);
    expect(h.onLabelFailed).toHaveBeenCalled();
  });

  it('Given トークンが #rrggbb でない / When 描く / Then 別の色で代えず onRenderFailed を呼ぶ', () => {
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: (name: string) => (name === '--dice-ruby' ? 'rgba(1,2,3,0.5)' : (TOKENS[name] ?? '')), fontSize: '16px' }));
    const { element, h } = stage([stageTray({ durationMs: 60000 })]);
    render(element);
    expect(h.onRenderFailed).toHaveBeenCalled();
    expect(fake.renderers).toHaveLength(0);
  });
});

describe('描く', () => {
  it('Given 値つきの札 / When 選び終えて描く / Then 描画器へ渡る（render が呼ばれ、区画の大きさ 800×600 で resize）', () => {
    const { element } = stage([stageTray({ durationMs: 60000 })]);
    render(element);
    settle();
    frames(4);
    const renderer = fake.renderers[0] as (typeof fake.renderers)[number];
    expect(renderer.sizes[0]).toEqual([800, 600]);
    expect(renderer.rendered).toBeGreaterThan(3);
  });

  it('Given 全部止まった盤 / When 描き終える / Then 次の予約が無い', () => {
    const { element } = stage([stageTray({ durationMs: 1000, elapsedMs: 1500 })]);
    render(element);
    frames(10);
    expect(queue.size).toBe(0);
  });

  it('Given 空の盤の一覧 / When 描く / Then 例外なく、盤の名前は無い', () => {
    const { element } = stage([]);
    const { container } = render(element);
    frames(3);
    expect(container.querySelectorAll('.dice-stage3d-name')).toHaveLength(0);
    expect(Texture).toBeDefined();
  });
});

describe('環境の地図の作り分け', () => {
  /** 場面の網の数（2 つの環境を見分ける性質）。作った場面は解く */
  function meshesOf(build: typeof buildEnvironmentScene): number {
    const environment = build();
    const count = environment.scene.children.length;
    environment.dispose();
    return count;
  }
  const standardMeshes = meshesOf(buildEnvironmentScene);
  const crystalMeshes = meshesOf(buildCrystalEnvironmentScene);

  it('前提: 2 つの環境の場面は網の数で見分けられる', () => {
    expect(standardMeshes).not.toBe(crystalMeshes);
  });

  it.each([
    ['standard', standardMeshes, 0.04],
    ['lite', standardMeshes, 0.04],
    ['crystal', crystalMeshes, 0],
    ['crystalLite', crystalMeshes, 0],
    ['gem', standardMeshes, 0.04],
    ['metal', standardMeshes, 0.04],
    ['stone', standardMeshes, 0.04],
    ['wood', standardMeshes, 0.04],
    ['bone', standardMeshes, 0.04],
  ] as const)('Given 見た目 %s / When 描画器を作る / Then 環境の地図は、その見た目の場面と sigma 1 回だけで作る', (quality, meshes, sigma) => {
    const { element } = stage([stageTray({ durationMs: 60000 })], { quality });
    render(element);
    frames(2);
    expect(fake.environments).toEqual([{ meshes, sigma }]);
  });
});

describe('まだ振られていない盤（空の盤）', () => {
  it('Given 盤が 1 つも無い / When 描く / Then 空の盤（--empty）の箱の中に「まだ振られていません」が飾りの字で出る（読み上げは数字の盤が持つので二重にしない）', () => {
    const { element } = stage([]);
    const { container } = render(element);
    const board = container.querySelector('.dice-stage3d-board') as HTMLElement;
    expect(board.classList.contains('dice-stage3d-board--empty')).toBe(true);
    const note = board.querySelector('.dice-stage3d-empty') as HTMLElement;
    expect(note.textContent).toBe(STAGE_EMPTY);
    expect(note.getAttribute('aria-hidden')).toBe('true');
    // 読み上げの側（隠した数字の盤）は同じ文を持つ。その文を読ませるのはこちらの 1 か所
    const region = screen.getByRole('region', { name: STAGE_LABEL });
    expect(region.textContent).toBe(STAGE_EMPTY);
    expect(region.closest('.ui-visually-hidden')).not.toBeNull();
  });

  it('Given 盤が出た / When 描く / Then 空の盤の箱と字は無く、盤の名前だけが出る', () => {
    const { element } = stage([stageTray({ durationMs: 60000 })]);
    const { container } = render(element);
    const board = container.querySelector('.dice-stage3d-board') as HTMLElement;
    expect(board.classList.contains('dice-stage3d-board--empty')).toBe(false);
    expect(container.querySelector('.dice-stage3d-empty')).toBeNull();
  });

  it('Given 盤が無い状態から盤が出る / When 描き直す / Then 空の盤の字が消え、描画器は作り直されない', () => {
    const empty = stage([]);
    const { container, rerender } = render(empty.element);
    frames(3);
    expect(fake.renderers).toHaveLength(1);
    rerender(stage([stageTray({ durationMs: 60000 })]).element);
    frames(3);
    expect(container.querySelector('.dice-stage3d-empty')).toBeNull();
    expect(fake.renderers).toHaveLength(1);
  });
});
