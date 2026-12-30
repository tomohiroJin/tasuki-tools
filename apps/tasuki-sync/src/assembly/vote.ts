/**
 * 投票（`?tool=vote`・Quick Vote）の組み立て（#573）。
 */
import { InMemoryRoomStateStore } from "../adapters/in-memory-room-state-store.js";
import type { VoteState } from "@tasuki/vote-core";
import { makeVoteBroadcaster } from "../application/vote-broadcast.js";
import { makeVoteHandlers, type VoteHandlers } from "../application/vote-handlers.js";
import type { VoteServerMsg } from "../ports/vote-server-msg.js";
import type { TopicResources } from "./topic.js";
import type { AssemblyBase, TimerSide, ToolPartBase } from "./context.js";

export interface VotePart extends ToolPartBase {
  /** WS アダプタへ渡すメッセージ層。 */
  readonly layer: VoteHandlers;
  readonly states: InMemoryRoomStateStore<VoteState>;
}

/**
 * 投票のメッセージ層と配信（#573）。
 *
 * **参加の守りはチェックインと同じく `join-room.ts` を通し、レート制限のゲートも {@link TimerSide.rateLimitGate}
 * を渡す。新しく作らない**。配信は受け手ごとに中身が違う投影で、接続 1 本ずつへ送る。
 *
 * 名簿が配られるたびに（{@link ToolPartBase.onRosterBroadcast}）去った人の票を落とし、在席の一覧を配り直す。
 * 猶予・予約が無いので `close` は無い。
 */
export function assembleVote(
  base: AssemblyBase,
  timer: TimerSide,
  topic: Pick<TopicResources, "topics" | "broadcaster">,
): VotePart {
  const { store, timers, clock, codeGen, tokens, monotonicClock, ws } = base;
  const votes = new InMemoryRoomStateStore<VoteState>();
  const send = (connId: string, msg: VoteServerMsg): void => ws.get().to.vote.send(connId, msg);
  const broadcaster = makeVoteBroadcaster({ store, votes, send });
  const layer = makeVoteHandlers({
    store,
    timerBroadcaster: base.timerBroadcaster,
    monotonicClock,
    timers,
    clock,
    codeGen,
    tokenStore: tokens,
    rateLimitGate: timer.rateLimitGate,
    hub: base.hubBroadcaster,
    votes,
    broadcaster,
    send,
    topics: topic.topics,
    topicBroadcaster: topic.broadcaster,
  });
  return {
    layer,
    states: votes,
    destroy: { stop: () => {}, remove: (roomCode) => votes.remove(roomCode) },
    onRosterBroadcast: (roomCode) => layer.rosterChanged(roomCode),
  };
}
