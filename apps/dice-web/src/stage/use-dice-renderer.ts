/**
 * WebGL の描画器（#725 3D の Task 6）。同期フックの層。**WebGL に触る薄い層で、判断を置かない**
 * （どの盤をどの区画へ・何を貼るか・いつ描くかは、純粋関数と `use-tray-rolls.ts` が決めて渡す）。
 *
 * - canvas は 1 枚（WebGL の文脈は端末ごとに数が限られる）。盤ごとの場面を、区画ごとのビューポートとシザーで描く
 * - 描画器を作れない（WebGL2 が取れない・投げる）ときは null を返す（呼ぶ側が数字の盤へ戻す）
 * - 文脈を失ったら `onContextLost`（その場で数字の盤へ戻る。同じページの中では 3D に戻さない）
 * - 外れるとき: 場面の資源・形・環境の地図・描画器を解き、`forceContextLoss` で文脈を手放す（文脈が溜まらない）。
 *   手放す前に受け手を外すので、自分の片付けを「文脈の喪失」と取り違えない
 * - 環境の映り込みは、箱と明るい面だけの場面を `PMREMGenerator` で変換して作る（外のファイル・`three/examples` を使わない）
 */
import { useEffect, useLayoutEffect, useRef, type MutableRefObject } from 'react';
import { PMREMGenerator, WebGLRenderer, type BufferGeometry, type WebGLCubeRenderTarget } from 'three';
import type { SlotRect } from './camera-fit';
import { pixelRatioFor, type RenderSettings } from './quality-settings';
import { createResourceBag } from './resource-bag';
import { addFaceUv } from './face-uv';
import { roundedGeometry, type ShapeKind } from './shapes';
import { DIE } from './stage-params';
import type { StageTokens } from './stage-colors';
import { applyLook, buildCrystalEnvironmentScene, buildEnvironmentScene, createBlobGeometry, createTrayScene, type TrayScene } from './stage-scene';
import type { TrayDraw } from './use-tray-rolls';

export interface RendererHandle {
  /** 描画の大きさ（CSS の px）と端末の画素比 */
  resize(width: number, height: number, devicePixelRatio: number): void;
  /** 全部の盤を、区画の矩形へ描く。区画の無い盤・外れた盤の場面は解く */
  draw(frames: readonly TrayDraw[], rects: readonly SlotRect[]): void;
  /** 資源を全部解き、文脈を手放す。2 度目は何もしない */
  dispose(): void;
}

/** 環境の映り込みの地図（箱と明るい面だけの場面を変換する。外のファイルを読まない） */
function createEnvironmentMap(renderer: WebGLRenderer, settings: RenderSettings): WebGLCubeRenderTarget {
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
  canvas: HTMLCanvasElement,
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
    draw(frames, rects): void {
      if (disposed) return;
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
        if (frame.build !== null && !tray.hasDice) tray.addDice(frame.build);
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

export interface UseDiceRendererOptions {
  /** 描く canvas と、それを作ったときの品質の設定の組（別々に変わると、外れかけの canvas に新しい設定で作ってしまう） */
  readonly surface: { readonly canvas: HTMLCanvasElement; readonly settings: RenderSettings } | null;
  readonly tokens: StageTokens | null;
  /** 描画の大きさ（CSS の px）。0 のあいだは描かない */
  readonly size: { readonly width: number; readonly height: number };
  /** 作った描画器の置き場（描く側が読む）。外れるときは null に戻る */
  readonly handleRef: MutableRefObject<RendererHandle | null>;
  readonly onContextLost: () => void;
  /** 描画器を作れなかった */
  readonly onUnavailable: () => void;
  /** 描き直したい（作り直したとき・大きさが変わったとき） */
  readonly requestFrame: (resized?: boolean) => void;
}

/**
 * 描画器を、canvas・品質・トークンが揃ったときに作り、変わる・外れるときに解く。
 * アンチエイリアスは文脈を作るときの設定なので、品質が変わったら canvas ごと作り直す（`DiceStage3D` が鍵で替える）。
 */
export function useDiceRenderer(options: UseDiceRendererOptions): void {
  const { surface, tokens, size, handleRef, requestFrame } = options;
  const latest = useRef(options);
  useLayoutEffect(() => {
    latest.current = options;
  });
  useEffect(() => {
    if (surface === null || tokens === null) return;
    const handle = createDiceRenderer(surface.canvas, surface.settings, tokens, () => latest.current.onContextLost());
    if (handle === null) {
      latest.current.onUnavailable();
      return;
    }
    handleRef.current = handle;
    const { width, height } = latest.current.size;
    if (width > 0 && height > 0) handle.resize(width, height, window.devicePixelRatio);
    requestFrame(true);
    return () => {
      handleRef.current = null;
      try {
        handle.dispose();
      } catch {
        // 解く途中の失敗は、これ以上どうにもならない（文脈は手放す）
      }
    };
  }, [surface, tokens, handleRef, requestFrame]);
  useEffect(() => {
    if (size.width <= 0 || size.height <= 0) return;
    handleRef.current?.resize(size.width, size.height, window.devicePixelRatio);
    requestFrame(true);
  }, [size.width, size.height, surface, tokens, handleRef, requestFrame]);
}
