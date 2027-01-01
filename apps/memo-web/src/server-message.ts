/**
 * メモの接続が受け取るフレームの境界検証（原則 IV・#956）。
 *
 * 届くのは一覧（`memo`）・編集中の印（`memo.editing`）・ほかの人の操作の知らせ（`memo.notice`）・話題が消えて移った件数（`memo.released`）・返事（`memo.ack`）・お題の `topic` フレーム（全道具の接続へ届く。区切りの名前と順と、場に出ている話題に使う）・
 * ハブと同じ形の応答（`room.joined`・`roster`・`error`）である。**見分ける順は `topic` → メモ → ハブ**
 * （`docs/adr/0021` 決定 2 の MUST）。
 */
import { parseBoundaryMessage } from '@tasuki/protocol';
import { HubServerMsgSchema, RoomCallFrameSchema, TakeawayReceiptFrameSchema, type HubServerMsg, type RoomCall } from '@tasuki/room-core';
import { isOnStage, TopicFrameSchema } from '@tasuki/topic-core';
import { MemoAckFrameSchema, MemoEditingFrameSchema, MemoFrameSchema, MemoNoticeFrameSchema, MemoReleasedFrameSchema, type MemoAckFrame, type MemoEditor, type MemoItem, type MemoNotice, type MemoReleased } from '@tasuki/memo-core';
import type { Topic } from './sections';

export type MemoWebMessage =
  /** `stage` は場に出ている話題の `id`（題の一致で決める。一覧に無い題・何も出ていない時は null） */
  | { type: 'topic'; topics: readonly Topic[]; stage: string | null }
  | { type: 'memo'; state: { items: readonly MemoItem[]; unsortable: readonly (string | null)[] } }
  | MemoNotice
  | MemoReleased
  | { type: 'memo.editing'; editors: readonly MemoEditor[] }
  | MemoAckFrame
  | HubServerMsg;

/** 契約に合うフレームだけを返す。合わなければ `null`（捨てる判断は同期フックが持つ）。 */
export function parseMemoWebMessage(raw: string): MemoWebMessage | null {
  const topic = parseBoundaryMessage(TopicFrameSchema, raw);
  if (topic.isOk()) {
    const { list, topic: staged } = topic.value.state;
    return {
      type: 'topic',
      topics: list.items.map(({ id, title }) => ({ id, title })),
      stage: list.items.find((item) => isOnStage(staged, item))?.id ?? null,
    };
  }
  const memo = parseBoundaryMessage(MemoFrameSchema, raw);
  if (memo.isOk()) return memo.value;
  const editing = parseBoundaryMessage(MemoEditingFrameSchema, raw);
  if (editing.isOk()) return editing.value;
  const notice = parseBoundaryMessage(MemoNoticeFrameSchema, raw);
  if (notice.isOk()) return notice.value;
  const released = parseBoundaryMessage(MemoReleasedFrameSchema, raw);
  if (released.isOk()) return released.value;
  const ack = parseBoundaryMessage(MemoAckFrameSchema, raw);
  if (ack.isOk()) return ack.value;
  const hub = parseBoundaryMessage(HubServerMsgSchema, raw);
  return hub.isOk() ? hub.value : null;
}

/** 持ち帰りの受け取り（`takeaway.receipt`・#741）なら中身を返す。そうでなければ `null`（同期フックが契約より先に呼ぶ）。 */
export function parseMemoTakeawayReceipt(raw: string): { slot?: string | undefined; result: string } | null {
  const parsed = parseBoundaryMessage(TakeawayReceiptFrameSchema, raw);
  return parsed.isOk() ? parsed.value : null;
}

/** 呼びかけの知らせ（`room.call`・#677）なら中身を返す。そうでなければ `null`（同期フックが契約より先に呼ぶ）。 */
export function parseMemoRoomCall(raw: string): RoomCall | null {
  const parsed = parseBoundaryMessage(RoomCallFrameSchema, raw);
  return parsed.isOk() ? parsed.value.call : null;
}
