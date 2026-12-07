/**
 * 投票の接続へ送るフレーム（#573）。
 *
 * `room.joined` はハブと同じ形を返すので `HubServerMsg` から取り込む（先例: `dice-server-msg.ts`）。
 * **`state` は受け手ごとに中身が違う**（締め切る前の他人の票は本人以外へ送らないことで守る。設計 §4.3）。
 * そのためアダプタには 1 本だけ送る口（`WsAdapter#to.vote.send`）しか作らず、全員へ同じものを送る口は作らない。
 *
 * アダプタ（`adapters/ws-adapter.ts`）とアプリ層の両方が使うので、どちらにも依存しないポートに置く。
 */
import type { HubServerMsg } from "@tasuki/room-core";
import type { VoteErrorCode, VoteView } from "@tasuki/vote-core";

/** 契約のコード（`VoteErrorCode`）に絞ったエラー */
type VoteErrorFrame = { type: "error"; code: VoteErrorCode; message: string };

export type VoteServerMsg =
  | { type: "vote"; state: VoteView }
  | VoteErrorFrame
  | Extract<HubServerMsg, { type: "room.joined" | "error" }>;

/**
 * 投票の接続へ、アダプタ自身が組み立てて送るフレーム（サイズ超過・内部エラー）。
 * **`VoteServerMsg` より狭い**: `HubServerMsg` の `error` は `code: string`（無制約）なので、
 * 契約のコードだけに絞る（`DiceOwnFrame` と同じ理由）。
 */
export type VoteOwnFrame = VoteErrorFrame;
