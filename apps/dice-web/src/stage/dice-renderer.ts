/**
 * WebGL の描画器（#725 3D の Task 6。ADR 0044 で `use-dice-renderer.ts` から切り出した）。端末 I/O の層（`webglcontextlost` の受け取り・WebGL）。
 * **WebGL に触る薄い層で、判断を置かない**（どの盤をどの区画へ・何を貼るか・いつ描くかは、純粋関数と `use-tray-rolls.ts` が決めて渡す）。
 * 主スレッドの canvas（`HTMLCanvasElement`）でも、Worker の `OffscreenCanvas` でも同じものを使う（`worker-runtime.ts` と `use-dice-renderer.ts` が読む）。
 *
 * - canvas は 1 枚（WebGL の文脈は端末ごとに数が限られる）。盤ごとの場面を、区画ごとのビューポートとシザーで描く
 * - 描画器を作れない（WebGL2 が取れない・投げる）ときは null を返す（呼ぶ側が主スレッドの描画・数字の盤へ戻す）
 * - 文脈を失ったら `onContextLost`（同じページの中では 3D に戻さない）
 * - 外れるとき: 場面の資源・形・環境の地図・描画器を解き、`forceContextLoss` で文脈を手放す（文脈が溜まらない）。
 *   手放す前に受け手を外すので、自分の片付けを「文脈の喪失」と取り違えない
 * - 環境の映り込みは、箱と明るい面だけの場面を `PMREMGenerator` で変換して作る（外のファイル・`three/examples` を使わない）
 * - **時刻を読まない**（Worker の束に入るため。`Date`・`performance`・タイマーを使わない）
 */
import { PMREMGenerator, WebGLRenderer, type BufferGeometry, type WebGLCubeRenderTarget } from 'three';
import type { SlotRect } from './camera-fit';
import { pixelRatioFor, type RenderSettings } from './quality-settings';
import { createResourceBag } from './resource-bag';
import { addFaceUv } from './face-uv';
import { roundedGeometry, type ShapeKind } from './shapes';
import { DIE } from './stage-params';
import type { StageTokens } from './stage-colors';
import { applyLook, buildCrystalEnvironmentScene, buildEnvironmentScene, createBlobGeometry, createTrayScene, type TrayDraw, type TrayScene } from './stage-scene';

export interface RendererHandle {
  /** 描画の大きさ（CSS の px）と端末の画素比 */
  resize(width: number, height: number, devicePixelRatio: number): void;
  /** 全部の盤を、区画の矩形へ描く。区画の無い盤・外れた盤の場面は解く。**描けたか**を返す（解いた後・止めた Worker・まだ描けない取っ手は false） */
  draw(frames: readonly TrayDraw[], rects: readonly SlotRect[]): boolean;
  /** 資源を全部解き、文脈を手放す。2 度目は何もしない */
  dispose(): void;
}

/** 環境の映り込みの地図（箱と明るい面だけの場面を変換する。外のファイルを読まない） */
export function createEnvironmentMap(renderer: WebGLRenderer, settings: RenderSettings): WebGLCubeRenderTarget {
  // クリスタルは試作の「映り込みの素」（ぼかさず、鋭い光の板をそのまま映す）。ふつう・軽いは前のまま
  const environment = settings.crystal ? buildCrystalEnvironmentScene() : buildEnvironmentScene();
  const pmrem = new PMREMGenerator(renderer);
  try {
    return pmrem.fromScene(environment.scene, settings.crystal ? 0 : 0.04);
  } finally {
    pmrem.dispose();
    environment.dispose();
  }
}

/** 描画器を作る。作れなければ null（WebGL2 が取れない・環境の地図が作れない） */
export function createDiceRenderer(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  settings: RenderSettings,
  tokens: StageTokens,
  onContextLost: () => void,
): RendererHandle | null {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: settings.antialias, alpha: true, powerPreference: 'high-performance' });
  } catch {
    return null;
  }
  const bag = createResourceBag();
  let env: WebGLCubeRenderTarget;
  try {
    renderer.autoClear = false;
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = settings.shadows;
    applyLook(renderer, settings);
    env = bag.add(createEnvironmentMap(renderer, settings));
  } catch {
    renderer.dispose();
    renderer.forceContextLoss();
    return null;
  }
  const geometries = new Map<ShapeKind, BufferGeometry>();
  const blob = bag.add(createBlobGeometry());
  const assets = {
    geometryFor(kind: ShapeKind): BufferGeometry {
      let geometry = geometries.get(kind);
      if (geometry === undefined) {
        geometry = bag.add(roundedGeometry(kind, DIE.roundRadiusRatio));
        addFaceUv(geometry, kind);
        geometries.set(kind, geometry);
      }
      return geometry;
    },
    blobGeometry: blob,
    envMap: env.texture,
  };

  const scenes = new Map<string, TrayScene>();
  let height = 0;
  let disposed = false;
  const lost = (): void => {
    if (!disposed) onContextLost();
  };
  canvas.addEventListener('webglcontextlost', lost);

  return {
    resize(nextWidth, nextHeight, devicePixelRatio): void {
      if (disposed) return;
      height = nextHeight;
      renderer.setPixelRatio(pixelRatioFor(devicePixelRatio, settings));
      renderer.setSize(nextWidth, nextHeight, false);
    },
    draw(frames, rects): boolean {
      if (disposed) return false;
      renderer.setScissorTest(false);
      renderer.clear();
      renderer.setScissorTest(true);
      const live = new Set<string>();
      for (const frame of frames) {
        const rect = rects.find((r) => r.slot === frame.slot);
        if (rect === undefined) continue;
        live.add(frame.key);
        let tray = scenes.get(frame.key);
        if (tray === undefined) {
          tray = createTrayScene(assets, settings, tokens, frame.board);
          scenes.set(frame.key, tray);
        }
        // 2 度目以降は場面が無視する（数字なし → 数字つきの組み直しだけは受ける）
        if (frame.build !== null) tray.addDice(frame.build);
        if (frame.pose !== null && tray.hasDice) tray.applyPose(frame.pose);
        tray.fit(rect);
        const y = height - rect.y - rect.height;
        renderer.setViewport(rect.x, y, rect.width, rect.height);
        renderer.setScissor(rect.x, y, rect.width, rect.height);
        renderer.render(tray.scene, tray.camera);
      }
      for (const [key, tray] of scenes) {
        if (live.has(key)) continue;
        tray.dispose();
        scenes.delete(key);
      }
      return true;
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      canvas.removeEventListener('webglcontextlost', lost);
      for (const tray of scenes.values()) tray.dispose();
      scenes.clear();
      geometries.clear();
      try {
        bag.disposeAll();
      } finally {
        renderer.dispose();
        renderer.forceContextLoss();
      }
    },
  };
}
