/**
 * 面の数字のテクスチャ（#725 3D の Task 6）。同期フックの層（`document` の canvas・`document.fonts` に触れる）。
 *
 * 数字は canvas の 2D で描いて `CanvasTexture` にする（画像ファイルも取得もしない。CSP を変えない）。
 * - 書体: 表記が数字かローマ数字なら `--font-display`（Fraunces 600）、漢数字・大字なら `--font-body`（#914）を、`document.fonts.load` で **800 ms まで**待つ。
 *   失敗・時間切れなら、並びの次の書体（読み込み済みのもの）で描き、**後から書体が届いても描き直さない**（止まった後に見た目を変えない。U6）
 * - **表記と書体は組で替える**。持ち主は自分の表記を持ち、新しい表記の書体が決まるまで前の持ち主（前の表記）を使い続ける（#914）
 * - 形・字・色・字の濃淡ごとに 1 枚を使い回す（描くのは 1 度だけ）。解く（`dispose`）のは持ち主（`DiceStage3D`）
 */
import { useEffect, useState } from 'react';
import { CanvasTexture, SRGBColorSpace, type Texture } from 'three';
import { atlasKeyOf, atlasSize, drawAtlas, type AtlasContext, type PlateInk } from './face-atlas';
import type { FaceText } from './face-labels';
import { NUMERAL_STYLES } from './numerals';
import type { ShapeKind } from './shapes';
import { cssOfColor, facePaintFor, type StageTokens, type TokenColor } from './stage-colors';
import type { DiceNumerals } from './types';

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
 * 答えは「書体の並びと、読み込む字」の組ごとに持つ。別の組の答えは返さない（前の表記の書体で、新しい表記を描かない。#914）。
 * `text` は、読み込む面を選ぶための字（漢字の面を待つ）。省けば指定しない。
 */
export function useDisplayFont(fontList: string | null, waitMs: number = FONT_WAIT_MS, text?: string): string | null {
  const [answers, setAnswers] = useState<ReadonlyMap<string, string>>(() => new Map());
  const key = fontList === null ? null : JSON.stringify([fontList, text ?? null]);
  const answer = key === null ? undefined : answers.get(key);
  const answered = answer !== undefined;
  useEffect(() => {
    if (fontList === null || key === null || answered) return;
    let decided = false;
    const decide = (value: string): void => {
      if (decided) return;
      decided = true;
      window.clearTimeout(timer);
      setAnswers((previous) => new Map(previous).set(key, value));
    };
    const timer = window.setTimeout(() => decide(fontFallback(fontList)), waitMs);
    try {
      const fonts = document.fonts as FontFaceSet | undefined;
      if (fonts === undefined || typeof fonts.load !== 'function') decide(fontList);
      else {
        const font = `${FONT_WEIGHT} 64px ${fontList}`;
        (text === undefined ? fonts.load(font) : fonts.load(font, text)).then(
          () => decide(fontList),
          () => decide(fontFallback(fontList)),
        );
      }
    } catch {
      decide(fontFallback(fontList));
    }
    return () => {
      decided = true;
      window.clearTimeout(timer);
    };
  }, [fontList, key, text, answered, waitMs]);
  return answer ?? null;
}

/** 数字の格子のテクスチャの持ち主 */
export interface FaceTextureStore {
  /** この持ち主の書体で描く表記。エンジンはこの表記の字を作る（#914） */
  readonly numerals: DiceNumerals;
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
  /** `fontFamily` で描く表記 */
  readonly numerals: DiceNumerals;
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
    numerals: deps.numerals,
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
 * そのあいだ数字を貼る盤は描かない＝空の盤）。表記を替えた直後は、新しい書体が決まるまで前の持ち主を返し続ける（#914）。
 * 表記・マスの大きさが変わるとき（品質の切り替え）と、外れるときに解く。
 */
export function useFaceTextures(tokens: StageTokens | null, cellPx: number, plate: boolean = false, numerals: DiceNumerals = 'digits'): FaceTextureStore | null {
  const style = NUMERAL_STYLES[numerals];
  const family = useDisplayFont(tokens === null ? null : tokens[style.font], FONT_WAIT_MS, style.loadText);
  // 最後に書体が決まった（表記・書体）の組。次の表記の書体を待つ間は、前の組のまま
  const [face, setFace] = useState<{ readonly numerals: DiceNumerals; readonly family: string } | null>(null);
  if (family !== null && (face === null || face.family !== family || face.numerals !== numerals)) setFace({ numerals, family });
  const [store, setStore] = useState<FaceTextureStore | null>(null);
  useEffect(() => {
    if (tokens === null || face === null) return;
    const created = createFaceTextureStore({ createCanvas: createDocumentCanvas, tokens, fontFamily: face.family, numerals: face.numerals, cellPx, plate });
    setStore(created);
    return () => {
      created.dispose();
      setStore(null);
    };
  }, [tokens, face, cellPx, plate]);
  return store;
}
