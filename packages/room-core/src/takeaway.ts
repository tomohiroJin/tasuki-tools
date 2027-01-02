/**
 * 持ち帰り箱（#741・`docs/adr/0040`）。会で使った道具の結果（Markdown）を、ルームの揮発の箱へ入れて
 * 玄関で 1 本にまとめて持ち帰るための言葉と遷移。
 *
 * - 箱は**節の並び**。節は `{ tool, slot, markdown, putAt }` で、**入れた人は持たない**（`docs/adr/0038` 決定 2 と同じ。原則 XI）
 * - 同じ道具・同じ枠は上書き（位置を保つ）。違えば末尾に足す。並びは「最初に入れた順」
 * - ここは純粋な層で、時計は読まない（`putAt` は呼ぶ側が渡す）。ツールの語彙も持たない（`tool`・`slot` は不透明な文字列）
 * - 道具の綴りは**接続が決める**（コマンドに持たない）。別の道具の枠を書き換える経路を作らない
 *
 * ## 配る順
 *
 * 足した項目はすべて任意。**配る順は同期サーバーが先・画面が後**（`docs/guides/architecture.md`）。
 * サーバーから画面へ送るフレーム（`takeaway`・`takeaway.receipt`）は非 strict、画面からサーバーへ送るコマンドは strict。
 */

import { err, ok, type Result } from "neverthrow";
import * as v from "valibot";

/**
 * 1 節の上限（UTF-16 の単位）。全部が 3 バイトの字（日本語）なら 48,000 バイトで、1 通の上限 64KiB に収まる。
 * 制御文字は JSON で 6 バイトに逃がされ 96,000 バイトになりうるので、送る前のバイト数の上限（下の `TAKEAWAY_PUT_MAX_BYTES`）でも止める。
 */
export const MAX_TAKEAWAY_SECTION_LENGTH = 16_000;
/** ルーム全体の上限（全節の `markdown` の長さの合計）。箱をハブへ 1 通で配るので、1 通を抑える。 */
export const MAX_TAKEAWAY_TOTAL_LENGTH = 64_000;
/** 節の数の上限。道具 11 ＋ checkin の 2 枠目＝12 枠で、いまの全部の枠に 1 つ余る（#976 で枠が減ったあとも下げない。枠と比べる試験は `e2e/tests/takeaway-slots.test.ts`）。 */
export const MAX_TAKEAWAY_SECTIONS = 13;
/**
 * 送る前の、コマンドを JSON にしたバイト数の上限（61,440＝60KiB）。制御文字の逃がし（`\u0000` で 6 バイト）などで
 * 16,000 字でも 64KiB を超えうるので、サーバーが `MESSAGE_TOO_LARGE` で落とす前に画面が止める。
 */
export const TAKEAWAY_PUT_MAX_BYTES = 61_440;

/** 枠の綴り。道具の画面が選ぶ短い名前で、サーバーは意味を解釈しない。 */
export const TakeawaySlotSchema = v.pipe(v.string(), v.regex(/^[a-z][a-z0-9-]{0,23}$/));

/** 箱の 1 節。 */
export interface TakeawaySection {
  /** 道具の綴り（サーバーの在席から決まる。画面は送らない）。 */
  readonly tool: string;
  /** 道具の画面が選ぶ枠。同じ道具・同じ枠は上書き。 */
  readonly slot: string;
  readonly markdown: string;
  /** 入れた時刻（サーバーの壁時計の ms）。 */
  readonly putAt: number;
}

/** ルームの持ち帰り箱。節の並び（その枠を最初に入れた順）。 */
export type TakeawayBox = readonly TakeawaySection[];

/**
 * 道具の画面が送る、節を入れるコマンド（道具の接続）。strict。
 * `type` で書く（interface は索引シグネチャを持たず、web-kit の `encode`〔`Record<string, unknown>` を返す関数〕へそのまま渡せない）。
 */
export type TakeawayPutCommand = {
  command: "takeaway.put";
  slot: string;
  markdown: string;
};

export const TakeawayPutCommandSchema: v.GenericSchema<TakeawayPutCommand> = v.strictObject({
  command: v.literal("takeaway.put"),
  slot: TakeawaySlotSchema,
  markdown: v.pipe(v.string(), v.minLength(1), v.maxLength(MAX_TAKEAWAY_SECTION_LENGTH)),
});

/**
 * 箱の中身のフレーム（サーバー → ハブの接続）。非 strict（サーバーが項目を足しても古い画面が捨てない）。
 * 古い玄関は契約に合わないフレームを黙って捨てるので、区画が無いだけで害は無い。
 */
export interface TakeawayFrame {
  type: "takeaway";
  sections: { tool: string; slot: string; markdown: string; putAt: number }[];
}

export const TakeawayFrameSchema: v.GenericSchema<TakeawayFrame> = v.object({
  type: v.literal("takeaway"),
  sections: v.array(
    v.object({
      tool: v.string(),
      slot: v.string(),
      markdown: v.string(),
      putAt: v.number(),
    }),
  ),
});

/**
 * 入れた結果（サーバー → 送った道具の接続だけ）。
 *
 * `result` は `stored`・`too-large`・`full`・`too-soon`・`not-in-room`・`invalid` のいずれか。**画面は文字列として受け**、
 * 知らない値は「入れられませんでした」として扱う（後から値を足しても古い画面が捨てない）。
 * `slot` は形が壊れたコマンドへの返事では省く（壊れた綴りを返さない）。
 */
export interface TakeawayReceiptFrame {
  type: "takeaway.receipt";
  slot?: string | undefined;
  result: string;
}

export const TakeawayReceiptFrameSchema: v.GenericSchema<TakeawayReceiptFrame> = v.object({
  type: v.literal("takeaway.receipt"),
  slot: v.optional(v.string()),
  result: v.string(),
});

/** 箱の全節の `markdown` の長さの合計。 */
function totalLength(box: TakeawayBox): number {
  return box.reduce((sum, s) => sum + s.markdown.length, 0);
}

/**
 * 節を入れる。同じ道具・同じ枠があれば中身と時刻を替えて位置を保ち、無ければ末尾に足す。
 * 数の上限は新しい枠にだけ効く。合計の上限は、入れ直しなら古い分を除いて数える（以下なら受ける）。
 * 上限を超えるなら `full` で、箱は変えない。**箱を作り直して返す（破壊しない）。**
 */
export function putSection(box: TakeawayBox, section: TakeawaySection): Result<TakeawayBox, "full"> {
  const index = box.findIndex((s) => s.tool === section.tool && s.slot === section.slot);
  if (index === -1 && box.length >= MAX_TAKEAWAY_SECTIONS) return err("full");
  const others = index === -1 ? box : box.filter((_, i) => i !== index);
  if (totalLength(others) + section.markdown.length > MAX_TAKEAWAY_TOTAL_LENGTH) return err("full");
  if (index === -1) return ok([...box, section]);
  return ok(box.map((s, i) => (i === index ? section : s)));
}

/** 節を外す。無ければ**同じ箱**を返す（呼ぶ側が「変わったか」を参照で見分けられる）。 */
export function removeSection(box: TakeawayBox, tool: string, slot: string): TakeawayBox {
  if (!box.some((s) => s.tool === tool && s.slot === slot)) return box;
  return box.filter((s) => !(s.tool === tool && s.slot === slot));
}

/**
 * 送るコマンドを作る。契約（枠の綴り・空・1 節の上限）に合い、かつ JSON のバイト数が
 * {@link TAKEAWAY_PUT_MAX_BYTES} 以下のときだけ返し、外れるなら `null`（呼ぶ側は送らずに「大きすぎる」と知らせる）。
 * 道具の画面はこの関数を `encode` として渡す（web-kit は room-core を読めない）。
 */
export function takeawayPutCommand(slot: string, markdown: string): TakeawayPutCommand | null {
  const parsed = v.safeParse(TakeawayPutCommandSchema, { command: "takeaway.put", slot, markdown });
  if (!parsed.success) return null;
  const bytes = new TextEncoder().encode(JSON.stringify(parsed.output)).length;
  if (bytes > TAKEAWAY_PUT_MAX_BYTES) return null;
  return parsed.output;
}
