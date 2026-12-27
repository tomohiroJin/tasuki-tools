/**
 * ダイスの配信（`application/dice-broadcast.ts`・#725）の単体テスト。
 *
 * 実 WS の重い試験（`live-ws.dice.test.ts`）に頼らず、**宛先の選び方**を軽く守る。
 * 同じ参加者がハブ・timer・ダイスの接続を持っていても、dice フレームはダイスの接続だけへ送る。
 */
import { describe, expect, it } from "bun:test";
import type { Room } from "@tasuki/room-core";
import { INITIAL_DICE_STATE } from "@tasuki/dice-core";
import { InMemoryRoomStore } from "../src/adapters/in-memory-room-store.js";
import { InMemoryRoomStateStore } from "../src/adapters/in-memory-room-state-store.js";
import type { DiceState } from "@tasuki/dice-core";
import { makeDiceBroadcaster } from "../src/application/dice-broadcast.js";
import { TOOL_DICE, TOOL_HUB, TOOL_TIMER } from "../src/application/tool-id.js";
import type { DiceServerMsg } from "../src/ports/dice-server-msg.js";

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
        ["c-dice-1", TOOL_DICE],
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
        ["c-dice-2", TOOL_DICE],
      ]),
      joinedAt: 0,
    },
  ],
};

function setup() {
  const store = new InMemoryRoomStore();
  store.put(ROOM);
  const dices = new InMemoryRoomStateStore<DiceState>();
  dices.put(ROOM_CODE, INITIAL_DICE_STATE);
  const sent: { connId: string; msg: DiceServerMsg }[] = [];
  const broadcaster = makeDiceBroadcaster({
    store,
    dices,
    clock: { now: () => 0 },
    send: (connId, msg) => sent.push({ connId, msg }),
  });
  return { broadcaster, sent };
}

describe("makeDiceBroadcaster.publish", () => {
  it("ダイスの接続だけへ送り、ハブ・timer・道具の無い接続へは dice フレームを送らない", () => {
    const { broadcaster, sent } = setup();
    broadcaster.publish(ROOM_CODE);
    expect(sent.map((s) => s.connId).sort()).toEqual(["c-dice-1", "c-dice-2"]);
    expect(sent.every((s) => s.msg.type === "dice")).toBe(true);
  });
});
