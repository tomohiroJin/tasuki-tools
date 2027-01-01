/**
 * メモの接続へ送るフレーム（#956）。
 *
 * `room.joined` はハブと同じ形を返すので `HubServerMsg` から取り込む（先例: `vote-server-msg.ts`）。
 * `memo`（一覧）は全員に同じもの。`memo.editing`（編集中の印）は受け手ごとに、自分の分を除いて送る。
 * `memo.notice`（動かした・並べ直した）は、送り主でない接続へ送る。`memo.released`（話題が消えて移った件数）は全員へ。
 * `memo.ack` は**コマンドの送り主にだけ**返す（足せた時は、足した 1 件の `id` を持つ）。
 *
 * アダプタ（`adapters/ws-adapter.ts`）とアプリ層の両方が使うので、どちらにも依存しないポートに置く。
 */
import type { HubServerMsg } from "@tasuki/room-core";
import type { MemoAckFrame, MemoEditor, MemoErrorCode, MemoNotice, MemoReleased, MemoView } from "@tasuki/memo-core";

/** 契約のコード（`MemoErrorCode`）に絞ったエラー */
type MemoErrorFrame = { type: "error"; code: MemoErrorCode; message: string };

export type MemoServerMsg =
  | { type: "memo"; state: MemoView }
  | { type: "memo.editing"; editors: MemoEditor[] }
  | MemoNotice
  | MemoReleased
  | MemoAckFrame
  | MemoErrorFrame
  | Extract<HubServerMsg, { type: "room.joined" | "error" }>;

/**
 * メモの接続へ、アダプタ自身が組み立てて送るフレーム（サイズ超過・内部エラー）。
 * **`MemoServerMsg` より狭い**: `HubServerMsg` の `error` は `code: string`（無制約）なので、
 * 契約のコードだけに絞る（`DiceOwnFrame` と同じ理由）。
 */
export type MemoOwnFrame = MemoErrorFrame;
