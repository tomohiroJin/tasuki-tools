/**
 * 投票の接続が受け取るフレームの境界検証（原則 IV）。
 *
 * 届くのは `vote` フレーム・お題の `topic` フレーム・ハブと同じ形の応答（`room.joined`・`roster`・
 * 参加の失敗・コマンドの失敗の `error`）である。**見分ける順は `topic` → `vote` → ハブ**
 * （`docs/adr/0021` 決定 2 の MUST）。投票のコマンドの失敗も同じ `error` の形（コードは非空文字列）に
 * 収まるので、ハブの応答として受ける（dice-web と同じ形）。
 *
 * `vote` フレームの `state` は**受け手ごとに中身が違う**（開票前は他人の票の中身が無い・匿名は名前のキーが無い）。
 * ここは形を検めるだけで、見せる・隠す判断は持たない。
 */
import { parseBoundaryMessage } from '@tasuki/protocol';
import { HubServerMsgSchema, RoomCallFrameSchema, TakeawayReceiptFrameSchema, type HubServerMsg, type RoomCall } from '@tasuki/room-core';
import { TopicFrameSchema, type TopicState } from '@tasuki/topic-core';
import { VoteFrameSchema, type VoteView } from '@tasuki/vote-core';

export type VoteWebMessage = { type: 'topic'; state: TopicState } | { type: 'vote'; state: VoteView } | HubServerMsg;

/** 契約に合うフレームだけを返す。合わなければ `null`（捨てる判断は同期フックが持つ）。 */
export function parseVoteWebMessage(raw: string): VoteWebMessage | null {
  const topic = parseBoundaryMessage(TopicFrameSchema, raw);
  if (topic.isOk()) return topic.value;
  const vote = parseBoundaryMessage(VoteFrameSchema, raw);
  // 契約（valibot）の推論型は `names?: string[] | undefined`、`VoteView` は `exactOptionalPropertyTypes` で
  // `names?: readonly string[]`。値の形は同じなので、型だけ `VoteView` に合わせる（中核の型が正本）。
  if (vote.isOk()) return { type: 'vote', state: vote.value.state as VoteView };
  const hub = parseBoundaryMessage(HubServerMsgSchema, raw);
  return hub.isOk() ? hub.value : null;
}

/** 呼びかけの知らせ（`room.call`・#677）なら中身を返す。そうでなければ `null`（同期フックが契約より先に呼ぶ）。 */
export function parseVoteRoomCall(raw: string): RoomCall | null {
  const parsed = parseBoundaryMessage(RoomCallFrameSchema, raw);
  return parsed.isOk() ? parsed.value.call : null;
}

/** 持ち帰りの受け取り（`takeaway.receipt`・#741）なら中身を返す。そうでなければ `null`（同期フックが契約より先に呼ぶ）。 */
export function parseVoteTakeawayReceipt(raw: string): { slot?: string | undefined; result: string } | null {
  const parsed = parseBoundaryMessage(TakeawayReceiptFrameSchema, raw);
  return parsed.isOk() ? parsed.value : null;
}
