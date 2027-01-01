/**
 * 主スレッド ⇄ 舞台の Worker の通信の契約（ADR 0044 決定 4・原則 IV・VIII）。**通信の型と検査の正本はここ 1 か所**。純粋判断。
 *
 * - 受ける側（主スレッドは返事を・Worker は送りを）が `v.safeParse` で検める。合わなければ呼ぶ側が `failed` と同じに扱う
 * - 姿（`pose`）は `Float32Array`。複製で送り、移さない（置いた状態の姿は覚えの配列を使い回しているため）
 * - 数字の格子は `ImageBitmap`（移す）。伏せた札の数字は、格子ごと送らない（組み立ての `labels` が `none`）
 * - `OffscreenCanvas`・`ImageBitmap` は、実行する場所に型があるかを見る（`v.custom`。jsdom には無いので、試験は偽の型を置く）
 * - 型は契約から導く（`v.InferOutput`）。既存の型（`RenderSettings`・`StageTokens`）と食い違わないことは試験で止める
 */
import { DICE_COLORS } from '@tasuki/dice-core';
import * as v from 'valibot';
import { DICE_MATERIALS } from './types';

const Count = v.pipe(v.number(), v.finite());
const Gen = Count;
const Seq = Count;

const TokenColorSchema = v.object({ css: v.string(), value: Count });

export const StageTokensSchema = v.object({
  floor: TokenColorSchema,
  wall: TokenColorSchema,
  ink: TokenColorSchema,
  outline: TokenColorSchema,
  dice: v.object({
    ruby: TokenColorSchema,
    sapphire: TokenColorSchema,
    emerald: TokenColorSchema,
    amethyst: TokenColorSchema,
    amber: TokenColorSchema,
    clear: TokenColorSchema,
  }),
  fontDisplay: v.string(),
  fontBody: v.string(),
});

export const RenderSettingsSchema = v.object({
  antialias: v.boolean(),
  maxPixelRatio: Count,
  shadows: v.boolean(),
  transmission: v.boolean(),
  material: v.picklist(DICE_MATERIALS),
  plate: v.boolean(),
  blobShadow: v.boolean(),
  labelPx: v.picklist([128, 256]),
});

const SlotSchema = v.picklist([0, 1, 2, 3]);
const ShapeKindSchema = v.picklist(['d4', 'd6', 'd8', 'd10', 'd12', 'd20']);

const FrameSchema = v.object({
  key: v.string(),
  slot: SlotSchema,
  board: v.object({ width: Count, depth: Count }),
  pose: v.nullable(v.custom<Float32Array>((value) => value instanceof Float32Array, 'Float32Array ではない')),
});

const RectSchema = v.object({ slot: SlotSchema, x: Count, y: Count, width: Count, height: Count });

const BuildSchema = v.object({
  key: v.string(),
  physical: v.array(v.object({ kind: ShapeKindSchema, source: Count, role: v.picklist(['single', 'tens', 'ones']) })),
  colors: v.array(v.picklist(DICE_COLORS)),
  // `failed`（割り付けに失敗）は送らない（その盤を作る前に、主スレッドが数字の盤へ退避する）
  labels: v.variant('kind', [
    v.object({ kind: v.literal('labels'), perDie: v.array(v.array(v.object({ text: v.string(), underline: v.boolean() }))) }),
    v.object({ kind: v.literal('none') }),
  ]),
});

const AtlasSchema = v.object({
  key: v.string(),
  bitmap: v.custom<ImageBitmap>((value) => typeof ImageBitmap !== 'undefined' && value instanceof ImageBitmap, 'ImageBitmap ではない'),
});

const SizeSchema = v.object({ width: Count, height: Count, pixelRatio: Count });

const InitSchema = v.object({
  type: v.literal('init'),
  gen: Gen,
  canvas: v.custom<OffscreenCanvas>((value) => typeof OffscreenCanvas !== 'undefined' && value instanceof OffscreenCanvas, 'OffscreenCanvas ではない'),
  settings: RenderSettingsSchema,
  tokens: StageTokensSchema,
  size: SizeSchema,
});

const ResizeSchema = v.object({ type: v.literal('resize'), gen: Gen, width: Count, height: Count, pixelRatio: Count });

const DrawSchema = v.object({
  type: v.literal('draw'),
  gen: Gen,
  seq: Seq,
  frames: v.array(FrameSchema),
  rects: v.array(RectSchema),
  builds: v.array(BuildSchema),
  atlases: v.array(AtlasSchema),
});

const DisposeSchema = v.object({ type: v.literal('dispose') });

/** 主スレッド → Worker */
export const HostToWorkerSchema = v.variant('type', [InitSchema, ResizeSchema, DrawSchema, DisposeSchema]);

/** Worker → 主スレッド。全部に `gen`（今の世代でない返事は捨てる） */
export const WorkerToHostSchema = v.variant('type', [
  v.object({ type: v.literal('ready'), gen: Gen }),
  v.object({ type: v.literal('unavailable'), gen: Gen }),
  v.object({ type: v.literal('drawn'), gen: Gen, seq: Seq }),
  v.object({ type: v.literal('presented'), gen: Gen, seq: Seq }),
  v.object({ type: v.literal('contextLost'), gen: Gen }),
  v.object({ type: v.literal('failed'), gen: Gen }),
]);

export type HostToWorker = v.InferOutput<typeof HostToWorkerSchema>;
export type WorkerToHost = v.InferOutput<typeof WorkerToHostSchema>;
export type InitMessage = v.InferOutput<typeof InitSchema>;
export type ResizeMessage = v.InferOutput<typeof ResizeSchema>;
export type DrawMessage = v.InferOutput<typeof DrawSchema>;
export type DrawBuild = v.InferOutput<typeof BuildSchema>;
export type DrawFrame = v.InferOutput<typeof FrameSchema>;
export type DrawAtlas = v.InferOutput<typeof AtlasSchema>;
