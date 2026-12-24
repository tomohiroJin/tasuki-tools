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
import { settingsOf, type RenderSettings } from './quality-settings';
import type { StageProps } from './types';
import { useDiceRenderer, type RendererHandle } from './use-dice-renderer';
import { useFaceTextures } from './use-face-textures';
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
}

export default function DiceStage3D({ trays, quality, layout, onContextLost, onLabelFailed, onRenderFailed, onRendererUnavailable }: DiceStage3DProps) {
  const boardRef = useRef<HTMLDivElement>(null);
  const [surface, setSurface] = useState<{ readonly canvas: HTMLCanvasElement; readonly settings: RenderSettings } | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const handleRef = useRef<RendererHandle | null>(null);
  const settings = settingsOf(quality);
  // canvas と、それを作ったときの設定を組で持つ。見た目が変わると canvas ごと替わる（この参照も品質が変わるときだけ変わる）
  const attachCanvas = useCallback(
    (element: HTMLCanvasElement | null): void => {
      setSurface(element === null ? null : { canvas: element, settings });
    },
    [settings],
  );

  const tokenSet = useStageTokens(boardRef, onRenderFailed);
  const tokens = tokenSet === null ? null : tokenSet.tokens;
  const gapPx = tokenSet === null ? 0 : tokenSet.gapPx;
  const faces = useFaceTextures(tokens, settings.labelPx, settings.crystal);

  const rects = useMemo<readonly SlotRect[]>(() => slotRects({ width: size.width, height: size.height, gap: gapPx, layout }), [size.width, size.height, gapPx, layout]);
  const rectsRef = useRef(rects);
  useLayoutEffect(() => {
    rectsRef.current = rects;
  }, [rects]);

  const draw = useCallback((frames: readonly TrayDraw[]): void => {
    handleRef.current?.draw(frames, rectsRef.current);
  }, []);
  const atlasFor = faces === null ? null : faces.atlasFor;
  const { requestFrame } = useTrayRolls({ trays, draw, atlasFor, onLabelFailed, onFailure: onRenderFailed });
  useDiceRenderer({ surface, tokens, size, handleRef, onContextLost, onUnavailable: onRendererUnavailable, onImportFailed: onRenderFailed, requestFrame });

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
    <div className="dice-stage3d" data-layout={layout} data-quality={quality}>
      {/* 盤が 1 つも無いあいだは、CSS が空の盤（床と縁）を描き、まだ振られていない旨を飾りの字で出す（読み上げは下の数字の盤が同じ文を持つので二重にしない） */}
      <div className={trays.length === 0 ? 'dice-stage3d-board dice-stage3d-board--empty' : 'dice-stage3d-board'} ref={boardRef}>
        {/* 品質が変わるとアンチエイリアスの設定が変わるので、canvas ごと作り直す（文脈の設定は作った後に変えられない） */}
        <canvas key={quality} ref={attachCanvas}className="dice-stage3d-canvas" aria-hidden="true" />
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
        <NumbersStage trays={trays} quality={quality} layout={layout} />
      </div>
    </div>
  );
}
