/**
 * ダイスの接続が受け取るフレームの境界検証（原則 IV）。
 *
 * 届くのは `dice` フレーム・お題の `topic` フレーム・ハブと同じ形の応答（`room.joined`・`roster`・
 * 参加の失敗・コマンドの失敗の `error`）である。**見分ける順は `topic` → `dice` → ハブ**
 * （`docs/adr/0021` 決定 2 の MUST）。ダイスのコマンドの失敗も同じ `error` の形（コードは非空文字列）に
 * 収まるので、ハブの応答として受ける（track-web と同じ形）。
 *
 * `dice` フレームの `state` は**受け手ごとに中身が違う**（他人の伏せた振りは出目と合計が無い）。
 * ここは形を検めるだけで、見せる・隠す判断は持たない。
 */
import { parseBoundaryMessage } from '@tasuki/protocol';
import { DiceFrameSchema, type DiceView } from '@tasuki/dice-core';
import { HubServerMsgSchema, RoomCallFrameSchema, TakeawayReceiptFrameSchema, type HubServerMsg, type RoomCall } from '@tasuki/room-core';
import { TopicFrameSchema, type TopicState } from '@tasuki/topic-core';

export type DiceWebMessage = { type: 'topic'; state: TopicState } | { type: 'dice'; state: DiceView } | HubServerMsg;

/** 契約に合うフレームだけを返す。合わなければ `null`（捨てる判断は同期フックが持つ）。 */
export function parseDiceWebMessage(raw: string): DiceWebMessage | null {
  const topic = parseBoundaryMessage(TopicFrameSchema, raw);
  if (topic.isOk()) return topic.value;
  const dice = parseBoundaryMessage(DiceFrameSchema, raw);
  // 契約（valibot）の推論型は `value?: number | undefined`、`DieView` は `exactOptionalPropertyTypes` で
  // `value?: number`。値の形は同じなので、型だけ `DiceView` に合わせる（中核の型が正本）。
  if (dice.isOk()) return { type: 'dice', state: dice.value.state as DiceView };
  const hub = parseBoundaryMessage(HubServerMsgSchema, raw);
  return hub.isOk() ? hub.value : null;
}

/** 呼びかけの知らせ（`room.call`・#677）なら中身を返す。そうでなければ `null`（同期フックが契約より先に呼ぶ）。 */
export function parseDiceRoomCall(raw: string): RoomCall | null {
  const parsed = parseBoundaryMessage(RoomCallFrameSchema, raw);
  return parsed.isOk() ? parsed.value.call : null;
}

/** 持ち帰りの受け取り（`takeaway.receipt`・#741）なら中身を返す。そうでなければ `null`（同期フックが契約より先に呼ぶ）。 */
export function parseDiceTakeawayReceipt(raw: string): { slot?: string | undefined; result: string } | null {
  const parsed = parseBoundaryMessage(TakeawayReceiptFrameSchema, raw);
  return parsed.isOk() ? parsed.value : null;
}
