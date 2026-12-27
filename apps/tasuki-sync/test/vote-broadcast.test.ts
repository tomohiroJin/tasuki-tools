/**
 * 投票の配信（`application/vote-broadcast.ts`・#573）の単体テスト。
 *
 * 実 WS の重い試験（`live-ws.vote.test.ts`）に頼らず、**宛先の選び方**と**受け手ごとの写し**を軽く守る。
 * 同じ参加者がハブ・timer・投票の接続を持っていても、vote フレームは投票の接続だけへ送り、
 * 中身はその接続を持つ参加者に向けた写し（`you`・`yourChoices`）にする。
 */
import { describe, expect, it } from "bun:test";
import type { Room } from "@tasuki/room-core";
import { castVote, INITIAL_VOTE_STATE, openPoll, type VoteState, type VoteView } from "@tasuki/vote-core";
import { InMemoryRoomStore } from "../src/adapters/in-memory-room-store.js";
import { InMemoryRoomStateStore } from "../src/adapters/in-memory-room-state-store.js";
import { makeVoteBroadcaster, seatsOf } from "../src/application/vote-broadcast.js";
import { TOOL_HUB, TOOL_TIMER, TOOL_VOTE } from "../src/application/tool-id.js";
import type { VoteServerMsg } from "../src/ports/vote-server-msg.js";

const ROOM_CODE = "ROOM-A";

const ROOM: Room = {
  code: ROOM_CODE,
  createdAt: 0,
  participants: [
    {
      id: "p-1",
      displayName: "あおい",
      connections: new Map<string, string | null>([
        ["c-hub", TOOL_HUB],
        ["c-vote-1", TOOL_VOTE],
        ["c-timer", TOOL_TIMER],
        ["c-unknown", null],
      ]),
      joinedAt: 0,
    },
    {
      id: "p-2",
      displayName: "ゆう",
      connections: new Map<string, string | null>([
        ["c-timer-2", TOOL_TIMER],
        ["c-vote-2", TOOL_VOTE],
        ["c-vote-2b", TOOL_VOTE],
      ]),
      joinedAt: 0,
    },
    {
      id: "p-3",
      displayName: "ハブだけ",
      connections: new Map<string, string | null>([["c-hub-3", TOOL_HUB]]),
      joinedAt: 0,
    },
  ],
};

/** あおい（p-1）が候補 1 に入れた、匿名の投票中の状態 */
function votedState(): VoteState {
  const opened = openPoll(INITIAL_VOTE_STATE, {
    question: "昼は？",
    options: ["そば", "うどん"],
    multiple: false,
    visibility: "anonymous",
    openedByName: "あおい",
  })._unsafeUnwrap();
  return castVote(opened, { seq: 1, voterId: "p-1", choices: [1] })._unsafeUnwrap();
}

function setup(state: VoteState | undefined) {
  const store = new InMemoryRoomStore();
  store.put(ROOM);
  const votes = new InMemoryRoomStateStore<VoteState>();
  if (state !== undefined) votes.put(ROOM_CODE, state);
  const sent: { connId: string; msg: VoteServerMsg }[] = [];
  const broadcaster = makeVoteBroadcaster({ store, votes, send: (connId, msg) => sent.push({ connId, msg }) });
  return { broadcaster, sent, votes };
}

const viewTo = (sent: { connId: string; msg: VoteServerMsg }[], connId: string): VoteView => {
  const hit = sent.find((s) => s.connId === connId && s.msg.type === "vote");
  if (hit === undefined || hit.msg.type !== "vote") throw new Error(`${connId} に vote フレームが届いていない`);
  return hit.msg.state;
};

describe("seatsOf", () => {
  it("名簿の並びのまま、投票の道具に在席しているかを present に写す（ハブだけの人は present でない）", () => {
    expect(seatsOf(ROOM)).toEqual([
      { id: "p-1", name: "あおい", present: true },
      { id: "p-2", name: "ゆう", present: true },
      { id: "p-3", name: "ハブだけ", present: false },
    ]);
  });
});

describe("makeVoteBroadcaster.publish", () => {
  it("投票の接続だけへ送り、ハブ・timer・道具の無い接続へは vote フレームを送らない", () => {
    const { broadcaster, sent } = setup(votedState());
    broadcaster.publish(ROOM_CODE);
    expect(sent.map((s) => s.connId).sort()).toEqual(["c-vote-1", "c-vote-2", "c-vote-2b"]);
    expect(sent.every((s) => s.msg.type === "vote")).toBe(true);
  });

  it("各接続へ、その接続を持つ参加者に向けた写しを送る（自分の票は本人にだけ）", () => {
    const { broadcaster, sent } = setup(votedState());
    broadcaster.publish(ROOM_CODE);
    expect(viewTo(sent, "c-vote-1").you).toBe("p-1");
    expect(viewTo(sent, "c-vote-1").poll?.yourChoices).toEqual([1]);
    for (const connId of ["c-vote-2", "c-vote-2b"]) {
      expect(viewTo(sent, connId).you).toBe("p-2");
      expect(viewTo(sent, connId).poll?.yourChoices).toBeNull();
    }
  });

  it("在席の一覧は投票の接続を持つ人だけで、入れ終えたかが載る", () => {
    const { broadcaster, sent } = setup(votedState());
    broadcaster.publish(ROOM_CODE);
    expect(viewTo(sent, "c-vote-2").poll?.voters).toEqual([
      { id: "p-1", name: "あおい", voted: true },
      { id: "p-2", name: "ゆう", voted: false },
    ]);
  });

  it("状態が無い・ルームが無いときは何も送らない", () => {
    const { broadcaster, sent } = setup(undefined);
    broadcaster.publish(ROOM_CODE);
    broadcaster.publish("NOPE");
    expect(sent).toEqual([]);
  });
});

describe("makeVoteBroadcaster.sendCurrent", () => {
  it("状態が無ければ既定の状態を置き、その 1 本へ持ち主に向けた写しを送る", () => {
    const { broadcaster, sent, votes } = setup(undefined);
    broadcaster.sendCurrent("c-vote-2b", ROOM_CODE);
    expect(votes.get(ROOM_CODE)).toBe(INITIAL_VOTE_STATE);
    expect(sent).toEqual([{ connId: "c-vote-2b", msg: { type: "vote", state: { you: "p-2", poll: null } } }]);
  });

  it("投票中なら、その 1 本の持ち主の票だけを載せる", () => {
    const { broadcaster, sent } = setup(votedState());
    broadcaster.sendCurrent("c-vote-1", ROOM_CODE);
    expect(sent).toHaveLength(1);
    expect(viewTo(sent, "c-vote-1").poll?.yourChoices).toEqual([1]);
  });

  it("ルームが無い・名簿に無い接続なら、状態を置かず何も送らない", () => {
    const { broadcaster, sent, votes } = setup(undefined);
    broadcaster.sendCurrent("c-vote-1", "NOPE");
    broadcaster.sendCurrent("c-stranger", ROOM_CODE);
    expect(sent).toEqual([]);
    expect(votes.get("NOPE")).toBeUndefined();
  });
});
