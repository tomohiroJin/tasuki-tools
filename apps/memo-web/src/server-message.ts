/**
 * メモの接続が受け取るフレームの境界検証（原則 IV・#956）。
 *
 * 届くのは一覧（`memo`）・編集中の印（`memo.editing`）・ほかの人の操作の知らせ（`memo.notice`）・返事（`memo.ack`）・お題の `topic` フレーム（全道具の接続へ届く。メモは使わない）・
 * ハブと同じ形の応答（`room.joined`・`roster`・`error`）である。**見分ける順は `topic` → メモ → ハブ**
 * （`docs/adr/0021` 決定 2 の MUST）。
 */
import { parseBoundaryMessage } from '@tasuki/protocol';
import { HubServerMsgSchema, RoomCallFrameSchema, type HubServerMsg, type RoomCall } from '@tasuki/room-core';
import { TopicFrameSchema } from '@tasuki/topic-core';
import { MemoAckFrameSchema, MemoEditingFrameSchema, MemoFrameSchema, MemoNoticeFrameSchema, type MemoAckFrame, type MemoEditor, type MemoItem, type MemoNotice } from '@tasuki/memo-core';

export type MemoWebMessage =
  | { type: 'topic' }
  | { type: 'memo'; state: { items: readonly MemoItem[]; canUnsort: boolean } }
  | MemoNotice
  | { type: 'memo.editing'; editors: readonly MemoEditor[] }
  | MemoAckFrame
  | HubServerMsg;

/** 契約に合うフレームだけを返す。合わなければ `null`（捨てる判断は同期フックが持つ）。 */
export function parseMemoWebMessage(raw: string): MemoWebMessage | null {
  if (parseBoundaryMessage(TopicFrameSchema, raw).isOk()) return { type: 'topic' };
  const memo = parseBoundaryMessage(MemoFrameSchema, raw);
  if (memo.isOk()) return memo.value;
  const editing = parseBoundaryMessage(MemoEditingFrameSchema, raw);
  if (editing.isOk()) return editing.value;
  const notice = parseBoundaryMessage(MemoNoticeFrameSchema, raw);
  if (notice.isOk()) return notice.value;
  const ack = parseBoundaryMessage(MemoAckFrameSchema, raw);
  if (ack.isOk()) return ack.value;
  const hub = parseBoundaryMessage(HubServerMsgSchema, raw);
  return hub.isOk() ? hub.value : null;
}

/** 呼びかけの知らせ（`room.call`・#677）なら中身を返す。そうでなければ `null`（同期フックが契約より先に呼ぶ）。 */
export function parseMemoRoomCall(raw: string): RoomCall | null {
  const parsed = parseBoundaryMessage(RoomCallFrameSchema, raw);
  return parsed.isOk() ? parsed.value.call : null;
}
