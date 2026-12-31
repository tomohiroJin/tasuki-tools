/**
 * ハブのメッセージ層が持ち帰り箱（#741）をどう扱うか。
 *
 * 外す（`takeaway.remove`）はハブ（玄関）の接続だけが送れる。ここは「在席しているか・綴りが実在するか・歯止めに掛かるか」の順と、
 * **誰に何が届くか**、作成・参加の後に箱が 1 通届くことを見る。入れる側は `takeaway-handlers.test.ts`、実 WebSocket 越しは
 * `live-ws.takeaway.test.ts`。配る口は偽物（宛先と中身を記録する）で、保管・ハブのハンドラは本物を通す。
 */
import { describe, expect, it } from "bun:test";
import { createTokenBucketLimiter, DEFAULT_CAPACITY, DEFAULT_REFILL_PER_SEC } from "@tasuki/rate-limit";
import type { Participant } from "@tasuki/room-core";
import { InMemoryRoomStore } from "../src/adapters/in-memory-room-store.js";
import { InMemoryTakeawayStore } from "../src/adapters/in-memory-takeaway-store.js";
import { InMemoryTimerStore } from "../src/adapters/in-memory-timer-store.js";
import { FakeClock } from "../src/adapters/system-clock.js";
import { makeHubHandlers } from "../src/application/hub-handlers.js";
import { createRateLimitGate } from "../src/application/rate-limit-gate.js";
import { createRoomCallGate } from "../src/application/room-call.js";
import {
  TAKEAWAY_PUT_CAPACITY,
  TAKEAWAY_PUT_REFILL_INTERVAL_MS,
  makeTakeawayHandlers,
  type TakeawayOutFrame,
} from "../src/application/takeaway-handlers.js";
import { createTokenStore } from "../src/application/token-store.js";
import { FakeCodeGen } from "./support/fake-code-gen.js";
import { spyHub } from "./support/hub.js";
import { SpyBroadcaster } from "./support/spy-broadcaster.js";
import { TEST_MAX_ROOMS } from "./support/room-builder.js";

const ROOM = "ROOM-A";

function person(id: string, displayName: string, conns: Record<string, string | null>): Participant {
  return { id, displayName, connections: new Map(Object.entries(conns)), joinedAt: 0 };
}

interface Sent {
  connIds: string[];
  frame: TakeawayOutFrame;
}

/** アリス（ハブ a-hub・poker a-poker）・ボブ（ハブ b-hub・timer b-timer）の部屋。箱には poker の節と timer の節がある。 */
function setup(options: { seeded?: boolean } = {}) {
  const store = new InMemoryRoomStore();
  store.put({
    code: ROOM,
    createdAt: 0,
    participants: [
      person("alice", "アリス", { "a-hub": null, "a-poker": "poker" }),
      person("bob", "ボブ", { "b-hub": null, "b-timer": "timer" }),
    ],
  });
  const takeaways = new InMemoryTakeawayStore();
  if (options.seeded !== false) {
    takeaways.put(ROOM, [
      { tool: "poker", slot: "estimates", markdown: "P", putAt: 1 },
      { tool: "timer", slot: "session", markdown: "T", putAt: 2 },
    ]);
  }
  const sent: Sent[] = [];
  let mono = 10_000;
  const takeaway = makeTakeawayHandlers({
    store,
    takeaways,
    clock: { now: () => 1_700_000_000_000 },
    monotonicClock: { now: () => mono },
    limiter: createTokenBucketLimiter({
      capacity: TAKEAWAY_PUT_CAPACITY,
      refillPerSec: 1000 / TAKEAWAY_PUT_REFILL_INTERVAL_MS,
    }),
    send: (connIds, frame) => sent.push({ connIds, frame }),
  });
  const hub = spyHub();
  const handlers = makeHubHandlers({
    store,
    timers: new InMemoryTimerStore(),
    clock: new FakeClock(1_000_000),
    monotonicClock: { now: () => mono },
    codeGen: new FakeCodeGen(),
    tokenStore: createTokenStore(),
    rateLimitGate: createRateLimitGate(
      createTokenBucketLimiter({ capacity: DEFAULT_CAPACITY, refillPerSec: DEFAULT_REFILL_PER_SEC }),
    ),
    maxRooms: TEST_MAX_ROOMS,
    hub,
    timerBroadcaster: new SpyBroadcaster(),
    topicBroadcaster: { sendCurrent: () => {} },
    roomCalls: createRoomCallGate({ now: () => mono }),
    sendCall: () => {},
    takeaway,
    roomNote: { sendCurrent: () => {} },
  });
  const remove = (connId: string, tool: unknown, slot: unknown) =>
    handlers.handleMessage(connId, JSON.stringify({ command: "takeaway.remove", tool, slot }));
  return { handlers, hub, store, takeaways, sent, remove, advance: (ms: number) => (mono += ms) };
}

describe("ハブの takeaway.remove", () => {
  it("Given 箱に節がある / When ハブが外す / Then その節だけを外し ハブの接続すべてへ箱を配る", async () => {
    const h = setup();

    await h.remove("a-hub", "poker", "estimates");

    expect(h.takeaways.get(ROOM)).toEqual([{ tool: "timer", slot: "session", markdown: "T", putAt: 2 }]);
    expect(h.sent).toEqual([
      {
        connIds: ["a-hub", "b-hub"],
        frame: { type: "takeaway", sections: [{ tool: "timer", slot: "session", markdown: "T", putAt: 2 }] },
      },
    ]);
  });

  it("Given 道具の綴りと枠 / When 取り違えて外す / Then 別の節は外れない", async () => {
    const h = setup();

    await h.remove("a-hub", "poker", "session");

    expect(h.takeaways.get(ROOM)).toHaveLength(2);
  });

  it("Given 無い枠 / When 外す / Then 箱は変わらず 何も返さない（箱の全体を返さない・#741 のレビュー）", async () => {
    const h = setup();

    await h.remove("a-hub", "poker", "nothing");

    expect(h.takeaways.get(ROOM)).toHaveLength(2);
    expect(h.sent).toEqual([]);
  });

  it("Given 無い枠 / When 容量の数だけ外して もう一度 実在の節を外す / Then 空振りも枠を使うので歯止めのエラーになり 箱は変わらない", async () => {
    const h = setup();
    for (let i = 0; i < TAKEAWAY_PUT_CAPACITY; i += 1) await h.remove("a-hub", "poker", "nothing");

    await h.remove("a-hub", "poker", "estimates");

    expect(h.sent).toEqual([
      { connIds: ["a-hub"], frame: { type: "error", code: "TAKEAWAY_TOO_SOON", message: expect.any(String) } },
    ]);
    expect(h.takeaways.get(ROOM)).toHaveLength(2);
  });

  it("Given 上限いっぱいの大きな箱 / When 無い枠を 1,000 回外す / Then 返る通数は容量を引いた数で、どの返事も箱の大きさに依らない小ささ", async () => {
    const h = setup({ seeded: false });
    const big = "あ".repeat(16_000);
    h.takeaways.put(ROOM, [
      { tool: "poker", slot: "estimates", markdown: big, putAt: 1 },
      { tool: "timer", slot: "session", markdown: big, putAt: 2 },
      { tool: "topic", slot: "topic", markdown: big, putAt: 3 },
      { tool: "agenda", slot: "summary", markdown: big, putAt: 4 },
    ]);

    for (let i = 0; i < 1_000; i += 1) await h.remove("a-hub", "poker", "nothing");

    const bytes = h.sent.reduce((sum, s) => sum + JSON.stringify(s.frame).length, 0);
    // 実測の控え: 直す前は箱の全体を毎回返して 1,000 通・合計 64,265,000 字。直した後は 990 通・合計 71,280 字（1 通 72 字）。
    expect(h.sent).toHaveLength(1_000 - TAKEAWAY_PUT_CAPACITY);
    for (const s of h.sent) {
      expect(s.connIds).toEqual(["a-hub"]);
      expect(s.frame).toMatchObject({ type: "error", code: "TAKEAWAY_TOO_SOON" });
      expect(JSON.stringify(s.frame).length).toBeLessThan(200);
    }
    expect(bytes).toBeLessThan(200 * 1_000);
  });

  it("Given 知らない道具の綴り / When 外す / Then INVALID_COMMAND を返し 箱は変わらない", async () => {
    const h = setup();

    await h.remove("a-hub", "nonexistent", "estimates");

    expect(h.sent).toEqual([
      { connIds: ["a-hub"], frame: { type: "error", code: "INVALID_COMMAND", message: expect.any(String) } },
    ]);
    expect(h.takeaways.get(ROOM)).toHaveLength(2);
  });

  it("Given ルームに居ないハブの接続 / When 外す / Then NOT_IN_ROOM", async () => {
    const h = setup();

    await h.remove("ghost-hub", "poker", "estimates");

    expect(h.sent).toEqual([
      { connIds: ["ghost-hub"], frame: { type: "error", code: "NOT_IN_ROOM", message: expect.any(String) } },
    ]);
    expect(h.takeaways.get(ROOM)).toHaveLength(2);
  });

  it("Given 道具として在席する接続 / When ハブの言葉として外す / Then NOT_IN_ROOM（ハブとして在席している接続だけが外せる）", async () => {
    const h = setup();

    await h.remove("a-poker", "poker", "estimates");

    expect(h.sent[0]?.frame).toMatchObject({ type: "error", code: "NOT_IN_ROOM" });
    expect(h.takeaways.get(ROOM)).toHaveLength(2);
  });

  it("Given 外す枠の綴りが壊れている / When 外す / Then 境界で INVALID_COMMAND（箱の処理まで届かない）", async () => {
    const h = setup();

    await h.remove("a-hub", "poker", "Bad Slot");

    expect(h.sent).toEqual([]);
    expect(h.hub.sent[0]?.msg).toMatchObject({ type: "error", code: "INVALID_COMMAND" });
  });

  it("Given 容量を使い切った / When 続けて外す / Then 歯止めのエラーを返し 箱は変えない", async () => {
    const h = setup();
    for (let i = 0; i < TAKEAWAY_PUT_CAPACITY; i += 1) {
      // 外すごとに節を入れ直して、毎回「箱が変わる」外すにする。
      h.takeaways.put(ROOM, [{ tool: "poker", slot: "estimates", markdown: "P", putAt: i }]);
      await h.remove("a-hub", "poker", "estimates");
    }
    h.takeaways.put(ROOM, [{ tool: "poker", slot: "estimates", markdown: "P", putAt: 99 }]);
    h.sent.length = 0;

    await h.remove("a-hub", "poker", "estimates");

    expect(h.sent).toEqual([
      { connIds: ["a-hub"], frame: { type: "error", code: "TAKEAWAY_TOO_SOON", message: expect.any(String) } },
    ]);
    expect(h.takeaways.get(ROOM)).toHaveLength(1);
  });
});

describe("ハブの作成・参加の後の箱", () => {
  it("Given ハブの接続 / When ルームを作る / Then いまの箱（空の並び）を 1 通、その接続にだけ送る", async () => {
    const h = setup({ seeded: false });

    await h.handlers.handleMessage("new-hub", JSON.stringify({ command: "room.create", roomName: "朝会", displayName: "ケン" }));

    expect(h.sent).toEqual([{ connIds: ["new-hub"], frame: { type: "takeaway", sections: [] } }]);
  });

  it("Given 箱に節があるルーム / When ハブから参加する / Then いまの箱を 1 通、その接続にだけ送る", async () => {
    const h = setup();

    await h.handlers.handleMessage("join-hub", JSON.stringify({ command: "room.join", code: ROOM, displayName: "ケン" }));

    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]?.connIds).toEqual(["join-hub"]);
    expect(h.sent[0]?.frame).toEqual({
      type: "takeaway",
      sections: [
        { tool: "poker", slot: "estimates", markdown: "P", putAt: 1 },
        { tool: "timer", slot: "session", markdown: "T", putAt: 2 },
      ],
    });
  });
});
