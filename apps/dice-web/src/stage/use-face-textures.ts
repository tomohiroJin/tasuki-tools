/**
 * 面の数字のテクスチャ（#725 3D の Task 6）。同期フックの層（`document` の canvas・`document.fonts` に触れる）。
 *
 * 数字は canvas の 2D で描いて `CanvasTexture` にする（画像ファイルも取得もしない。CSP を変えない）。
 * - 書体: `document.fonts.load` で `--font-display`（Fraunces 600）を **800 ms まで**待つ。失敗・時間切れなら、並びの次の書体
 *   （読み込み済みのもの）で描き、**後から書体が届いても描き直さない**（止まった後に見た目を変えない。U6）
 * - 形・字・色・字の濃淡ごとに 1 枚を使い回す（描くのは 1 度だけ）。解く（`dispose`）のは持ち主（`DiceStage3D`）
 */
import { useEffect, useState } from 'react';
import { CanvasTexture, SRGBColorSpace, type Texture } from 'three';
import { atlasKeyOf, atlasSize, drawAtlas, type AtlasContext, type PlateInk } from './face-atlas';
import type { FaceText } from './face-labels';
import type { ShapeKind } from './shapes';
import { cssOfColor, facePaintFor, type StageTokens, type TokenColor } from './stage-colors';

/** 書体を待つ上限（ミリ秒） */
export const FONT_WAIT_MS = 800;
/** 字の太さ（Fraunces 600） */
const FONT_WEIGHT = 600;

/** `--font-display` の並びから、先頭を除いた「次の書体」の並び。残らなければ serif */
export function fontFallback(list: string): string {
  const rest = list
    .split(',')
    .map((name) => name.trim())
    .slice(1)
    .filter((name) => name !== '');
  return rest.length > 0 ? rest.join(', ') : 'serif';
}

/**
 * 数字を描く書体の並び。まだ決まらないあいだ（`document.fonts.load` の待ち・最長 `FONT_WAIT_MS`）は null。
 * 読み込めたらそのままの並び・失敗か時間切れなら `fontFallback`。**1 度決めたら変えない**。
 */
export function useDisplayFont(fontDisplay: string | null, waitMs: number = FONT_WAIT_MS): string | null {
  const [family, setFamily] = useState<string | null>(null);
  useEffect(() => {
    if (fontDisplay === null) return;
    let decided = false;
    const decide = (value: string): void => {
      if (decided) return;
      decided = true;
      window.clearTimeout(timer);
      setFamily(value);
    };
    const timer = window.setTimeout(() => decide(fontFallback(fontDisplay)), waitMs);
    try {
      const fonts = document.fonts as FontFaceSet | undefined;
      if (fonts === undefined || typeof fonts.load !== 'function') decide(fontDisplay);
      else fonts.load(`${FONT_WEIGHT} 64px ${fontDisplay}`).then(
        () => decide(fontDisplay),
        () => decide(fontFallback(fontDisplay)),
      );
    } catch {
      decide(fontFallback(fontDisplay));
    }
    return () => {
      decided = true;
      window.clearTimeout(timer);
    };
  }, [fontDisplay, waitMs]);
  return family;
}

/** 数字の格子のテクスチャの持ち主 */
export interface FaceTextureStore {
  /** 形・字・色・字の濃淡の格子のテクスチャ（同じものは同じ参照。描くのは最初の 1 度だけ） */
  atlasFor(kind: ShapeKind, texts: readonly FaceText[], color: TokenColor, ink?: PlateInk): Texture;
  /** 格子の 2D の canvas（鍵は `atlasKeyOf`。同じものは同じ canvas で、描くのは最初の 1 度だけ）。Worker へ送る画像の元（`createImageBitmap`） */
  canvasFor(kind: ShapeKind, texts: readonly FaceText[], color: TokenColor, ink?: PlateInk): { readonly key: string; readonly canvas: HTMLCanvasElement };
  /** 持っているテクスチャを全部解く。2 度目は何もしない */
  dispose(): void;
}

export interface FaceTextureDeps {
  /** canvas を作る（試験では偽物を渡す） */
  readonly createCanvas: (width: number, height: number) => HTMLCanvasElement;
  readonly tokens: Pick<StageTokens, 'ink' | 'outline'>;
  readonly fontFamily: string;
  /** マス 1 つの大きさ（px。ふだん 256・軽い表示 128） */
  readonly cellPx: number;
  /** 数字を札として描く（「ふつう」のほかの材質。地も下地も塗らず透明。字の濃淡と縁の有無は引くときに受ける）。省けば、地をダイスの色で塗る */
  readonly plate?: boolean;
}

export function createFaceTextureStore(deps: FaceTextureDeps): FaceTextureStore {
  const textures = new Map<string, Texture>();
  const canvases = new Map<string, HTMLCanvasElement>();
  let disposed = false;

  function canvasFor(kind: ShapeKind, texts: readonly FaceText[], color: TokenColor, ink: PlateInk = 'light'): { readonly key: string; readonly canvas: HTMLCanvasElement } {
    const key = atlasKeyOf({ kind, texts, color, cellPx: deps.cellPx, plate: deps.plate === true, ink });
    const found = canvases.get(key);
    if (found !== undefined) return { key, canvas: found };
    const { width, height } = atlasSize(kind, deps.cellPx);
      const canvas = deps.createCanvas(width, height);
      const ctx = canvas.getContext('2d');
      if (ctx === null) throw new Error('2D の描画面を作れない');
      // 地はダイスの色を、数字が読めるコントラストまで濃くする（または淡くする）。字・縁もそれに合わせて選ぶ
      // 札は地を持たない。字と縁は象牙と暗い色（`--coal`）の組で、どちらを字にするか・縁を付けるかは材質・色・形で決まる（`plateInkOf`）
      const plate = deps.plate === true;
      const { ink: ivory, outline: coal } = deps.tokens;
      const [letter, rim] = ink === 'light' ? [ivory, coal] : [coal, ivory];
      const paint = plate ? { face: color.value, ink: letter.value, outline: rim.value } : facePaintFor(color.value, deps.tokens.ink.value, deps.tokens.outline.value);
      drawAtlas(ctx as unknown as AtlasContext, kind, texts, deps.cellPx, {
        background: cssOfColor(paint.face),
        ink: cssOfColor(paint.ink),
        outline: plate && ink === 'bare' ? null : cssOfColor(paint.outline),
        fontFamily: deps.fontFamily,
        plate,
      });
    canvases.set(key, canvas);
    return { key, canvas };
  }

  return {
    canvasFor,
    atlasFor(kind, texts, color, ink): Texture {
      const { key, canvas } = canvasFor(kind, texts, color, ink);
      const found = textures.get(key);
      if (found !== undefined) return found;
      const texture = new CanvasTexture(canvas);
      texture.colorSpace = SRGBColorSpace;
      texture.anisotropy = 4;
      if (disposed) texture.dispose();
      else textures.set(key, texture);
      return texture;
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      for (const texture of textures.values()) texture.dispose();
      textures.clear();
      canvases.clear();
    },
  };
}

/**
 * 格子の 2D の canvas から、Worker へ送る画像（`ImageBitmap`）を作る（非同期。呼ぶたびに新しい画像で、送ると主スレッドからは消える）。
 * three は `ImageBitmap` の画像に `UNPACK_FLIP_Y`・`UNPACK_PREMULTIPLY_ALPHA` を当てない（`texture.flipY`・`premultiplyAlpha` が効かない）ので、
 * 今の `CanvasTexture`（`flipY` 真・`premultiplyAlpha` 偽）と同じ向きとアルファになるよう、作る側で上下を返し、アルファを掛け直さない選択にする。
 */
export function atlasBitmapOf(canvas: HTMLCanvasElement, create: (image: ImageBitmapSource, options?: ImageBitmapOptions) => Promise<ImageBitmap> = (image, options) => createImageBitmap(image, options)): Promise<ImageBitmap> {
  return create(canvas, { imageOrientation: 'flipY', premultiplyAlpha: 'none' });
}

/** 画面の canvas を作る（`document` に触れるので、フックの層に置く） */
function createDocumentCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/**
 * 数字のテクスチャの持ち主を、書体が決まってから作る（トークンが読めて書体が決まるまでは null。
 * そのあいだ数字を貼る盤は描かない＝空の盤）。マスの大きさが変わるとき（品質の切り替え）と、外れるときに解く。
 */
export function useFaceTextures(tokens: StageTokens | null, cellPx: number, plate: boolean = false): FaceTextureStore | null {
  const family = useDisplayFont(tokens === null ? null : tokens.fontDisplay);
  const [store, setStore] = useState<FaceTextureStore | null>(null);
  useEffect(() => {
    if (tokens === null || family === null) return;
    const created = createFaceTextureStore({ createCanvas: createDocumentCanvas, tokens, fontFamily: family, cellPx, plate });
    setStore(created);
    return () => {
      created.dispose();
      setStore(null);
    };
  }, [tokens, family, cellPx, plate]);
  return store;
}
