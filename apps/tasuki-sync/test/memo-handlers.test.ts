/**
 * メモ（`?tool=memo`）のメッセージ層（#956）。
 *
 * 依存はフェイクで組む。**配信は本物の `makeMemoBroadcaster`** を通し、送り先の記録（`sent`）で観測する。
 * 壁時計（1 件の時刻）と単調時計（レート制限）は別の偽物にして、取り違えを見分ける。
 */
import { describe, expect, it } from "bun:test";
import { createTokenBucketLimiter, DEFAULT_CAPACITY, DEFAULT_REFILL_PER_SEC } from "@tasuki/rate-limit";
import { MAX_ITEMS, type MemoItem, type MemoState } from "@tasuki/memo-core";
import {
  MEMO_ADD_CAPACITY,
  MEMO_ADD_REFILL_INTERVAL_MS,
  makeMemoHandlers,
} from "../src/application/memo-handlers.js";
import { makeMemoBroadcaster } from "../src/application/memo-broadcast.js";
import { createRateLimitGate } from "../src/application/rate-limit-gate.js";
import { createTokenStore } from "../src/application/token-store.js";
import { InMemoryRoomStore } from "../src/adapters/in-memory-room-store.js";
import { InMemoryRoomStateStore } from "../src/adapters/in-memory-room-state-store.js";
import { InMemoryTimerStore } from "../src/adapters/in-memory-timer-store.js";
import { FakeClock } from "../src/adapters/system-clock.js";
import type { MonotonicClock } from "../src/ports/monotonic-clock.js";
import type { MemoServerMsg } from "../src/ports/memo-server-msg.js";
import { SpyBroadcaster } from "./support/spy-broadcaster.js";
import { FakeCodeGen } from "./support/fake-code-gen.js";
import { spyHub } from "./support/hub.js";

const ROOM = "ROOM-A";
const WALL = 1_000_000;

interface Sent {
  connId: string;
  msg: MemoServerMsg;
}

function setup() {
  const store = new InMemoryRoomStore();
  const memos = new InMemoryRoomStateStore<MemoState>();
  const sent: Sent[] = [];
  let mono = 5_000;
  const monotonicClock: MonotonicClock = { now: () => mono };
  const clock = new FakeClock(WALL);
  const send = (connId: string, msg: MemoServerMsg): void => {
    sent.push({ connId, msg });
  };
  const broadcaster = makeMemoBroadcaster({
    store,
    memos,
    send: (connIds, msg) => connIds.forEach((id) => send(id, msg)),
  });
  const handlers = makeMemoHandlers({
    store,
    timers: new InMemoryTimerStore(),
    clock,
    monotonicClock,
    codeGen: new FakeCodeGen(),
    tokenStore: createTokenStore(),
    rateLimitGate: createRateLimitGate(
      createTokenBucketLimiter({ capacity: DEFAULT_CAPACITY, refillPerSec: DEFAULT_REFILL_PER_SEC }),
    ),
    hub: spyHub(),
    timerBroadcaster: new SpyBroadcaster(),
    memos,
    broadcaster,
    send,
    // 本番（`assembly/memo.ts`）と同じ定数で作る
    addLimiter: createTokenBucketLimiter({ capacity: MEMO_ADD_CAPACITY, refillPerSec: 1000 / MEMO_ADD_REFILL_INTERVAL_MS }),
  });
  store.put({ code: ROOM, createdAt: 0, participants: [] });

  const handle = (connId: string, msg: unknown) => handlers.handleMessage(connId, JSON.stringify(msg));
  const join = async (connId: string, name: string) => {
    await handle(connId, { command: "room.join", code: ROOM, displayName: name });
    sent.length = 0;
  };
  const acks = (connId: string) =>
    sent.flatMap((s) => (s.connId === connId && s.msg.type === "memo.ack" ? [{ seq: s.msg.seq, outcome: s.msg.outcome }] : []));
  const lastItems = (connId: string): readonly MemoItem[] | undefined => {
    const frame = sent.filter((s) => s.connId === connId && s.msg.type === "memo").at(-1)?.msg;
    return frame?.type === "memo" ? frame.state.items : undefined;
  };
  const add = (connId: string, seq: number, keyword: string, body = "") => handle(connId, { command: "memo.add", seq, keyword, body });

  return {
    handle,
    join,
    add,
    acks,
    lastItems,
    sent,
    memos,
    clock,
    advance: (ms: number) => {
      mono += ms;
    },
  };
}

async function twoPeople() {
  const h = setup();
  await h.join("c1", "あや");
  await h.join("c2", "けん");
  h.sent.length = 0;
  return h;
}

describe("メモの追加", () => {
  it("Given 2 人 / When 片方が足す / Then 壁時計の時刻と名簿の表示名を付けて全員に配り、返事は送り主だけに返す", async () => {
    const h = await twoPeople();
    h.clock.advance(1234);
    await h.add("c2", 7, " 認可 ", "1 行目\n2 行目");

    const expected = [{ id: "m-1", keyword: "認可", body: "1 行目 2 行目", at: WALL + 1234, by: "けん" }];
    expect(h.lastItems("c1")).toEqual(expected);
    expect(h.lastItems("c2")).toEqual(expected);
    expect(h.acks("c2")).toEqual([{ seq: 7, outcome: "added" }]);
    expect(h.acks("c1")).toEqual([]);
    // 返事は配った後（画面が返事を受けた時には、一覧にもう載っている）
    const types = h.sent.filter((s) => s.connId === "c2").map((s) => s.msg.type);
    expect(types).toEqual(["memo", "memo.ack"]);
  });

  it("Given 2 人 / When 順に足す / Then 足せた返事は、足した 1 件の id を送り主に返す", async () => {
    const h = await twoPeople();
    await h.add("c1", 1, "a");
    await h.add("c2", 1, "b");
    const ids = h.sent.flatMap((s) => (s.msg.type === "memo.ack" && s.msg.outcome === "added" ? [[s.connId, s.msg.id]] : []));
    expect(ids).toEqual([
      ["c1", "m-1"],
      ["c2", "m-2"],
    ]);
    expect(h.lastItems("c1")?.map((i) => i.id)).toEqual(["m-1", "m-2"]);
  });

  it("Given 参加していない接続 / When 足す / Then NOT_IN_ROOM の返事を返し、何も置かない", async () => {
    const h = setup();
    await h.add("stranger", 3, "k");
    expect(h.acks("stranger")).toEqual([{ seq: 3, outcome: "NOT_IN_ROOM" }]);
    expect(h.sent).toHaveLength(1);
    expect(h.memos.get(ROOM)).toBeUndefined();
  });

  it("Given 断る中身 / When 足す / Then 理由のコードの返事だけを送り主に返し、一覧は配らない", async () => {
    const h = await twoPeople();
    await h.add("c1", 1, "", " ");
    await h.add("c1", 2, "あ".repeat(41));
    expect(h.acks("c1")).toEqual([
      { seq: 1, outcome: "MEMO_EMPTY" },
      { seq: 2, outcome: "MEMO_KEYWORD_TOO_LONG" },
    ]);
    expect(h.sent.filter((s) => s.msg.type !== "memo.ack")).toEqual([]);
  });

  it("Given 上限の件数 / When もう 1 件足す / Then MEMO_FULL", async () => {
    const h = await twoPeople();
    for (let i = 0; i < MAX_ITEMS; i += 1) {
      h.advance(MEMO_ADD_REFILL_INTERVAL_MS);
      await h.add("c1", i, "k");
    }
    h.sent.length = 0;
    await h.add("c1", 999, "k");
    expect(h.acks("c1")).toEqual([{ seq: 999, outcome: "MEMO_FULL" }]);
  });

  it("Given 余計な項目のあるコマンド / When 送る / Then INVALID_COMMAND で拒む", async () => {
    const h = await twoPeople();
    await h.handle("c1", { command: "memo.add", seq: 1, keyword: "k", body: "", by: "けん" });
    expect(h.sent.map((s) => (s.msg.type === "error" ? s.msg.code : s.msg.type))).toEqual(["INVALID_COMMAND"]);
  });
});

describe("足すコマンドの歯止め（ルームと参加者ごと）", () => {
  const burst = async (h: Awaited<ReturnType<typeof twoPeople>>, connId: string, n: number) => {
    for (let i = 0; i < n; i += 1) await h.add(connId, i, "k");
  };

  it("Given 枠を使い切った人 / When さらに足す / Then RATE_LIMITED の返事だけを返して足さない。ほかの人は足せる", async () => {
    const h = await twoPeople();
    await burst(h, "c1", MEMO_ADD_CAPACITY);
    h.sent.length = 0;

    await h.add("c1", 100, "k");
    expect(h.acks("c1")).toEqual([{ seq: 100, outcome: "RATE_LIMITED" }]);
    expect(h.sent).toHaveLength(1);
    expect(h.memos.get(ROOM)?.items).toHaveLength(MEMO_ADD_CAPACITY);

    await h.add("c2", 1, "k");
    expect(h.acks("c2")).toEqual([{ seq: 1, outcome: "added" }]);
  });

  it("Given 枠を使い切った人 / When 同じ人の 2 本目の接続から足す / Then 同じ枠なので RATE_LIMITED", async () => {
    const h = await twoPeople();
    const joined = h.sent;
    await h.handle("c3", { command: "room.join", code: ROOM, displayName: "みお" });
    const me = joined.map((s) => s.msg).find((m) => m.type === "room.joined");
    if (me?.type !== "room.joined") throw new Error("room.joined が届いていない");
    await burst(h, "c3", MEMO_ADD_CAPACITY);
    await h.handle("c4", {
      command: "room.join",
      code: ROOM,
      displayName: "みお",
      participantId: me.participantId,
      resumeToken: me.resumeToken,
    });
    h.sent.length = 0;

    await h.add("c4", 100, "k");
    expect(h.acks("c4")).toEqual([{ seq: 100, outcome: "RATE_LIMITED" }]);
    expect(h.memos.get(ROOM)?.items).toHaveLength(MEMO_ADD_CAPACITY);
  });

  it("Given 2 秒に 1 件が続く使い方 / When 100 件足す / Then 一度も当たらない", async () => {
    const h = await twoPeople();
    for (let i = 0; i < 100; i += 1) {
      h.advance(2_000);
      await h.add("c1", i, "k");
    }
    expect(h.acks("c1").map((a) => a.outcome)).toEqual(Array(100).fill("added"));
  });

  it("Given 断られた追加が続く / When その後に足す / Then 枠は減っていない", async () => {
    const h = await twoPeople();
    for (let i = 0; i < MEMO_ADD_CAPACITY * 2; i += 1) await h.add("c1", i, "", "");
    h.sent.length = 0;
    await burst(h, "c1", MEMO_ADD_CAPACITY);
    expect(h.acks("c1").map((a) => a.outcome)).toEqual(Array(MEMO_ADD_CAPACITY).fill("added"));
  });
});
