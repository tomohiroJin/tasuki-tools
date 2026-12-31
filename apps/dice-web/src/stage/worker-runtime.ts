/**
 * 舞台の Worker の処理（ADR 0044 決定 1・3・4）。端末 I/O の層（Worker の中で描画器を持つ）。
 * 入口（`stage-worker.ts`）は `self.onmessage` をここへつなぎ、「次の表示まで待つ」を `requestAnimationFrame` で渡すだけにして、
 * 処理は送り口・描画器の作り方・「次の表示まで待つ」関数を注入して試験で回す。
 *
 * - **時刻を読まない**（`performance`・`Date`・タイマー・`requestAnimationFrame` を書かない。待ち方は `afterPresent` で受ける）
 * - 受けた通信は契約（`worker-protocol.ts`）で検める。合わなければ `failed`
 * - `init` で描画器を作る（作れなければ `unavailable`）。2 度目の `init` は前の描画器・格子・組み立てを解いてから作る
 * - `draw` は描いたら**同じタスクで** `drawn` を返し（次を送ってよい合図）、`afterPresent` が済んでから `presented` を返す（描き終えの印）
 * - 組み立ては鍵ごとに覚え、`frames` に無い鍵は解く。数字の格子は、受けた画像からテクスチャを作って鍵で引く（`atlasKeyOf`。主スレッドと同じ関数）
 * - 描画で投げた・格子を引けなかったときは `failed` を 1 度だけ返し、以後は描かない
 */
import { SRGBColorSpace, Texture } from 'three';
import type { SlotRect } from './camera-fit';
import type { RendererHandle } from './dice-renderer';
import { atlasKeyOf } from './face-atlas';
import type { RenderSettings } from './quality-settings';
import type { StageTokens } from './stage-colors';
import type { DieBuild, TrayDraw } from './stage-scene';
import { HostToWorkerSchema, type DrawBuild, type WorkerToHost } from './worker-protocol';
import * as v from 'valibot';

export interface WorkerRuntimeDeps {
  readonly post: (message: WorkerToHost) => void;
  readonly createRenderer: (canvas: OffscreenCanvas, settings: RenderSettings, tokens: StageTokens, onContextLost: () => void) => RendererHandle | null;
  /** 次の表示まで待つ（入口は `requestAnimationFrame` を 2 回待つ。ADR 0044 の追記（2026-12-25））。済んだら `done` を呼ぶ */
  readonly afterPresent: (done: () => void) => void;
}

export interface WorkerRuntime {
  /** 受けた通信を処理する（契約に合わなければ `failed`） */
  handle(data: unknown): void;
}

export function createWorkerRuntime(deps: WorkerRuntimeDeps): WorkerRuntime {
  let gen = 0;
  let renderer: RendererHandle | null = null;
  let settings: RenderSettings | null = null;
  let tokens: StageTokens | null = null;
  let failed = false;
  let textures = new Map<string, Texture>();
  let builds = new Map<string, DieBuild>();

  function fail(): void {
    if (failed) return;
    failed = true;
    deps.post({ type: 'failed', gen });
  }

  function release(): void {
    try {
      renderer?.dispose();
    } catch {
      // 解く途中の失敗は、これ以上どうにもならない（文脈は手放す）
    }
    renderer = null;
    for (const texture of textures.values()) texture.dispose();
    textures = new Map();
    builds = new Map();
  }

  function dieBuildOf(build: DrawBuild): DieBuild {
    const current = settings as RenderSettings;
    return {
      physical: build.physical,
      colors: build.colors,
      labels: build.labels,
      atlasFor(kind, texts, color, ink): Texture {
        const key = atlasKeyOf({ kind, texts, color, cellPx: current.labelPx, plate: current.plate, ink });
        const texture = textures.get(key);
        // 主スレッドが載せる順（組み立てと格子は同じ送り）が破れたとき。描画で投げて `failed` になる
        if (texture === undefined) throw new Error(`格子を受けていない: ${key}`);
        return texture;
      },
    };
  }

  return {
    handle(data): void {
      const parsed = v.safeParse(HostToWorkerSchema, data);
      if (!parsed.success) {
        fail();
        return;
      }
      const message = parsed.output;
      switch (message.type) {
        case 'init': {
          release();
          failed = false;
          gen = message.gen;
          settings = message.settings;
          tokens = message.tokens;
          const mine = message.gen;
          let created: RendererHandle | null;
          try {
            created = deps.createRenderer(message.canvas, message.settings, message.tokens, () => {
              if (mine === gen) deps.post({ type: 'contextLost', gen: mine });
            });
          } catch {
            created = null;
          }
          if (created === null) {
            deps.post({ type: 'unavailable', gen: mine });
            return;
          }
          renderer = created;
          created.resize(message.size.width, message.size.height, message.size.pixelRatio);
          deps.post({ type: 'ready', gen: mine });
          return;
        }
        case 'resize':
          if (message.gen !== gen || renderer === null) return;
          renderer.resize(message.width, message.height, message.pixelRatio);
          return;
        case 'draw': {
          if (message.gen !== gen || renderer === null || failed || settings === null || tokens === null) return;
          for (const atlas of message.atlases) {
            if (textures.has(atlas.key)) continue;
            const texture = new Texture(atlas.bitmap);
            texture.colorSpace = SRGBColorSpace;
            texture.anisotropy = 4;
            texture.needsUpdate = true;
            textures.set(atlas.key, texture);
          }
          for (const build of message.builds) builds.set(build.key, dieBuildOf(build));
          const live = new Set(message.frames.map((frame) => frame.key));
          for (const key of [...builds.keys()]) if (!live.has(key)) builds.delete(key);
          const frames: TrayDraw[] = message.frames.map((frame) => ({ key: frame.key, slot: frame.slot, board: frame.board, build: builds.get(frame.key) ?? null, pose: frame.pose }));
          try {
            renderer.draw(frames, message.rects as readonly SlotRect[]);
          } catch {
            fail();
            return;
          }
          const { seq } = message;
          const mine = message.gen;
          deps.post({ type: 'drawn', gen: mine, seq });
          deps.afterPresent(() => {
            if (mine === gen && !failed) deps.post({ type: 'presented', gen: mine, seq });
          });
          return;
        }
        case 'dispose':
          release();
          return;
      }
    },
  };
}
