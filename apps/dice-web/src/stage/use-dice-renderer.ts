/**
 * 主スレッドで描くときの描画器の持ち主（#725 3D の Task 6。ADR 0044 で描画器そのものは `dice-renderer.ts` へ切り出した）。同期フックの層。
 *
 * - 描画器（three の `WebGLRenderer` を含む塊）は**動的 import** で読む。Worker で描ける端末に、three の描画器を 2 本届けないため（ADR 0044 決定 5）。
 *   読み込めなかったら `onImportFailed`（数字の盤へ。Worker を選ばない端末で、描画器の塊が配り直しで消えたとき）。
 *   1 度読めたら、以後の作り直しは同期で行う（品質を替えたときに、描画の無い間を作らない）
 * - 描画器を作れなかったら `onUnavailable`（`webgl2` の理由で数字の盤へ）。文脈を失ったら `onContextLost`
 * - アンチエイリアスは文脈を作るときの設定なので、品質が変わったら canvas ごと作り直す（`DiceStage3D` が鍵で替える）
 */
import { useEffect, useLayoutEffect, useRef, type MutableRefObject } from 'react';
import type { RenderSettings } from './quality-settings';
import type { StageTokens } from './stage-colors';
import type { RendererHandle } from './dice-renderer';

export type { RendererHandle };

type RendererModule = typeof import('./dice-renderer');

/** 1 度読めた描画器の塊（以後は同期で使う） */
let loaded: RendererModule | null = null;

/** 描画器の塊を読む（動的 import。ここが唯一の入口。読めたら覚えて、以後の作り直しは同期にする） */
export function preloadDiceRenderer(): Promise<RendererModule> {
  return import('./dice-renderer').then((module) => {
    loaded = module;
    return module;
  });
}

export interface UseDiceRendererOptions {
  /** 主スレッドで描くか。Worker で描くとき（と、描く先の canvas が無いとき）は偽で、何もしない */
  readonly enabled?: boolean;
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
  /** 描画器の塊を読めなかった */
  readonly onImportFailed: () => void;
  /** 描き直したい（作り直したとき・大きさが変わったとき） */
  readonly requestFrame: (resized?: boolean) => void;
}

/** 描画器を、canvas・品質・トークンが揃ったときに作り、変わる・外れるときに解く */
export function useDiceRenderer(options: UseDiceRendererOptions): void {
  const { enabled = true, surface, tokens, size, handleRef, requestFrame } = options;
  const latest = useRef(options);
  useLayoutEffect(() => {
    latest.current = options;
  });
  useEffect(() => {
    if (!enabled || surface === null || tokens === null) return;
    let cancelled = false;
    let handle: RendererHandle | null = null;
    const create = (module: RendererModule): void => {
      if (cancelled) return;
      handle = module.createDiceRenderer(surface.canvas, surface.settings, tokens, () => latest.current.onContextLost());
      if (handle === null) {
        latest.current.onUnavailable();
        return;
      }
      handleRef.current = handle;
      const { width, height } = latest.current.size;
      if (width > 0 && height > 0) handle.resize(width, height, window.devicePixelRatio);
      requestFrame(true);
    };
    if (loaded !== null) {
      create(loaded);
    } else {
      preloadDiceRenderer().then(create, () => {
        if (!cancelled) latest.current.onImportFailed();
      });
    }
    return () => {
      cancelled = true;
      if (handle === null) return;
      handleRef.current = null;
      try {
        handle.dispose();
      } catch {
        // 解く途中の失敗は、これ以上どうにもならない（文脈は手放す）
      }
    };
  }, [enabled, surface, tokens, handleRef, requestFrame]);
  useEffect(() => {
    if (!enabled || size.width <= 0 || size.height <= 0) return;
    handleRef.current?.resize(size.width, size.height, window.devicePixelRatio);
    requestFrame(true);
  }, [enabled, size.width, size.height, surface, tokens, handleRef, requestFrame]);
}
