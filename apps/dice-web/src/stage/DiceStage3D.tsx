/**
 * 3D の舞台（#725 3D の Task 6）。**three・cannon-es を読むのはここから辿れるファイルだけ**で、`StageHost` が
 * `React.lazy` の先に置く（入口の束に three・cannon-es を入れない）。
 *
 * - canvas は 1 枚。盤ごとの転がりを、区画ごとのビューポートで描く。**区画の矩形は `slotRects` の 1 か所**で決め、
 *   盤の名前（DOM の字）もその矩形から位置を付ける（`stage.css` に区画の格子を書かない）
 * - **読み上げと代替の文は、同じ `StageProps` の `NumbersStage` を視覚的に隠して重ねて受け持たせる**
 *   （他人の伏せた札は「？」・数字・待ちの表示は `NumbersStage` の判定のまま）。canvas と区画の名前は `aria-hidden`。
 *   `display: none`・`hidden` 属性は使わない（読み上げから消える）。**3D の部品は値を DOM に出さない**
 * - canvas は操作もフォーカスも受けない（`pointer-events: none`）
 * - 失敗は親へ知らせる（`onContextLost`・`onLabelFailed`・`onRenderFailed`・`onRendererUnavailable`）。親が数字の盤へ戻す
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { STAGE_EMPTY } from '../copy-result';
import { NumbersStage } from './NumbersStage';
import { slotRects, type SlotRect } from './camera-fit';
import type { DieBuild } from './stage-scene';
import { settingsOf, type RenderSettings } from './quality-settings';
import { createMainPaint, initialRenderMode, type RenderMode } from './render-mode';
import type { StageProps } from './types';
import { useDiceRenderer, type RendererHandle } from './use-dice-renderer';
import { useFaceTextures } from './use-face-textures';
import { defaultCreateWorker, useOffscreenStage, workerSupport, type StageWorkerFactory } from './use-offscreen-stage';
import { useStageTokens } from './use-stage-tokens';
import { useTrayRolls, type TrayDraw } from './use-tray-rolls';

export interface DiceStage3DProps extends StageProps {
  /** 描いている途中で WebGL の文脈を失った */
  readonly onContextLost: () => void;
  /** 面への数字の割り付けに失敗した（数字の無いダイスで残さない） */
  readonly onLabelFailed: () => void;
  /** トークンが読めない・描画で例外が出た */
  readonly onRenderFailed: () => void;
  /** 描画器を作れない（WebGL2 の文脈を作れない・環境の地図が作れない）。親は `webgl2` の理由で数字の盤へ戻す */
  readonly onRendererUnavailable: () => void;
  /** Worker の起こし方（試験で偽物を渡す。既定は同じ配信元の束） */
  readonly createWorker?: StageWorkerFactory;
}

/** Worker で描くときの `atlasFor`（格子の持ち主が揃ったしるし）。貼り付けは Worker 側が作るので、呼ばれたら取り違え */
const workerAtlasMarker: DieBuild['atlasFor'] = () => {
  throw new Error('Worker で描くときは、主スレッドで格子の貼り付けを作らない');
};

export default function DiceStage3D({ trays, quality, numerals, layout, onContextLost, onLabelFailed, onRenderFailed, onRendererUnavailable, createWorker = defaultCreateWorker }: DiceStage3DProps) {
  const boardRef = useRef<HTMLDivElement>(null);
  const [rawSurface, setRawSurface] = useState<{ readonly canvas: HTMLCanvasElement; readonly settings: RenderSettings; readonly epoch: number } | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const handleRef = useRef<RendererHandle | null>(null);
  const settings = settingsOf(quality);
  // 描き方。Worker の型が無い端末は初めから主スレッド。倒したら、同じページの中では Worker に戻さない（canvas を移していれば作り直す）
  const [mode, setMode] = useState<RenderMode>(() => initialRenderMode(workerSupport()));
  const [canvasEpoch, setCanvasEpoch] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  // `data-painted` は React の状態にせず、根の属性へ直に書く。状態の更新は遅れて描かれるので、止めた時計の上で撮る側が古い true を読みうる
  // （偽にするのは、送った・描いた同じ呼び出しの中）。属性の初めの値は JSX の定数 "false"
  const writePainted = useCallback((painted: boolean): void => {
    rootRef.current?.setAttribute('data-painted', String(painted));
  }, []);
  const [mainPaint] = useState(() => createMainPaint(writePainted));
  const onFallbackToMain = useCallback((canvasMoved: boolean): void => {
    setMode('main');
    writePainted(false);
    if (canvasMoved) setCanvasEpoch((epoch) => epoch + 1);
  }, [writePainted]);
  // 描画の失敗は、描くループ・送る側・Worker のどこから来ても数字の盤への知らせを 1 度だけ
  const failedRef = useRef(false);
  const failOnce = useCallback((): void => {
    if (failedRef.current) return;
    failedRef.current = true;
    onRenderFailed();
  }, [onRenderFailed]);
  // canvas と、それを作ったときの設定を組で持つ。見た目が変わると canvas ごと替わる（この参照も品質が変わるときだけ変わる）
  const attachCanvas = useCallback(
    (element: HTMLCanvasElement | null): void => {
      setRawSurface(element === null ? null : { canvas: element, settings, epoch: canvasEpoch });
    },
    [settings, canvasEpoch],
  );
  // 倒して canvas を作り直す間（新しい canvas の ref が届くまで）、移した後の古い canvas を描画器へ渡さない
  const surface = rawSurface !== null && rawSurface.epoch === canvasEpoch ? rawSurface : null;

  const tokenSet = useStageTokens(boardRef, onRenderFailed);
  const tokens = tokenSet === null ? null : tokenSet.tokens;
  const gapPx = tokenSet === null ? 0 : tokenSet.gapPx;
  const faces = useFaceTextures(tokens, settings.labelPx, settings.plate, numerals);
  // 面に貼る字の表記は、選びでなく格子の持ち主のもの（書体と組で替わる。#914）
  const shownNumerals = faces?.numerals;

  const rects = useMemo<readonly SlotRect[]>(() => slotRects({ width: size.width, height: size.height, gap: gapPx, layout }), [size.width, size.height, gapPx, layout]);
  const rectsRef = useRef(rects);
  useLayoutEffect(() => {
    rectsRef.current = rects;
  }, [rects]);

  // 描けたか（描画器がまだ無ければ false。倒れた直後に残った止めた Worker の取っ手も false）を返す。主スレッドの道の `data-painted` はこれだけを頼りにする
  const draw = useCallback((frames: readonly TrayDraw[]): boolean => handleRef.current?.draw(frames, rectsRef.current) ?? false, []);
  // Worker で描くとき、格子の貼り付けは Worker 側で作る。主スレッドの組み立ては「格子の持ち主が揃った」ことだけを見る（呼ばれない）
  const atlasFor = faces === null ? null : mode === 'worker' ? workerAtlasMarker : faces.atlasFor;
  const { requestFrame, composeNow } = useTrayRolls({
    trays,
    material: quality.material,
    draw,
    atlasFor,
    numerals: shownNumerals ?? 'digits',
    onLabelFailed,
    onFailure: failOnce,
    onDrew: mode === 'main' ? mainPaint.drew : undefined,
    onRequested: mode === 'main' ? mainPaint.requested : undefined,
  });
  useDiceRenderer({ enabled: mode === 'main', surface, tokens, size, handleRef, onContextLost, onUnavailable: onRendererUnavailable, onImportFailed: failOnce, requestFrame });
  useOffscreenStage({
    enabled: mode === 'worker',
    createWorker,
    surface,
    tokens,
    size,
    handleRef,
    faces,
    composeNow,
    requestFrame,
    onFallbackToMain,
    onContextLost,
    onRenderFailed: failOnce,
    onPainted: writePainted,
  });

  // 区画の割り方・間が変わったら、転がりをやり直さずに描き直す
  useEffect(() => {
    requestFrame(true);
  }, [rects, requestFrame]);

  // 舞台の大きさを測る（区画の矩形・描画の大きさの元）
  useLayoutEffect(() => {
    const element = boardRef.current;
    if (element === null) return;
    const measure = (): void => {
      const box = element.getBoundingClientRect();
      setSize((previous) => (previous.width === box.width && previous.height === box.height ? previous : { width: box.width, height: box.height }));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="dice-stage3d" ref={rootRef} data-layout={layout} data-material={quality.material} data-lite={quality.lite} data-numerals={shownNumerals} data-renderer={mode} data-painted="false">
      {/* 盤が 1 つも無いあいだは、CSS が空の盤（床と縁）を描き、まだ振られていない旨を飾りの字で出す（読み上げは下の数字の盤が同じ文を持つので二重にしない） */}
      <div className={trays.length === 0 ? 'dice-stage3d-board dice-stage3d-board--empty' : 'dice-stage3d-board'} ref={boardRef}>
        {/* 品質が変わるとアンチエイリアスの設定が変わるので、canvas ごと作り直す（文脈の設定は作った後に変えられない） */}
        <canvas key={`${quality.material}-${quality.lite}-${canvasEpoch}`} ref={attachCanvas} className="dice-stage3d-canvas" aria-hidden="true" />
        {trays.length === 0 && (
          <p className="dice-stage3d-empty" aria-hidden="true">
            {STAGE_EMPTY}
          </p>
        )}
        {trays.map((tray) => {
          const rect = rects.find((r) => r.slot === tray.slot);
          return rect === undefined ? null : (
            <span key={tray.key} className="dice-stage3d-name" aria-hidden="true" style={{ left: rect.x, top: rect.y }}>
              {tray.owner}
            </span>
          );
        })}
      </div>
      {/* 読み上げと代替の文。数字・「？」・待ちの表示は NumbersStage の判定のまま（3D は別の文を作らない） */}
      <div className="ui-visually-hidden">
        <NumbersStage trays={trays} layout={layout} />
      </div>
    </div>
  );
}
