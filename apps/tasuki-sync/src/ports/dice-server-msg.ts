/**
 * ダイスの接続へ送るフレーム（#725）。
 *
 * `room.joined` はハブと同じ形を返すので `HubServerMsg` から取り込む（先例: `checkin-server-msg.ts`）。
 * **`state` は受け手ごとに中身が違う**（伏せた出目は本人以外へ送らないことで守る。設計 §4.4）。そのためアダプタには
 * 1 本だけ送る口（`WsAdapter#to.dice.send`）しか作らず、全員へ同じものを送る口は作らない。
 *
 * アダプタ（`adapters/ws-adapter.ts`）とアプリ層の両方が使うので、どちらにも依存しないポートに置く。
 */
import type { HubServerMsg } from "@tasuki/room-core";
import type { DiceErrorCode, DiceView } from "@tasuki/dice-core";

/** 契約のコード（`DiceErrorCode`）に絞ったエラー */
type DiceErrorFrame = { type: "error"; code: DiceErrorCode; message: string };

export type DiceServerMsg =
  | { type: "dice"; state: DiceView }
  | DiceErrorFrame
  | Extract<HubServerMsg, { type: "room.joined" | "error" }>;

/**
 * ダイスの接続へ、アダプタ自身が組み立てて送るフレーム（サイズ超過・内部エラー）。
 * **`DiceServerMsg` より狭い**: `HubServerMsg` の `error` は `code: string`（無制約）なので、
 * 契約のコードだけに絞る（`CheckinOwnFrame` と同じ理由）。
 */
export type DiceOwnFrame = DiceErrorFrame;
