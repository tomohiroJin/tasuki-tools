/**
 * 3D の舞台を Worker の OffscreenCanvas で描く（ADR 0044）。同期フックの層。**`new Worker` を書くのはこのファイルだけ**
 * （`new Worker(new URL('<相対の文字列>', import.meta.url), { type: 'module' })` の形だけ。`blob:`・`data:`・`importScripts`・`SharedWorker` は使わない。
 * `tests/stage-lazy-boundary.test.ts` が見る）。CSP は変えない（同じ配信元の束は `script-src 'self'` に倒れて通る）。
 *
 * - Worker を作ってから canvas を移す（`transferControlToOffscreen`）。`new Worker` が同期で投げたら、canvas は移さず主スレッドの描画へ倒す（作り直さない）
 * - 倒し方は `render-mode.ts` の表のとおり。**`ready` を待つ期限は置かない**（固まりは E2E の待ちで赤に見る）。一度倒したら、同じページでは Worker に戻さない
 * - 送り方（1 つまで・送る瞬間に姿を決める・格子の画像を待つ・`data-painted`）は `createSender`。ここは Worker・画像・時計の受け口をつなぐだけ
 * - 品質の替え（canvas が替わる）は、同じ Worker に新しい世代の `init` を送る。Worker は前の描画器を解いてから作る
 * - StrictMode: 同じ canvas の `transferControlToOffscreen` は 1 度しか呼べない。片付けを 1 マイクロタスク遅らせ、同じ canvas で effect が走り直したら取り消す
 *   （`queueMicrotask` は `page.clock` の偽物の外）。canvas が替わるとき（品質の替え）は Worker を残して `init` だけ送り直す
 */
import { useEffect, useLayoutEffect, useRef, type MutableRefObject } from 'react';
import * as v from 'valibot';
import type { SlotRect } from './camera-fit';
import type { RendererHandle } from './dice-renderer';
import { atlasBitmapOf, type FaceTextureStore } from './use-face-textures';
import type { RenderSettings } from './quality-settings';
import { atlasRequestsOf, createSender, fallbackFor, type FailureEvent, type Phase } from './render-mode';
import type { StageTokens } from './stage-colors';
import type { TrayDraw } from './stage-scene';
import { WorkerToHostSchema, type HostToWorker } from './worker-protocol';

/** 舞台の Worker を起こす関数（試験では偽物を渡す） */
export type StageWorkerFactory = () => Worker;

/** 既定の起こし方。**Vite が束にできる形はこれだけ**（`new Worker` の中に `new URL` を直に書き、先は文字列の定数） */
export const defaultCreateWorker: StageWorkerFactory = () => new Worker(new URL('./stage-worker.ts', import.meta.url), { type: 'module' });

/** この端末で Worker の OffscreenCanvas が使えそうか（型の有無だけを見る。文脈は作らない。`docs/adr/0039` の追記（#785）と同じ理由） */
export function workerSupport(): { readonly worker: boolean; readonly transferControl: boolean } {
  return {
    worker: typeof Worker === 'function',
    transferControl: typeof HTMLCanvasElement !== 'undefined' && typeof HTMLCanvasElement.prototype.transferControlToOffscreen === 'function',
  };
}

/** セッションが外の持ち物へ頼るもの（最新の値を、呼ぶたびに読む） */
interface SessionReads {
  readonly composeNow: () => readonly TrayDraw[];
  readonly faces: FaceTextureStore | null;
  readonly requestFrame: (resized?: boolean) => void;
  /** 主スレッドの描画へ倒す。`canvasMoved` なら、移した canvas は使えない（作り直す） */
  readonly onFallbackToMain: (canvasMoved: boolean) => void;
  readonly onContextLost: () => void;
  readonly onRenderFailed: () => void;
  readonly onPainted: (painted: boolean) => void;
  readonly size: { readonly width: number; readonly height: number };
}

interface Session {
  readonly handle: RendererHandle;
  attach(canvas: HTMLCanvasElement, settings: RenderSettings, tokens: StageTokens): void;
  detach(): void;
}

function createSession(createWorker: StageWorkerFactory, read: () => SessionReads): Session {
  let worker: Worker | null = null;
  let gen = 0;
  let phase: Phase = 'beforeReady';
  let current: { readonly canvas: HTMLCanvasElement; readonly settings: RenderSettings; readonly tokens: StageTokens } | null = null;
  /** 今の canvas を Worker へ移したか（倒すとき、作り直しが要るかを決める） */
  let moved = false;
  let pendingDetach = false;
  /** 倒した後（主スレッドの描画・数字の盤）。同じページの中では Worker に戻さない */
  let ended = false;
  let rects: readonly SlotRect[] = [];

  const send = (message: HostToWorker, transfer: readonly Transferable[] = []): void => {
    worker?.postMessage(message, [...transfer]);
  };

  const sender = createSender({
    compose: () => read().composeNow(),
    rects: () => rects,
    atlasRequestsOf: (build) => (current === null ? [] : atlasRequestsOf(build, current.settings, (color) => (current as { tokens: StageTokens }).tokens.dice[color])),
    // 格子の 2D の canvas は、鍵ごとに 1 枚を主スレッドで描いて覚える。画像は世代ごとに、送る前に作り直す（移すと消えるため）
    makeBitmap: async (request) => {
      const faces = read().faces;
      if (faces === null) throw new Error('数字の格子の持ち主が無い');
      return atlasBitmapOf(faces.canvasFor(request.kind, request.texts, request.color, request.ink).canvas);
    },
    post: (message, transfer) => send(message, transfer as readonly Transferable[]),
    onFailure: () => fall('failed'),
    onPainted: (painted) => read().onPainted(painted),
  });

  function stopWorker(): void {
    sender.stop();
    if (worker !== null) {
      worker.removeEventListener('message', onMessage as EventListener);
      worker.removeEventListener('error', onError);
      worker.removeEventListener('messageerror', onError);
      worker.terminate();
      worker = null;
    }
  }

  /** 起きたことを倒し方の表に当てて、倒す（1 度だけ。倒した後の事件は捨てる） */
  function fall(event: FailureEvent): void {
    if (ended) return;
    ended = true;
    const fallback = fallbackFor(event, phase);
    const canvasMoved = moved;
    stopWorker();
    current = null;
    if (fallback.to === 'main') read().onFallbackToMain(canvasMoved);
    else if (fallback.via === 'contextLost') read().onContextLost();
    else read().onRenderFailed();
  }

  function onMessage(event: MessageEvent<unknown>): void {
    if (ended) return;
    const parsed = v.safeParse(WorkerToHostSchema, event.data);
    if (!parsed.success) {
      fall('invalidReply');
      return;
    }
    const message = parsed.output;
    if (message.gen !== gen) return;
    switch (message.type) {
      case 'ready':
        phase = 'afterReady';
        sender.ready(gen);
        read().requestFrame(true);
        return;
      case 'drawn':
        sender.onDrawn(gen, message.seq);
        return;
      case 'presented':
        sender.onPresented(gen, message.seq);
        return;
      case 'unavailable':
        fall('unavailable');
        return;
      case 'failed':
        fall('failed');
        return;
      case 'contextLost':
        fall('contextLost');
        return;
    }
  }

  function onError(): void {
    fall('workerError');
  }

  function teardown(): void {
    if (worker !== null) {
      try {
        send({ type: 'dispose' });
      } catch {
        // 送れなければ、そのまま止める
      }
    }
    stopWorker();
    current = null;
  }

  const handle: RendererHandle = {
    resize(width, height, devicePixelRatio): void {
      if (ended || worker === null || current === null) return;
      send({ type: 'resize', gen, width, height, pixelRatio: devicePixelRatio });
    },
    draw(frames, nextRects): boolean {
      // 止めた Worker（倒れた後・外れた後）の取っ手が、片付けの前に呼ばれても、描けたと答えない
      if (ended || worker === null) return false;
      rects = nextRects;
      sender.draw(frames);
      return true;
    },
    dispose(): void {
      // 片付けは `detach`（1 マイクロタスク遅らせる）が受け持つ
    },
  };

  return {
    handle,
    attach(canvas, settings, tokens): void {
      if (ended) return;
      if (pendingDetach) {
        pendingDetach = false;
        // StrictMode の走り直し（同じ canvas）: 移した canvas を使い続ける
        if (current !== null && current.canvas === canvas) return;
      } else if (current !== null && current.canvas === canvas) {
        return;
      }
      moved = false;
      if (worker === null) {
        try {
          worker = createWorker();
        } catch {
          fall('constructorThrew');
          return;
        }
        worker.addEventListener('message', onMessage as EventListener);
        worker.addEventListener('error', onError);
        worker.addEventListener('messageerror', onError);
      }
      let offscreen: OffscreenCanvas;
      try {
        offscreen = canvas.transferControlToOffscreen();
      } catch {
        fall('constructorThrew');
        return;
      }
      moved = true;
      gen += 1;
      phase = 'beforeReady';
      current = { canvas, settings, tokens };
      sender.reset(gen);
      const { width, height } = read().size;
      send({ type: 'init', gen, canvas: offscreen, settings, tokens, size: { width, height, pixelRatio: window.devicePixelRatio } }, [offscreen]);
    },
    detach(): void {
      pendingDetach = true;
      queueMicrotask(() => {
        if (!pendingDetach) return;
        pendingDetach = false;
        teardown();
      });
    },
  };
}

export interface UseOffscreenStageOptions {
  /** Worker で描くか。主スレッドで描くとき（と、倒した後）は偽で、何もしない */
  readonly enabled: boolean;
  readonly createWorker: StageWorkerFactory;
  readonly surface: { readonly canvas: HTMLCanvasElement; readonly settings: RenderSettings } | null;
  readonly tokens: StageTokens | null;
  readonly size: { readonly width: number; readonly height: number };
  /** 描く側が読む置き場（`draw` と `resize` を持つ）。外れるときは null に戻る */
  readonly handleRef: MutableRefObject<RendererHandle | null>;
  readonly faces: FaceTextureStore | null;
  readonly composeNow: () => readonly TrayDraw[];
  readonly requestFrame: (resized?: boolean) => void;
  readonly onFallbackToMain: (canvasMoved: boolean) => void;
  readonly onContextLost: () => void;
  readonly onRenderFailed: () => void;
  readonly onPainted: (painted: boolean) => void;
}

/** Worker の描画を、canvas・品質・トークンが揃ったときに始め、外れるときに片付ける */
export function useOffscreenStage(options: UseOffscreenStageOptions): void {
  const { enabled, surface, tokens, size, handleRef, requestFrame } = options;
  const latest = useRef(options);
  useLayoutEffect(() => {
    latest.current = options;
  });
  const sessionRef = useRef<Session | null>(null);
  if (sessionRef.current === null) {
    sessionRef.current = createSession(
      () => latest.current.createWorker(),
      () => latest.current,
    );
  }
  const session = sessionRef.current;
  useEffect(() => {
    if (!enabled || surface === null || tokens === null) return;
    session.attach(surface.canvas, surface.settings, tokens);
    handleRef.current = session.handle;
    return () => {
      if (handleRef.current === session.handle) handleRef.current = null;
      session.detach();
    };
  }, [enabled, surface, tokens, session, handleRef]);
  useEffect(() => {
    if (!enabled || size.width <= 0 || size.height <= 0) return;
    session.handle.resize(size.width, size.height, window.devicePixelRatio);
    requestFrame(true);
  }, [enabled, size.width, size.height, surface, tokens, session, requestFrame]);
}
