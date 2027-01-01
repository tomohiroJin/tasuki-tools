/**
 * 舞台の Worker の処理（ADR 0044 決定 1・3・4。計画の Task 2）。入口（`self.onmessage`・`requestAnimationFrame`）は薄く、
 * 処理は送り口・描画器の作り方・「次の表示まで待つ」関数を注入して回す。jsdom に WebGL は無いので、描画器は偽物。
 * 環境の地図の作り分けだけは本物の `createDiceRenderer` を three の偽物で通して、Worker の道も同じ関数を通ることを見る。
 */
import { SRGBColorSpace, Texture } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDiceRenderer, type RendererHandle } from '../src/stage/dice-renderer';
import { atlasKeyOf } from '../src/stage/face-atlas';
import { settingsOf, type RenderSettings } from '../src/stage/quality-settings';
import type { StageTokens } from '../src/stage/stage-colors';
import type { TrayDraw } from '../src/stage/stage-scene';
import type { SlotRect } from '../src/stage/camera-fit';
import { createWorkerRuntime, type WorkerRuntimeDeps } from '../src/stage/worker-runtime';
import type { HostToWorker, WorkerToHost } from '../src/stage/worker-protocol';
import { LOOKS } from './support/looks';

const fake = vi.hoisted(() => ({ environments: [] as { meshes: number; sigma: number | undefined }[], renderers: 0 }));

vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  class FakeRenderer {
    autoClear = true;
    shadowMap = { enabled: false };
    constructor() {
      fake.renderers += 1;
    }
    setClearColor(): void {}
    setPixelRatio(): void {}
    setSize(): void {}
    dispose(): void {}
    forceContextLoss(): void {}
  }
  class FakePmrem {
    fromScene(scene: { children: readonly unknown[] }, sigma?: number) {
      fake.environments.push({ meshes: scene.children.length, sigma });
      return { texture: new actual.Texture(), dispose: vi.fn() };
    }
    dispose(): void {}
  }
  return { ...actual, WebGLRenderer: FakeRenderer, PMREMGenerator: FakePmrem };
});

class FakeOffscreenCanvas {
  readonly listeners = new Map<string, () => void>();
  addEventListener(type: string, listener: () => void): void {
    this.listeners.set(type, listener);
  }
  removeEventListener(type: string): void {
    this.listeners.delete(type);
  }
}
class FakeImageBitmap {}

const color = { css: '#112233', value: 0x112233 };
const tokens: StageTokens = {
  floor: color,
  wall: color,
  ink: color,
  outline: color,
  dice: { ruby: color, sapphire: color, emerald: color, amethyst: color, amber: color, clear: color },
  fontDisplay: 'serif',
  fontBody: 'serif',
};
const standard = settingsOf(LOOKS.standard);

beforeEach(() => {
  vi.stubGlobal('OffscreenCanvas', FakeOffscreenCanvas);
  vi.stubGlobal('ImageBitmap', FakeImageBitmap);
  fake.environments.length = 0;
  fake.renderers = 0;
});
afterEach(() => {
  vi.unstubAllGlobals();
});

interface FakeRenderer {
  readonly handle: RendererHandle;
  readonly calls: string[];
  readonly drawn: { frames: readonly TrayDraw[]; rects: readonly SlotRect[] }[];
  lostCallback: () => void;
  failDraw: boolean;
}

function harness(options: { createReturnsNull?: boolean } = {}) {
  const posts: WorkerToHost[] = [];
  const calls: string[] = [];
  const renderers: FakeRenderer[] = [];
  const presentations: (() => void)[] = [];
  const deps: WorkerRuntimeDeps = {
    post: (message) => {
      posts.push(message);
      calls.push(`post:${message.type}`);
    },
    createRenderer: (_canvas, _settings, _tokens, onContextLost) => {
      calls.push('create');
      if (options.createReturnsNull === true) return null;
      const renderer: FakeRenderer = {
        calls: [],
        drawn: [],
        lostCallback: onContextLost,
        failDraw: false,
        handle: {
          resize: (w, h, dpr) => renderer.calls.push(`resize:${w}x${h}@${dpr}`),
          draw: (frames, rects) => {
            if (renderer.failDraw) throw new Error('描けない');
            // 本物の描画器と同じく、組み立てがあれば格子を引く
            for (const frame of frames) {
              if (frame.build === null) continue;
              frame.build.physical.forEach((die, i) => {
                const texts = frame.build?.labels.kind === 'labels' ? frame.build.labels.perDie[i] : undefined;
                if (texts !== undefined) frame.build?.atlasFor(die.kind, texts, tokens.dice[(frame.build as { colors: readonly string[] }).colors[i] as 'ruby']);
              });
            }
            renderer.drawn.push({ frames, rects });
            calls.push('renderer.draw');
            return true;
          },
          dispose: () => {
            renderer.calls.push('dispose');
            calls.push('dispose');
          },
        },
      };
      renderers.push(renderer);
      return renderer.handle;
    },
    afterPresent: (done) => {
      calls.push('afterPresent');
      presentations.push(done);
    },
  };
  const runtime = createWorkerRuntime(deps);
  return {
    runtime,
    posts,
    calls,
    renderers,
    presentations,
    send: (message: unknown) => runtime.handle(message),
  };
}

const canvas = () => new FakeOffscreenCanvas();
const init = (gen: number, settings: RenderSettings = standard): HostToWorker => ({ type: 'init', gen, canvas: canvas() as unknown as OffscreenCanvas, settings, tokens, size: { width: 300, height: 200, pixelRatio: 2 } });

const RECTS: SlotRect[] = [{ slot: 0, x: 0, y: 0, width: 300, height: 200 }];
const board = { width: 16, depth: 12 };

function buildOf(key: string, text: string) {
  return {
    key,
    physical: [{ kind: 'd6' as const, source: 0, role: 'single' as const }],
    colors: ['ruby' as const],
    labels: { kind: 'labels' as const, perDie: [[{ text, underline: false }]] },
  };
}
const atlasKey = (text: string, settings: RenderSettings = standard): string => atlasKeyOf({ kind: 'd6', texts: [{ text, underline: false }], color, cellPx: settings.labelPx, plate: settings.plate });

function draw(gen: number, seq: number, over: Partial<Extract<HostToWorker, { type: 'draw' }>> = {}): HostToWorker {
  return { type: 'draw', gen, seq, frames: [{ key: 'a', slot: 0, board, pose: new Float32Array([1]) }], rects: RECTS, builds: [], atlases: [], ...over };
}

describe('init', () => {
  it('Given init / When 受ける / Then 描画器を作り、大きさを当てて ready（同じ gen）', () => {
    const h = harness();
    h.send(init(4));
    expect(h.renderers).toHaveLength(1);
    expect(h.renderers[0]!.calls).toEqual(['resize:300x200@2']);
    expect(h.posts).toEqual([{ type: 'ready', gen: 4 }]);
  });

  it('Given 描画器を作れない（WebGL2 が取れない・環境の地図が作れない） / When init / Then unavailable（ready は返さない）', () => {
    const h = harness({ createReturnsNull: true });
    h.send(init(1));
    expect(h.posts).toEqual([{ type: 'unavailable', gen: 1 }]);
  });

  it('Given 描画器の作成が投げる / When init / Then unavailable', () => {
    const h = harness();
    const original = vi.fn(() => {
      throw new Error('作れない');
    });
    const runtime = createWorkerRuntime({ post: (m) => h.posts.push(m), createRenderer: original, afterPresent: () => undefined });
    runtime.handle(init(2));
    expect(h.posts).toEqual([{ type: 'unavailable', gen: 2 }]);
  });

  it('Given 2 度目の init（品質の替え） / When 受ける / Then 前の描画器を解いてから作り、前の格子・組み立ては捨てる', () => {
    const h = harness();
    h.send(init(1));
    h.send(draw(1, 1, { builds: [buildOf('a', '3')], atlases: [{ key: atlasKey('3'), bitmap: new FakeImageBitmap() as unknown as ImageBitmap }] }));
    h.send(init(2));
    expect(h.calls.filter((c) => c === 'create' || c === 'dispose')).toEqual(['create', 'dispose', 'create']);
    // 2 度目の世代では、前の世代で受けた格子は無い（主スレッドが全部載せ直す）
    const before = h.posts.length;
    h.send(draw(2, 1, { builds: [buildOf('a', '3')], atlases: [] }));
    expect(h.posts.slice(before)).toEqual([{ type: 'failed', gen: 2 }]);
  });
});

describe('draw', () => {
  it('Given 格子の画像つきの draw / When 描く / Then 画像からテクスチャを作り（sRGB）、描画器の組み立ての格子として引ける', () => {
    const h = harness();
    h.send(init(1));
    const bitmap = new FakeImageBitmap() as unknown as ImageBitmap;
    h.send(draw(1, 1, { builds: [buildOf('a', '3')], atlases: [{ key: atlasKey('3'), bitmap }] }));
    expect(h.posts.map((p) => p.type)).toEqual(['ready', 'drawn']);
    const frame = h.renderers[0]!.drawn[0]!.frames[0]!;
    expect(frame.build).not.toBeNull();
    const texture = frame.build!.atlasFor('d6', [{ text: '3', underline: false }], color);
    expect(texture).toBeInstanceOf(Texture);
    expect(texture.image).toBe(bitmap);
    expect(texture.colorSpace).toBe(SRGBColorSpace);
    expect(texture.version).toBeGreaterThan(0);
  });

  it('Given 暗い字の札の格子（金属の緑） / When 描く / Then 暗い字の鍵で引け、象牙の字の鍵とは別物', () => {
    const h = harness();
    h.send(init(1));
    const key = (ink: 'light' | 'dark') => atlasKeyOf({ kind: 'd6', texts: [{ text: '3', underline: false }], color, cellPx: 256, plate: true, ink });
    const [light, dark] = [new FakeImageBitmap(), new FakeImageBitmap()] as unknown as [ImageBitmap, ImageBitmap];
    const metal = { ...(init(2) as Extract<HostToWorker, { type: 'init' }>), settings: settingsOf({ material: 'metal', lite: false }) };
    h.send(metal);
    h.send(draw(2, 1, { builds: [{ ...buildOf('a', '3'), colors: ['emerald' as const] }], atlases: [{ key: key('light'), bitmap: light }, { key: key('dark'), bitmap: dark }] }));
    const build = h.renderers.at(-1)!.drawn[0]!.frames[0]!.build!;
    expect(build.atlasFor('d6', [{ text: '3', underline: false }], color, 'dark').image).toBe(dark);
    expect(build.atlasFor('d6', [{ text: '3', underline: false }], color, 'light').image).toBe(light);
  });

  it('Given draw / When 描く / Then 同じタスクで drawn（afterPresent の前）、afterPresent が済んだ後に presented（同じ gen・seq）', () => {
    const h = harness();
    h.send(init(1));
    h.send(draw(1, 7));
    expect(h.calls.slice(-3)).toEqual(['renderer.draw', 'post:drawn', 'afterPresent']);
    expect(h.posts.at(-1)).toEqual({ type: 'drawn', gen: 1, seq: 7 });
    expect(h.posts.some((p) => p.type === 'presented')).toBe(false);
    h.presentations[0]!();
    expect(h.posts.at(-1)).toEqual({ type: 'presented', gen: 1, seq: 7 });
  });

  it('Given 描いた後に世代が替わる / When afterPresent が済む / Then presented は返さない', () => {
    const h = harness();
    h.send(init(1));
    h.send(draw(1, 1));
    h.send(init(2));
    h.presentations[0]!();
    expect(h.posts.some((p) => p.type === 'presented')).toBe(false);
  });

  it('Given 組み立ては鍵ごとに覚える / When 組み立てを載せずに次の draw / Then 同じ鍵に前の組み立てが当たる。frames に無い鍵は解く', () => {
    const h = harness();
    h.send(init(1));
    h.send(draw(1, 1, { builds: [buildOf('a', '3')], atlases: [{ key: atlasKey('3'), bitmap: new FakeImageBitmap() as unknown as ImageBitmap }] }));
    h.send(draw(1, 2));
    expect(h.renderers[0]!.drawn[1]!.frames[0]!.build).not.toBeNull();
    h.send(draw(1, 3, { frames: [] }));
    h.send(draw(1, 4));
    expect(h.renderers[0]!.drawn[3]!.frames[0]!.build).toBeNull();
  });

  it('Given 組み立てが要る格子を受けていない / When 描く（描画器が引く） / Then failed を 1 度だけ。以後は描かない', () => {
    const h = harness();
    h.send(init(1));
    h.send(draw(1, 1, { builds: [buildOf('a', '3')], atlases: [] }));
    h.send(draw(1, 2));
    expect(h.posts.filter((p) => p.type === 'failed')).toEqual([{ type: 'failed', gen: 1 }]);
    expect(h.posts.some((p) => p.type === 'drawn')).toBe(false);
  });

  it('Given 描画で投げる / When 描く / Then failed を 1 度だけ（drawn は返さない）', () => {
    const h = harness();
    h.send(init(1));
    h.renderers[0]!.failDraw = true;
    h.send(draw(1, 1));
    h.send(draw(1, 2));
    expect(h.posts.filter((p) => p.type === 'failed')).toHaveLength(1);
    expect(h.posts.some((p) => p.type === 'drawn')).toBe(false);
  });

  it('Given 今の世代でない draw・resize / When 受ける / Then 描かず、返事もしない', () => {
    const h = harness();
    h.send(init(2));
    h.send(draw(1, 1));
    h.send({ type: 'resize', gen: 1, width: 10, height: 10, pixelRatio: 1 });
    expect(h.renderers[0]!.drawn).toHaveLength(0);
    expect(h.renderers[0]!.calls).toEqual(['resize:300x200@2']);
    expect(h.posts).toEqual([{ type: 'ready', gen: 2 }]);
  });

  it('Given resize / When 受ける / Then 描画器へ渡す', () => {
    const h = harness();
    h.send(init(1));
    h.send({ type: 'resize', gen: 1, width: 640, height: 480, pixelRatio: 1 });
    expect(h.renderers[0]!.calls).toContain('resize:640x480@1');
  });
});

describe('契約・文脈・後片付け', () => {
  it('Given 契約に合わない通信 / When 受ける / Then 描かず failed（今の gen）を 1 度だけ', () => {
    const h = harness();
    h.send(init(3));
    h.send({ type: 'draw', gen: 3, seq: 'x' });
    h.send({ type: 'nope' });
    // 形はほぼ正しいが、seq が文字・姿が配列の draw（検めずに描けば描けてしまう）
    h.send({ type: 'draw', gen: 3, seq: 'x', frames: [{ key: 'a', slot: 0, board, pose: [1, 2] }], rects: RECTS, builds: [], atlases: [] });
    expect(h.posts.filter((p) => p.type === 'failed')).toEqual([{ type: 'failed', gen: 3 }]);
    expect(h.renderers[0]!.drawn).toHaveLength(0);
  });

  it('Given 文脈の喪失 / When 描画器が知らせる / Then contextLost（今の gen）', () => {
    const h = harness();
    h.send(init(5));
    h.renderers[0]!.lostCallback();
    expect(h.posts.at(-1)).toEqual({ type: 'contextLost', gen: 5 });
  });

  it('Given dispose / When 受ける / Then 描画器を解き、受けたテクスチャを全部解く。以後の draw は描かない', () => {
    const h = harness();
    h.send(init(1));
    h.send(draw(1, 1, { builds: [buildOf('a', '3')], atlases: [{ key: atlasKey('3'), bitmap: new FakeImageBitmap() as unknown as ImageBitmap }] }));
    const texture = h.renderers[0]!.drawn[0]!.frames[0]!.build!.atlasFor('d6', [{ text: '3', underline: false }], color);
    const spy = vi.spyOn(texture, 'dispose');
    h.send({ type: 'dispose' });
    expect(h.renderers[0]!.calls).toContain('dispose');
    expect(spy).toHaveBeenCalledTimes(1);
    h.send(draw(1, 2));
    expect(h.renderers[0]!.drawn).toHaveLength(1);
  });
});

describe('環境の地図（Worker の道も同じ関数を通る）', () => {
  const real = (): ReturnType<typeof createWorkerRuntime> => createWorkerRuntime({ post: () => undefined, createRenderer: createDiceRenderer, afterPresent: () => undefined });

  it('Given クリスタルで init / When 描画器を作る / Then クリスタルの環境の場面を sigma 0 で 1 度だけ作る。ふつうは別の場面・sigma 0.04', () => {
    real().handle(init(1, settingsOf(LOOKS.crystal)));
    real().handle(init(1, settingsOf(LOOKS.standard)));
    expect(fake.environments).toHaveLength(2);
    expect(fake.environments[0]!.sigma).toBe(0);
    expect(fake.environments[1]!.sigma).toBe(0.04);
    expect(fake.environments[0]!.meshes).not.toBe(fake.environments[1]!.meshes);
  });
});
