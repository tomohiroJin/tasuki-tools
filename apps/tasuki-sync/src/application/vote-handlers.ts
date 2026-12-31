/**
 * 投票（`?tool=vote`・Quick Vote）のメッセージ層（#573）。
 *
 * **投票を操作できるのはここだけである。** コマンドはハブ・他のツールのスキーマに含めず、この接続の境界
 * （`VoteCommandSchema`）にだけ置く。参加・復帰は `join-tool-room.ts` を通す（`checkin-handlers.ts` と同じ骨）。
 * ルームは作らない（`room.create` は拒む）。境界の検め・参加・ハブの言葉の拒否の流れは、道具に共通の骨組み
 * （`tool-message-handler.ts`）が持つ。
 *
 * - 参加者 ID・表示名は名簿から接続 ID で引く（wire から受けない）。始めた人の名前は**始めた時点の表示名の写し**
 * - 締め切りの在席（`seats`）は名簿から作る（id・いまの表示名・投票の道具に在席しているか）
 * - 名簿の変化で、ルームを去った人の票を落とす（`prune`。投票中だけ。締め切った結果は凍る）。
 *   **コマンドの前にも落とす**（名簿の配信より先にコマンドが届いても、去った人の票を数えない）
 * - 状態が同じ参照なら送り主にだけ今の状態を返し、変われば保管して全員へ配る
 * - 順をお題の一覧へ戻すコマンド（`vote.applyOrder`）の、お題への書き込みは `apply-vote-order.ts` が持つ
 * - 参加した接続には、投票の状態の後に今のお題と一覧も送る（一覧を候補にする入口を出すため・#423）
 * - ドメインのエラーはエラーフレームで送り主にだけ返す
 * - **ログを書かない。** 問い・選択肢・表示名は利用者の入力で、ログへ出さない
 */
import { findParticipantByConnId, type Room } from "@tasuki/room-core";
import {
  castVote,
  closePoll,
  INITIAL_VOTE_STATE,
  openPoll,
  prune,
  voteErrorMessageFor,
  VoteCommandSchema,
  type VoteCommand,
  type VoteError,
  type VoteErrorCode,
  type VoteState,
} from "@tasuki/vote-core";
import type { TopicState } from "@tasuki/topic-core";
import type { Result } from "neverthrow";
import type { VoteServerMsg } from "../ports/vote-server-msg.js";
import type { RoomStateStore } from "../ports/room-state-store.js";
import type { JoinRoomDeps } from "./join-room.js";
import type { SaveRosterDeps } from "./save-roster.js";
import { seatsOf, type VoteBroadcaster } from "./vote-broadcast.js";
import { applyVoteOrder } from "./apply-vote-order.js";
import type { TopicBroadcaster } from "./topic-broadcast.js";
import { findRoomByToolConnection } from "./room-lookup.js";
import { makeToolMessageHandler } from "./tool-message-handler.js";
import { TOOL_VOTE } from "./tool-id.js";

export interface VoteHandlerDeps extends JoinRoomDeps, SaveRosterDeps {
  votes: RoomStateStore<VoteState>;
  broadcaster: VoteBroadcaster;
  send: (connId: string, msg: VoteServerMsg) => void;
  /** お題と一覧（参加した接続へ送る・順を戻す） */
  topics: RoomStateStore<TopicState>;
  topicBroadcaster: Pick<TopicBroadcaster, "sendCurrent" | "publish">;
}

export interface VoteHandlers {
  /** 投票の接続から届いた生テキストを捌く。**境界の検証はここで行う**（原則 IV）。 */
  handleMessage(connId: string, raw: string): Promise<void>;
  /** 名簿が変わった（参加・切断・退出・改名・ハブへの移動）。状態が無ければ何もしない */
  rosterChanged(roomCode: string): void;
}

/** 名簿に居る参加者 ID の集合（`prune` へ渡す） */
const idsOf = (room: Room): Set<string> => new Set(room.participants.map((p) => p.id));

export function makeVoteHandlers(deps: VoteHandlerDeps): VoteHandlers {
  const { votes, broadcaster, send, topicBroadcaster } = deps;

  /** コマンドの失敗。文言は vote-core の文言表から引く。 */
  function fail(connId: string, code: VoteErrorCode): void {
    send(connId, { type: "error", code, message: voteErrorMessageFor(code) });
  }

  function handleVoteCommand(connId: string, cmd: VoteCommand): void {
    // この接続が**投票として**在席しているルームだけ（他のツールの接続は操作できない）。
    const room = findRoomByToolConnection(deps.store, connId, TOOL_VOTE);
    const me = room === undefined ? undefined : findParticipantByConnId(room, connId);
    if (room === undefined || me === undefined) {
      fail(connId, "NOT_IN_ROOM");
      return;
    }
    const base = votes.get(room.code) ?? INITIAL_VOTE_STATE;
    const state = prune(base, idsOf(room));

    // **`default` を置かない**: コマンドを足して分岐を忘れると、返り値が `undefined` を含んで型で落ちる
    const result = ((): Result<VoteState, VoteError> => {
      switch (cmd.command) {
        case "vote.open":
          return openPoll(state, {
            question: cmd.question,
            options: cmd.options,
            multiple: cmd.multiple,
            visibility: cmd.visibility,
            dots: cmd.dots,
            optionKeys: cmd.optionKeys,
            openedByName: me.displayName,
          });
        case "vote.cast":
          return castVote(state, { seq: cmd.seq, voterId: me.id, choices: cmd.choices });
        case "vote.close":
          return closePoll(state, { seq: cmd.seq, seats: seatsOf(room) });
        case "vote.applyOrder":
          return applyVoteOrder(deps, room.code, state, cmd.seq);
      }
    })();
    if (result.isErr()) {
      fail(connId, result.error.code);
      return;
    }
    // 変わらなければ（保管している状態と同じ参照なら）全員へは配らず、送り主にだけ今の状態を返す。
    if (result.value === base) {
      broadcaster.sendCurrent(connId, room.code);
      return;
    }
    // 保管してから配る。**保管と配信は必ず対にする。**
    votes.put(room.code, result.value);
    broadcaster.publish(room.code);
  }

  return {
    // 境界の検め・`room.join`・ほかのハブの言葉の拒否は、道具に共通の骨組みが持つ（`tool-message-handler.ts`）。
    handleMessage: makeToolMessageHandler(deps, {
      tool: TOOL_VOTE,
      commandSchema: VoteCommandSchema,
      reply: send,
      // 参加の後に、いまの状態を本人へ 1 通。状態が無ければここで既定の状態を置く。
      // 続けてお題を送る（進行タイマーと同じ。お題の配信は変わった時だけなので、後から開くと一覧が届かない・#423）。
      // 操作の空振りへの送り直しには添えない。
      sendCurrent: (connId, roomCode) => {
        broadcaster.sendCurrent(connId, roomCode);
        topicBroadcaster.sendCurrent(connId, roomCode);
      },
      fail,
      handleCommand: handleVoteCommand,
    }),

    rosterChanged(roomCode: string): void {
      const room = deps.store.get(roomCode);
      const state = votes.get(roomCode);
      if (room === undefined || state === undefined) return;
      // 名簿から消えた人の票を落とす（投票中だけ）
      const next = prune(state, idsOf(room));
      if (next !== state) votes.put(roomCode, next);
      // 在席の一覧と名前は名簿から導くので、状態が同じでも画面は変わる（checkin と同じ）
      broadcaster.publish(roomCode);
    },
  };
}
