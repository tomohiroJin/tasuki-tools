/**
 * あみだくじの接続へ送るフレーム（#735）。
 *
 * `room.joined` はハブと同じ形を返すので `HubServerMsg` から取り込む（先例: `dice-server-msg.ts`）。
 * **`round` は受け手ごとに投影して送る**（伏せた行き先は、開く前は送らないことで守る。設計 §4.2・§6.2）。
 * いまの投影（`toView`）は受け手で変わらないが、後で受け手ごとの差が入っても壊れないよう、アダプタには
 * 1 本だけ送る口（`WsAdapter#to.amida.send`）しか作らず、全員へ同じものを送る口は作らない（dice と同じ）。
 *
 * アダプタ（`adapters/ws-adapter.ts`）とアプリ層の両方が使うので、どちらにも依存しないポートに置く。
 */
import type { HubServerMsg } from "@tasuki/room-core";
import type { AmidaAckFrame, AmidaErrorCode, DraftView, RoundView } from "@tasuki/amida-core";

/** 契約のコード（`AmidaErrorCode`）に絞ったエラー */
type AmidaErrorFrame = { type: "error"; code: AmidaErrorCode; message: string };

/** あみだを開いている参加者（名前は名簿の表示名） */
export interface AmidaPresentPerson {
  id: string;
  name: string;
}

/** その接続向けの全体のスナップショット（差分でなく毎回全体。`AmidaFrameSchema` の形） */
export interface AmidaStateFrame {
  type: "amida";
  round: RoundView | null;
  present: AmidaPresentPerson[];
  /** 共有の用意（#784）。**回が無いとき（用意の段）だけ載せる**。回があればキーごと無い */
  draft?: DraftView;
}

/** 用意の書き換え（`amida.draft`）への返事。送った人へだけ、どの書き換えにもちょうど 1 つ（`AmidaAckFrameSchema`） */
export type AmidaAckMsg = AmidaAckFrame;

export type AmidaServerMsg = AmidaStateFrame | AmidaAckMsg | AmidaErrorFrame | Extract<HubServerMsg, { type: "room.joined" | "error" }>;

/**
 * あみだの接続へ、アダプタ自身が組み立てて送るフレーム（サイズ超過・内部エラー）。
 * **`AmidaServerMsg` より狭い**: `HubServerMsg` の `error` は `code: string`（無制約）なので、
 * 契約のコードだけに絞る（`DiceOwnFrame` と同じ理由）。
 */
export type AmidaOwnFrame = AmidaErrorFrame;
