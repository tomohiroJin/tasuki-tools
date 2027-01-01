/**
 * メモ（`?tool=memo`）の組み立て（#956）。
 */
import { InMemoryRoomStateStore } from "../adapters/in-memory-room-state-store.js";
import type { MemoState } from "@tasuki/memo-core";
import { makeMemoBroadcaster, makeMemoEditingBroadcaster } from "../application/memo-broadcast.js";
import type { MemoEditors } from "../application/memo-editing.js";
import {
  MEMO_ADD_CAPACITY,
  MEMO_ADD_REFILL_INTERVAL_MS,
  MEMO_CHANGE_CAPACITY,
  MEMO_CHANGE_REFILL_INTERVAL_MS,
  makeMemoHandlers,
  type MemoHandlers,
} from "../application/memo-handlers.js";
import { createTokenBucketLimiter } from "@tasuki/rate-limit";
import type { MemoServerMsg } from "../ports/memo-server-msg.js";
import type { AssemblyBase, TimerSide, ToolPartBase } from "./context.js";
import type { TopicResources } from "./topic.js";

export interface MemoPart extends ToolPartBase {
  /** WS アダプタへ渡すメッセージ層。 */
  readonly layer: MemoHandlers;
  readonly states: InMemoryRoomStateStore<MemoState>;
}

/**
 * メモのメッセージ層と配信（#956）。
 *
 * **参加の守りはほかの道具と同じく `join-room.ts` を通し、レート制限のゲートも {@link TimerSide.rateLimitGate}
 * を渡す。新しく作らない**。一覧は全員に同じもの。1 件の時刻は壁時計、枠の計測は単調時計。
 *
 * 一覧の名前は足した時の写しなので、名簿が変わっても一覧は配り直さない。{@link ToolPartBase.onRosterBroadcast} は
 * 編集中の印のためにある（切断・退出で下ろす）。猶予・予約が無いので `close` は無い。
 */
export function assembleMemo(
  base: AssemblyBase,
  timer: TimerSide,
  topic: Pick<TopicResources, "topics" | "broadcaster" | "onPublished">,
): MemoPart {
  const { store, timers, clock, codeGen, tokens, monotonicClock, ws } = base;
  const memos = new InMemoryRoomStateStore<MemoState>();
  const broadcaster = makeMemoBroadcaster({
    store,
    memos,
    send: (connIds, msg) => ws.get().to.memo.broadcast(connIds, msg),
  });
  const editors = new InMemoryRoomStateStore<MemoEditors>();
  const editingBroadcaster = makeMemoEditingBroadcaster({
    store,
    editors,
    send: (connId, msg) => ws.get().to.memo.send(connId, msg),
  });
  const layer = makeMemoHandlers({
    topics: topic.topics,
    topicBroadcaster: topic.broadcaster,
    editors,
    editingBroadcaster,
    store,
    timerBroadcaster: base.timerBroadcaster,
    monotonicClock,
    timers,
    clock,
    codeGen,
    tokenStore: tokens,
    rateLimitGate: timer.rateLimitGate,
    hub: base.hubBroadcaster,
    memos,
    broadcaster,
    send: (connId: string, msg: MemoServerMsg): void => ws.get().to.memo.send(connId, msg),
    // 足すコマンドの枠。**メモ専用の 1 本**（参加の総当たり用と使い回さない）。鍵は ルームコード:参加者 ID。
    addLimiter: createTokenBucketLimiter({
      capacity: MEMO_ADD_CAPACITY,
      refillPerSec: 1000 / MEMO_ADD_REFILL_INTERVAL_MS,
    }),
    // 直す・消す・戻す・直し始めの知らせの枠。足す枠とは分ける
    changeLimiter: createTokenBucketLimiter({
      capacity: MEMO_CHANGE_CAPACITY,
      refillPerSec: 1000 / MEMO_CHANGE_REFILL_INTERVAL_MS,
    }),
  });
  // 話題が消えたら、その 1 件をルーム全体へ移す
  topic.onPublished((roomCode) => layer.topicsChanged(roomCode));
  return {
    layer,
    states: memos,
    destroy: {
      stop: () => {},
      remove: (roomCode) => {
        memos.remove(roomCode);
        editors.remove(roomCode);
      },
    },
    onRosterBroadcast: (roomCode) => layer.rosterChanged(roomCode),
  };
}
