/**
 * あみだくじの接続が受け取るフレームの境界検証（原則 IV）。
 *
 * 届くのは `amida` フレーム・お題の `topic` フレーム・ハブと同じ形の応答（`room.joined`・`roster`・
 * 参加の失敗・コマンドの失敗の `error`）である。**見分ける順は `topic` → `amida` → ハブ**
 * （`docs/adr/0021` 決定 2 の MUST。dice-web と同じ）。
 *
 * `amida` フレームの `round` は、伏せる回の選ぶ段なら `slots`・`permutation`・`result` のキーが無い（サーバーが送らない。#784）。
 * ここは形を検めるだけで、見せる・隠す判断は持たない。
 */
import { parseBoundaryMessage } from '@tasuki/protocol';
import { AMIDA_ERROR_CODES, AmidaAckFrameSchema, AmidaFrameSchema, amidaErrorMessageFor, type AmidaErrorCode, type DraftView, type RoundView } from '@tasuki/amida-core';
import { HubServerMsgSchema, RoomCallFrameSchema, TakeawayReceiptFrameSchema, type HubServerMsg, type RoomCall } from '@tasuki/room-core';
import { TopicFrameSchema, type TopicState } from '@tasuki/topic-core';

export interface AmidaPerson {
  readonly id: string;
  readonly name: string;
}

/** 受け取ったあみだの様子（その接続向けの全体のスナップショット） */
export interface AmidaSnapshot {
  readonly round: RoundView | null;
  /** あみだを開いている参加者（始める画面で割り振る人を選ぶ） */
  readonly present: readonly AmidaPerson[];
  /** 共有の用意（回が無いときだけ来る。古いサーバーでは無い） */
  readonly draft?: DraftView | undefined;
}

/** 用意の書き換えへの返事（`amida.ack`。送った番号つき） */
export interface AmidaAck {
  readonly seq: number;
  readonly outcome: 'applied' | 'unchanged' | 'rejected';
}

export type AmidaWebMessage = { type: 'topic'; state: TopicState } | { type: 'amida'; state: AmidaSnapshot } | { type: 'amida.ack'; ack: AmidaAck } | HubServerMsg;

/** 契約に合うフレームだけを返す。合わなければ `null`（捨てる判断は同期フックが持つ）。 */
export function parseAmidaWebMessage(raw: string): AmidaWebMessage | null {
  const topic = parseBoundaryMessage(TopicFrameSchema, raw);
  if (topic.isOk()) return topic.value;
  const amida = parseBoundaryMessage(AmidaFrameSchema, raw);
  // 契約（valibot）の推論型は `destinations?: … | undefined`、`RoundView` は `exactOptionalPropertyTypes` で
  // `destinations?: …`。値の形は同じなので、型だけ `RoundView` に合わせる（中核の型が正本）。
  if (amida.isOk()) {
    const { round, present, draft } = amida.value;
    return { type: 'amida', state: { round: round as RoundView | null, present, ...(draft === undefined ? {} : { draft }) } };
  }
  const ack = parseBoundaryMessage(AmidaAckFrameSchema, raw);
  if (ack.isOk()) return { type: 'amida.ack', ack: { seq: ack.value.seq, outcome: ack.value.outcome } };
  const hub = parseBoundaryMessage(HubServerMsgSchema, raw);
  return hub.isOk() ? hub.value : null;
}

/** 呼びかけの知らせ（`room.call`・#677）なら中身を返す。そうでなければ `null`（同期フックが契約より先に呼ぶ）。 */
export function parseAmidaRoomCall(raw: string): RoomCall | null {
  const parsed = parseBoundaryMessage(RoomCallFrameSchema, raw);
  return parsed.isOk() ? parsed.value.call : null;
}

/** 持ち帰りの受け取り（`takeaway.receipt`・#741）なら中身を返す。そうでなければ `null`（同期フックが契約より先に呼ぶ）。 */
export function parseAmidaTakeawayReceipt(raw: string): { slot?: string | undefined; result: string } | null {
  const parsed = parseBoundaryMessage(TakeawayReceiptFrameSchema, raw);
  return parsed.isOk() ? parsed.value : null;
}

const isAmidaErrorCode = (code: string): code is AmidaErrorCode => (AMIDA_ERROR_CODES as readonly string[]).includes(code);

/**
 * エラーフレームの文言。あみだのコードなら amida-core の文言（`amidaErrorMessageFor`）、知らないコードはサーバーの文をそのまま出す。
 * 文言の正本は amida-core で、サーバーも同じ表から送る。画面は版のずれ（古いサーバーの文）でも、いまの文言で見せる。
 */
export function amidaErrorText(code: string, serverMessage: string): string {
  return isAmidaErrorCode(code) ? amidaErrorMessageFor(code) : serverMessage;
}
