/**
 * ルームの「いまどこ」の一行メモ（#941）の規則と wire。途中から入った人に、会がどこまで進んだかを 1 行で伝える。
 *
 * - **ルームの揮発の状態**で、ルームが消えれば一緒に消える。誰が書いたかは持たない（`docs/adr/0038` 決定 2 と同じ）
 * - 利用者が打つ自由な文なので、お題・話題と同じ「個人に紐づく」の段で扱う（ログへ出さない・`docs/adr/0011` の追記）
 * - 命令（`room.note.set`）は**ハブと timer の接続**だけが送り、配る先もこの 2 種類だけである。
 *   知らせを知らない道具の画面へは届かない
 *
 * ## 配る順
 *
 * **同期サーバーが先・画面が後**（`docs/guides/architecture.md`）。サーバーから画面へ送るフレーム
 * （`room.note`・`room.note.receipt`）は非 strict、画面からサーバーへ送る命令は strict。
 */
import { err, ok, type Result } from "neverthrow";
import * as v from "valibot";
import { rendersAsNothing } from "./display-name.js";

/** 1 行の上限（UTF-16 の単位。入力欄の `maxLength` と同じ数え方）。 */
export const MAX_ROOM_NOTE_LENGTH = 80;

/** 境界で受ける長さの上限。前後の空白を落とす前の字なので、{@link MAX_ROOM_NOTE_LENGTH} より余りを持つ。 */
const MAX_ROOM_NOTE_RAW_LENGTH = 200;

/** 改行と制御文字（C0・DEL・C1・行区切り・段落区切り）。 */
// eslint-disable-next-line no-control-regex -- 制御文字を拒むのが目的
const CONTROL_CHARS = /[\u0000-\u001F\u007F-\u009F\u2028\u2029]/;

/** 保存の番号の上限。番号は画面が 1 から数え、返事を取り違えないためだけに使う。 */
export const MAX_ROOM_NOTE_SAVE_ID = 1_000_000_000;

export const RoomNoteSaveIdSchema = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(MAX_ROOM_NOTE_SAVE_ID));

export type RoomNoteRejectReason = "control" | "too-long";

/**
 * 入力を置ける形にする。**空文字は「消す」を意味する**（空白だけ・描画しても何も残らない字だけも空にする）。
 */
export function checkRoomNote(raw: string): Result<string, RoomNoteRejectReason> {
  const note = raw.trim();
  if (CONTROL_CHARS.test(note)) return err("control");
  if (rendersAsNothing(note)) return ok("");
  if (note.length > MAX_ROOM_NOTE_LENGTH) return err("too-long");
  return ok(note);
}

/** ハブと timer の画面が送る命令。strict。`type` で書くのは `takeaway.put` と同じ理由（`encode` へそのまま渡す）。 */
export type RoomNoteSetCommand = {
  command: "room.note.set";
  note: string;
  /** 保存の番号。返事がそのまま返す。 */
  id: number;
};

export const RoomNoteSetCommandSchema: v.GenericSchema<RoomNoteSetCommand> = v.strictObject({
  command: v.literal("room.note.set"),
  note: v.pipe(v.string(), v.maxLength(MAX_ROOM_NOTE_RAW_LENGTH)),
  id: RoomNoteSaveIdSchema,
});

/** 命令を作る。画面の側で 1 か所に集めるための関数。 */
export function roomNoteSetCommand(note: string, id: number): RoomNoteSetCommand {
  return { command: "room.note.set", note, id };
}

/**
 * いまのメモ（サーバー → ハブと timer の接続）。参加の直後と、変わるたびに届く。空文字は「メモは無い」。
 * `mine` は、この接続の人が書き換えたという印（画面が自分の変更を読み上げないために使う）。
 */
export interface RoomNoteFrame {
  type: "room.note";
  note: string;
  mine?: boolean | undefined;
}

export const RoomNoteFrameSchema: v.GenericSchema<RoomNoteFrame> = v.object({
  type: v.literal("room.note"),
  note: v.string(),
  mine: v.optional(v.boolean()),
});

/**
 * 書き換えの結果（サーバー → 送った接続だけ）。`result` は `stored`・`control`・`too-long`・`too-soon`・`not-in-room`・`invalid`。
 * **画面は文字列として受け**、知らない値は「保存できませんでした」として扱う。
 */
export interface RoomNoteReceiptFrame {
  type: "room.note.receipt";
  result: string;
  /** 命令の番号。命令の番号が読めなかったときは無い。 */
  id?: number | undefined;
}

export const RoomNoteReceiptFrameSchema: v.GenericSchema<RoomNoteReceiptFrame> = v.object({
  type: v.literal("room.note.receipt"),
  result: v.string(),
  id: v.optional(v.number()),
});
