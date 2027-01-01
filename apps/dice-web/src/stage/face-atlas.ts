/**
 * 面の数字の格子（アトラス）の描き方（#725 3D の Task 6）。純粋判断（描く先の 2D コンテキストは引数。大域に触れない）。
 *
 * 数字は canvas の 2D で描く（画像ファイルも取得もしない。CSP を変えない）。
 * 地は**ダイスの色**（材質の色は白にして、この地が色を持つ）。字と縁は、象牙（`--ivory`）と暗い色（`--coal`）の組（どちらを字にするかは渡された様式に従う）。
 * - 字の大きさ: 面の内接円の 62%（縁の太さは字の大きさの 8%。札は 16%）。幅が足りなければ縮める。幅の上限は字の種類で決める（#914）:
 *   数字と漢字の 1 字は 62%、漢字の 2 文字（十八・拾八など）は 82%、ローマ数字は 80%
 * - 180 度回すと別の目に見える字には下線（上下を取り違えないため。どの字かは `numerals.ts` の表）
 * - D4: 面の 3 つの角に、その角の頂点の字を描く（角の外へ向けて字の上を向ける）。漢字は字の箱が大きく、ローマ数字は横に長いので、
 *   小さくして中心へ寄せ、丸めた稜を除いた平らな面に収める（大きさ・位置・幅の上限は字の種類ごと）
 */
import { atlasGrid, faceCells, type FaceCell } from './face-uv';
import type { FaceText } from './face-labels';
import type { ShapeKind } from './shapes';
import type { TokenColor } from './stage-colors';

/** 描く先の 2D コンテキストのうち、使うものだけ（`CanvasRenderingContext2D` が満たす。試験では記録する偽物を渡す） */
export interface AtlasContext {
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  lineJoin: CanvasLineJoin;
  lineCap: CanvasLineCap;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  fillRect(x: number, y: number, w: number, h: number): void;
  fillText(text: string, x: number, y: number): void;
  strokeText(text: string, x: number, y: number): void;
  measureText(text: string): { readonly width: number };
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  stroke(): void;
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  rotate(angle: number): void;
}

export interface AtlasStyle {
  /** ダイスの色（地。CSS の色の文字列） */
  readonly background: string;
  /** 字の色と縁の色（`--ivory` と `--coal` のどちらか）。縁の `null` は縁を描かない */
  readonly ink: string;
  readonly outline: string | null;
  /** `font` の書体の並び（`--font-display` を実行時に読んだもの、または読み込めなかったときの代わり） */
  readonly fontFamily: string;
  /**
   * 札（「ふつう」のほかの材質）。格子の地は塗らず（透明のまま。ダイスの地が見える）、下地の円も塗らない。
   * 字は `ink` で、周りに `outline`（字と反対の色）の濃い縁を付ける（字と縁のコントラストで読ませる）。`outline` が `null` なら縁は無い。`background` は使わない。
   */
  readonly plate?: boolean;
}

/** 字の太さ（Fraunces 600）。漢字の書体は 600 の面が無く、700 の面が当たる */
const FONT_WEIGHT = 600;
/** 字の大きさ: 面の内接円の直径に対する割合 */
const TEXT_RATIO = 0.62;
/** 漢字の 2 文字の幅の上限: 面の内接円の直径に対する割合（横に並べて大きく描く。1 字が直径の約 0.41 倍） */
const KANJI_PAIR_RATIO = 0.82;
/** ローマ数字の幅の上限: 面の内接円の直径に対する割合（XVIII のように横に長い字を収める） */
const ROMAN_RATIO = 0.8;

/** 字の種類。幅の上限と D4 の角の置き方を決める */
type Script = 'digits' | 'roman' | 'kanji';
const scriptOf = (text: string): Script => (/^[0-9]+$/.test(text) ? 'digits' : /^[IVXLC]+$/.test(text) ? 'roman' : 'kanji');

/** D4 の角の字の大きさと幅の上限（内接円の直径に対する割合）と、位置（中心から角への割合） */
const CORNERS: Readonly<Record<Script, { readonly size: number; readonly width: number; readonly offset: number }>> = {
  digits: { size: 0.5, width: 0.5, offset: 0.55 },
  roman: { size: 0.4, width: 0.34, offset: 0.3 },
  kanji: { size: 0.31, width: 0.31, offset: 0.3 },
};
/** 縁の太さ: 字の大きさに対する割合 */
const OUTLINE_RATIO = 0.08;
/** 札の濃い縁の太さ: 字の大きさに対する割合（試作の字 88px に縁 14px ≒ 16%） */
const PLATE_OUTLINE_RATIO = 0.16;

/** 札の字の濃淡。`light` は象牙の字に暗い縁、`dark` はその逆、`bare` は縁の無い暗い字 */
export type PlateInk = 'light' | 'dark' | 'bare';

/** 格子 1 枚を決める値（形・字・色・マスの大きさ・札かどうか・札の字の濃淡） */
export interface AtlasKeyInput {
  readonly kind: ShapeKind;
  readonly texts: readonly FaceText[];
  readonly color: TokenColor;
  readonly cellPx: number;
  readonly plate: boolean;
  /** 省けば象牙の字。面に貼る字（札でない）には効かない */
  readonly ink?: PlateInk | undefined;
}

/**
 * 格子の鍵。**主スレッドの 2D の覚えと、Worker のテクスチャの覚えが、同じこの関数で引く**（鍵の書き方を両側で持たない。ADR 0044 決定 4）。
 * マスの大きさと札かどうかも鍵に入れる（品質を替えても、古い大きさの格子を引かない）。
 */
export function atlasKeyOf(input: AtlasKeyInput): string {
  const texts = input.texts.map((t) => `${t.text}${t.underline ? '_' : ''}`).join(',');
  const ink = input.ink ?? 'light';
  return `${input.kind}|${input.color.css}|${texts}|${input.cellPx}|${input.plate ? (ink === 'light' ? 'plate' : `plate-${ink}`) : 'face'}`;
}

/** 格子の大きさ（px）。マス 1 つは `cellPx` 四方 */
export function atlasSize(kind: ShapeKind, cellPx: number): { readonly width: number; readonly height: number } {
  const { cols, rows } = atlasGrid(faceCells(kind).length);
  return { width: cols * cellPx, height: rows * cellPx };
}

function drawText(ctx: AtlasContext, text: string, underline: boolean, x: number, y: number, fontPx: number, maxWidth: number, style: AtlasStyle): void {
  let size = fontPx;
  ctx.font = `${FONT_WEIGHT} ${size}px ${style.fontFamily}`;
  const width = ctx.measureText(text).width;
  if (width > maxWidth && width > 0) {
    size = (size * maxWidth) / width;
    ctx.font = `${FONT_WEIGHT} ${size}px ${style.fontFamily}`;
  }
  const plate = style.plate === true;
  ctx.lineWidth = Math.max(1, size * (plate ? PLATE_OUTLINE_RATIO : OUTLINE_RATIO));
  ctx.fillStyle = style.ink;
  if (style.outline !== null) {
    ctx.strokeStyle = style.outline;
    ctx.strokeText(text, x, y);
  }
  ctx.fillText(text, x, y);
  if (underline) {
    const half = (ctx.measureText(text).width * 0.5) * 0.9;
    const lineY = y + size * 0.5;
    for (const [color, extra] of [
      [style.outline, ctx.lineWidth * 2],
      [style.ink, 0],
    ] as const) {
      if (color === null) continue;
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1, size * 0.06) + extra;
      ctx.beginPath();
      ctx.moveTo(x - half, lineY);
      ctx.lineTo(x + half, lineY);
      ctx.stroke();
    }
  }
}

function drawFace(ctx: AtlasContext, kind: ShapeKind, cell: FaceCell, texts: readonly FaceText[], faceIndex: number, originX: number, originY: number, cellPx: number, style: AtlasStyle): void {
  const diameter = 2 * cell.inradius * cellPx;
  if (kind === 'd4') {
    // 角の字: 中心から角へ向けた所に、字の上を角へ向けて描く
    cell.polygon.forEach((corner, k) => {
      const face = texts[cell.vertexIds[k] as number];
      if (face === undefined) return;
      const dx = corner[0] - cell.center[0];
      const dy = corner[1] - cell.center[1];
      const { size, width, offset } = CORNERS[scriptOf(face.text)];
      ctx.save();
      ctx.translate(originX + (cell.center[0] + dx * offset) * cellPx, originY + (cell.center[1] + dy * offset) * cellPx);
      ctx.rotate(Math.atan2(dy, dx) + Math.PI / 2);
      drawText(ctx, face.text, face.underline, 0, 0, diameter * size, diameter * width, style);
      ctx.restore();
    });
    return;
  }
  const face = texts[faceIndex];
  if (face === undefined) return;
  const box = diameter * TEXT_RATIO;
  const script = scriptOf(face.text);
  const maxWidth = script === 'roman' ? diameter * ROMAN_RATIO : script === 'kanji' && face.text.length > 1 ? diameter * KANJI_PAIR_RATIO : box;
  drawText(ctx, face.text, face.underline, originX + cell.center[0] * cellPx, originY + cell.center[1] * cellPx, box * (face.text.length > 1 ? 0.95 : 1.15), maxWidth, style);
}

/**
 * 格子の全部のマスを描く。`texts` は置き場ごと（面。D4 は頂点）の字。描くのは 1 度だけ（後から描き直さない）。
 */
export function drawAtlas(ctx: AtlasContext, kind: ShapeKind, texts: readonly FaceText[], cellPx: number, style: AtlasStyle): void {
  const cells = faceCells(kind);
  const { width, height } = atlasSize(kind, cellPx);
  const { cols } = atlasGrid(cells.length);
  // 札のときは地を塗らない（透明のまま）。それ以外は、格子ぜんぶをダイスの色で塗る
  if (style.plate !== true) {
    ctx.fillStyle = style.background;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  cells.forEach((cell, i) => {
    drawFace(ctx, kind, cell, texts, i, (i % cols) * cellPx, Math.floor(i / cols) * cellPx, cellPx, style);
  });
}
