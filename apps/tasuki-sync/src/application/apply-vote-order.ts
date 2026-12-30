/**
 * 締め切った投票の順を、お題の一覧へ戻す（#423）。
 *
 * **投票とお題の 2 つの道具にまたがる書き込みは、ここ 1 か所だけ**。core どうしは依存しないので、
 * 投票の鍵（不透明な綴り）を話題の番号として読み替えるのもここである（`docs/adr/0021` 決定 3 の追記）。
 */
import { applyListOrder } from "@tasuki/topic-core";
import { markApplied, pollToApply, rankedOptions, type VoteError, type VoteState } from "@tasuki/vote-core";
import type { Result } from "neverthrow";
import type { TopicState } from "@tasuki/topic-core";
import type { RoomStateStore } from "../ports/room-state-store.js";
import { topicStateOrInitial, type TopicBroadcaster } from "./topic-broadcast.js";

export interface ApplyVoteOrderDeps {
  topics: RoomStateStore<TopicState>;
  topicBroadcaster: Pick<TopicBroadcaster, "publish">;
}

/**
 * `seq` の投票の順を一覧へ書き、変わっていれば配る。返すのは次の投票の状態（保管と配信は呼び出し側）。
 * 番号が違う（古い画面の操作）なら何もせず同じ参照。
 */
export function applyVoteOrder(
  deps: ApplyVoteOrderDeps,
  roomCode: string,
  state: VoteState,
  seq: number,
): Result<VoteState, VoteError<"VOTE_NO_POLL" | "VOTE_CANNOT_APPLY">> {
  return pollToApply(state, seq).map((poll) => {
    if (poll === null) return state;
    const current = topicStateOrInitial(deps.topics, roomCode);
    const ranked = rankedOptions(poll);
    const { state: next, unmatched } = applyListOrder(
      current,
      ranked.map(({ key, title, count }) => ({ id: key, title, votes: count })),
    );
    // 一覧が変わらなければ配らない（話題がすべて消えていた・同じ順をもう一度戻した）
    if (next !== current) {
      deps.topics.put(roomCode, next);
      deps.topicBroadcaster.publish(roomCode);
    }
    return markApplied(
      state,
      seq,
      unmatched.map((at) => ranked[at]!.index),
    );
  });
}
