/**
 * メモの一覧を配る（#956）。全員に同じものなので、`tool-broadcast.ts` の**全員に同じもの**の骨組みを呼ぶ。
 */
import { INITIAL_MEMO_STATE, toView, type MemoState } from "@tasuki/memo-core";
import type { MemoServerMsg } from "../ports/memo-server-msg.js";
import type { RoomStateStore } from "../ports/room-state-store.js";
import type { RoomStore } from "../ports/room-store.js";
import { makeSharedBroadcaster, type ToolBroadcaster } from "./tool-broadcast.js";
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
