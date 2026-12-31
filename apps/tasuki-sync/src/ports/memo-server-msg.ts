/**
 * メモの接続へ送るフレーム（#956）。
 *
 * `room.joined` はハブと同じ形を返すので `HubServerMsg` から取り込む（先例: `vote-server-msg.ts`）。
 * `memo`（一覧）は全員に同じもの。`memo.ack` は**足したコマンドの送り主にだけ**返す。
 *
 * アダプタ（`adapters/ws-adapter.ts`）とアプリ層の両方が使うので、どちらにも依存しないポートに置く。
 */
import type { HubServerMsg } from "@tasuki/room-core";
import type { MemoAckOutcome, MemoErrorCode, MemoView } from "@tasuki/memo-core";

/** 契約のコード（`MemoErrorCode`）に絞ったエラー */
type MemoErrorFrame = { type: "error"; code: MemoErrorCode; message: string };

export type MemoServerMsg =
  | { type: "memo"; state: MemoView }
  | { type: "memo.ack"; seq: number; outcome: MemoAckOutcome }
  | MemoErrorFrame
  | Extract<HubServerMsg, { type: "room.joined" | "error" }>;

/**
 * メモの接続へ、アダプタ自身が組み立てて送るフレーム（サイズ超過・内部エラー）。
 * **`MemoServerMsg` より狭い**: `HubServerMsg` の `error` は `code: string`（無制約）なので、
 * 契約のコードだけに絞る（`DiceOwnFrame` と同じ理由）。
 */
export type MemoOwnFrame = MemoErrorFrame;
