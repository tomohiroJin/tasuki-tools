/**
 * メモの一覧と、編集中の印を配る（#956）。
 *
 * - 一覧は全員に同じものなので、`tool-broadcast.ts` の**全員に同じもの**の骨組みを呼ぶ
 * - 編集中の印は、**受け手ごと**の骨組みで送る（自分の分を除く。同じ表示名の人がいても自分が混ざらない）。
 *   一覧とは別のフレームなので、直し始めるたびに一覧を配り直さない
 */
import { INITIAL_MEMO_STATE, toView, type MemoState } from "@tasuki/memo-core";
import type { MemoServerMsg } from "../ports/memo-server-msg.js";
import type { RoomStateStore } from "../ports/room-state-store.js";
import type { RoomStore } from "../ports/room-store.js";
import { NO_EDITORS, type MemoEditors } from "./memo-editing.js";
import { makeSharedBroadcaster, makeViewerBroadcaster, type ToolBroadcaster } from "./tool-broadcast.js";
import { TOOL_MEMO } from "./tool-id.js";

export interface MemoBroadcasterDeps {
  store: Pick<RoomStore, "get">;
  memos: RoomStateStore<MemoState>;
  send: (connIds: string[], msg: MemoServerMsg) => void;
}

export type MemoBroadcaster = ToolBroadcaster;

export function makeMemoBroadcaster(deps: MemoBroadcasterDeps): MemoBroadcaster {
  return makeSharedBroadcaster({
    tool: TOOL_MEMO,
    store: deps.store,
    states: deps.memos,
    initial: () => INITIAL_MEMO_STATE,
    frameOf: (state): MemoServerMsg => ({ type: "memo", state: toView(state) }),
    send: deps.send,
  });
}

export interface MemoEditingBroadcasterDeps {
  store: Pick<RoomStore, "get">;
  editors: RoomStateStore<MemoEditors>;
  send: (connId: string, msg: MemoServerMsg) => void;
}

export function makeMemoEditingBroadcaster(deps: MemoEditingBroadcasterDeps): ToolBroadcaster {
  return makeViewerBroadcaster({
    tool: TOOL_MEMO,
    store: deps.store,
    states: deps.editors,
    initial: () => NO_EDITORS,
    // 表示名は配る時の名簿から引く（参加者 ID は配らない）
    prepare: (room) => new Map(room.participants.map((p) => [p.id, p.displayName])),
    frameFor: (editors, viewerId, names): MemoServerMsg => ({
      type: "memo.editing",
      editors: [...editors].flatMap(([participantId, { itemId }]) => {
        const name = names.get(participantId);
        return participantId === viewerId || name === undefined ? [] : [{ id: itemId, name }];
      }),
    }),
    send: deps.send,
  });
}
