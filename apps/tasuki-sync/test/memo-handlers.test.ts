/**
 * メモ（`?tool=memo`）のメッセージ層（#956）。
 *
 * 依存はフェイクで組む。**配信は本物の `makeMemoBroadcaster`** を通し、送り先の記録（`sent`）で観測する。
 * 壁時計（1 件の時刻）と単調時計（レート制限）は別の偽物にして、取り違えを見分ける。
 */
import { describe, expect, it } from "bun:test";
import { INITIAL_TOPIC_STATE, type TopicState } from "@tasuki/topic-core";
import { makeTopicBroadcaster } from "../src/application/topic-broadcast.js";
import { createTokenBucketLimiter, DEFAULT_CAPACITY, DEFAULT_REFILL_PER_SEC } from "@tasuki/rate-limit";
import { MAX_ITEMS, REMOVED_TTL_MS, type MemoEditor, type MemoItem, type MemoState, visibleItems } from "@tasuki/memo-core";
import {
  MEMO_ADD_CAPACITY,
  MEMO_ADD_REFILL_INTERVAL_MS,
  MEMO_CHANGE_CAPACITY,
  MEMO_CHANGE_REFILL_INTERVAL_MS,
  makeMemoHandlers,
} from "../src/application/memo-handlers.js";
import { makeMemoBroadcaster, makeMemoEditingBroadcaster } from "../src/application/memo-broadcast.js";
import type { MemoEditors } from "../src/application/memo-editing.js";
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
  const topics = new InMemoryRoomStateStore<TopicState>();
  /** お題のフレームを送った順（メモのフレームとの前後を見る） */
  const topicBroadcaster = makeTopicBroadcaster({
    store,
    topics,
    send: (connIds, msg) => connIds.forEach((id) => sent.push({ connId: id, msg: msg as unknown as MemoServerMsg })),
  });
  /** お題の一覧を、この `id` の話題だけにする */
  const setTopics = (...ids: string[]): void =>
    topics.put(ROOM, {
      ...INITIAL_TOPIC_STATE,
      list: { items: ids.map((id) => ({ id, title: `題 ${id}`, votes: null, raised: false })), nextId: 100 },
    });
  const editors = new InMemoryRoomStateStore<MemoEditors>();
  const editingBroadcaster = makeMemoEditingBroadcaster({ store, editors, send });
  const handlers = makeMemoHandlers({
    topics,
    topicBroadcaster,
    editors,
    editingBroadcaster,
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
    changeLimiter: createTokenBucketLimiter({ capacity: MEMO_CHANGE_CAPACITY, refillPerSec: 1000 / MEMO_CHANGE_REFILL_INTERVAL_MS }),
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

  const lastEditors = (connId: string): readonly MemoEditor[] | undefined => {
    const frame = sent.filter((s) => s.connId === connId && s.msg.type === "memo.editing").at(-1)?.msg;
    return frame?.type === "memo.editing" ? frame.editors : undefined;
  };
  let seq = 100;
  const edit = (connId: string, id: string, keyword: string, body = "") =>
    handle(connId, { command: "memo.edit", seq: ++seq, id, keyword, body });
  const remove = (connId: string, id: string) => handle(connId, { command: "memo.remove", seq: ++seq, id });
  const restore = (connId: string, id: string) => handle(connId, { command: "memo.restore", seq: ++seq, id });
  const editing = (connId: string, id: string | null) => handle(connId, { command: "memo.editing", id });
  const outcomes = (connId: string) => acks(connId).map((a) => a.outcome);
  const move = (connId: string, id: string, parentId: string | null, afterId: string | null, topicId: string | null = null) =>
    handle(connId, { command: "memo.move", seq: ++seq, id, parentId, afterId, topicId });
  const sort = (connId: string, by: "time" | "keyword", topicId: string | null = null) =>
    handle(connId, { command: "memo.sort", seq: ++seq, by, topicId });
  const unsort = (connId: string, topicId: string | null = null) => handle(connId, { command: "memo.unsort", seq: ++seq, topicId });
  const addTo = (connId: string, keyword: string, topicId: string | null) =>
    handle(connId, { command: "memo.add", seq: ++seq, keyword, body: "", topicId });
  /** 最後に届いた一覧を `[キーワード, 区切り]` の列にする */
  const placed = (connId: string) => lastItems(connId)?.map((i) => [i.keyword, i.topicId]);
  const released = (connId: string) =>
    sent.flatMap((s) => (s.connId === connId && s.msg.type === "memo.released" ? [s.msg.count] : []));
  const addChild = (connId: string, keyword: string, parentId: string) =>
    handle(connId, { command: "memo.add", seq: ++seq, keyword, body: "", parentId });
  const notices = (connId: string) =>
    sent.flatMap((s) => (s.connId === connId && s.msg.type === "memo.notice" ? [{ name: s.msg.name, action: s.msg.action }] : []));
  const unsortable = (connId: string): readonly (string | null)[] | undefined => {
    const frame = sent.filter((s) => s.connId === connId && s.msg.type === "memo").at(-1)?.msg;
    return frame?.type === "memo" ? frame.state.unsortable : undefined;
  };

  return {
    move,
    sort,
    unsort,
    addChild,
    notices,
    unsortable,
    setTopics,
    addTo,
    placed,
    released,
    topics,
    handle,
    join,
    store,
    handlers,
    edit,
    remove,
    restore,
    editing,
    outcomes,
    lastEditors,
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

    const expected = [{ id: "m-1", keyword: "認可", body: "1 行目 2 行目", at: WALL + 1234, by: "けん", parentId: null, topicId: null }];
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
    expect(visibleItems(h.memos.get(ROOM)!)).toHaveLength(MEMO_ADD_CAPACITY);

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
    expect(visibleItems(h.memos.get(ROOM)!)).toHaveLength(MEMO_ADD_CAPACITY);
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


/** 2 人が居て、あやが 3 件（m-1〜m-3）を足した状態 */
async function threeItems() {
  const h = await twoPeople();
  for (const [i, k] of ["a", "b", "c"].entries()) await h.add("c1", i, k);
  h.sent.length = 0;
  return h;
}

const ids = (h: Awaited<ReturnType<typeof threeItems>>, connId = "c2") => h.lastItems(connId)?.map((i) => i.id);

describe("直す", () => {
  it("Given 同じ 1 件を 2 人が直す / When 順に保存する / Then 後から保存した方が残り、時刻と書いた人は足した時のまま", async () => {
    const h = await threeItems();
    h.clock.advance(5_000);
    await h.edit("c1", "m-2", "先");
    await h.edit("c2", "m-2", "後", "中身");
    expect(h.lastItems("c1")?.[1]).toEqual({ id: "m-2", keyword: "後", body: "中身", at: WALL, by: "あや", parentId: null, topicId: null });
    expect(h.outcomes("c1")).toEqual(["saved"]);
    expect(h.outcomes("c2")).toEqual(["saved"]);
  });

  it("Given 字の変わらない保存 / When 送る / Then 成功を返し、一覧は配り直さない", async () => {
    const h = await threeItems();
    await h.edit("c2", "m-1", " a ");
    expect(h.outcomes("c2")).toEqual(["saved"]);
    expect(h.sent.filter((s) => s.msg.type === "memo")).toEqual([]);
  });

  it("Given 断る字と無い 1 件 / When 直す / Then 理由のコードを返し、一覧は変わらない", async () => {
    const h = await threeItems();
    await h.edit("c1", "m-1", "", "");
    await h.edit("c1", "m-9", "x");
    expect(h.outcomes("c1")).toEqual(["MEMO_EMPTY", "MEMO_GONE"]);
    expect(h.sent.filter((s) => s.msg.type !== "memo.ack")).toEqual([]);
  });

  it("Given 参加していない接続 / When 直す・消す・戻す / Then NOT_IN_ROOM の返事", async () => {
    const h = await threeItems();
    await h.edit("stranger", "m-1", "x");
    await h.remove("stranger", "m-1");
    await h.restore("stranger", "m-1");
    expect(h.outcomes("stranger")).toEqual(["NOT_IN_ROOM", "NOT_IN_ROOM", "NOT_IN_ROOM"]);
    expect(visibleItems(h.memos.get(ROOM)!)).toHaveLength(3);
  });
});

describe("消す・戻す", () => {
  it("Given 3 件 / When 片方が消し、その 1 件へもう片方が保存する / Then 一覧から消え、保存は MEMO_GONE", async () => {
    const h = await threeItems();
    await h.remove("c1", "m-2");
    await h.edit("c2", "m-2", "x");
    expect(h.outcomes("c1")).toEqual(["removed"]);
    expect(h.outcomes("c2")).toEqual(["MEMO_GONE"]);
    expect(ids(h)).toEqual(["m-1", "m-3"]);
  });

  it("Given 消した 1 件 / When 配られたものを読む / Then 消した中身も参加者 ID もどこにも無い", async () => {
    const h = await threeItems();
    await h.editing("c2", "m-1");
    await h.remove("c1", "m-2");
    const frames = h.sent.filter((s) => s.msg.type === "memo" || s.msg.type === "memo.editing").map((s) => s.msg);
    expect(frames.length).toBeGreaterThan(0);
    for (const frame of frames) {
      expect(JSON.stringify(frame)).not.toContain('"b"');
      expect(JSON.stringify(frame)).not.toContain("removed");
      for (const p of h.store.get(ROOM)!.participants) expect(JSON.stringify(frame)).not.toContain(p.id);
    }
  });

  it("Given 消した 1 件 / When 戻す / Then 同じ id・時刻・書いた人で元の位置に入り、戻した人に restored", async () => {
    const h = await threeItems();
    const before = visibleItems(h.memos.get(ROOM)!);
    h.clock.advance(1_000);
    await h.remove("c1", "m-2");
    await h.restore("c2", "m-2");
    expect(h.lastItems("c1")).toEqual(before);
    expect(h.outcomes("c2")).toEqual(["restored"]);
  });

  it("Given 消してから 60 秒（単調時計） / When 戻す / Then 過ぎたら MEMO_GONE。壁時計の進みは関係ない", async () => {
    const h = await threeItems();
    await h.remove("c1", "m-1");
    h.clock.advance(10 * REMOVED_TTL_MS);
    h.advance(REMOVED_TTL_MS);
    await h.restore("c1", "m-1");
    await h.remove("c1", "m-2");
    h.advance(REMOVED_TTL_MS + 1);
    await h.restore("c1", "m-2");
    expect(h.outcomes("c1")).toEqual(["removed", "restored", "removed", "MEMO_GONE"]);
    // 期限の過ぎた控えは、次の操作で捨てる
    expect(h.memos.get(ROOM)?.entries.filter((entry) => "removed" in entry)).toEqual([]);
  });

  it("Given 期限の過ぎた控え / When 編集中の知らせが来る / Then それでも捨てる", async () => {
    const h = await threeItems();
    await h.remove("c1", "m-1");
    h.advance(REMOVED_TTL_MS + 1);
    await h.editing("c2", "m-2");
    expect(h.memos.get(ROOM)?.entries.filter((entry) => "removed" in entry)).toEqual([]);
  });
});

describe("直す・消す・戻すの歯止め（足すのとは別の枠）", () => {
  it("Given 足す枠を使い切った人 / When 直す / Then 通る。直す枠を使い切ったら RATE_LIMITED だが、足せる", async () => {
    const h = await twoPeople();
    for (let i = 0; i < MEMO_ADD_CAPACITY; i += 1) await h.add("c1", i, "k");
    h.sent.length = 0;
    for (let i = 0; i < MEMO_CHANGE_CAPACITY; i += 1) await h.edit("c1", "m-1", `k${i}`);
    await h.edit("c1", "m-1", "x");
    await h.remove("c1", "m-2");
    await h.restore("c1", "m-2");
    expect(h.outcomes("c1")).toEqual([...Array(MEMO_CHANGE_CAPACITY).fill("saved"), "RATE_LIMITED", "RATE_LIMITED", "RATE_LIMITED"]);
    expect(visibleItems(h.memos.get(ROOM)!)).toHaveLength(MEMO_ADD_CAPACITY);
    h.advance(MEMO_ADD_REFILL_INTERVAL_MS);
    await h.add("c1", 999, "k");
    expect(h.outcomes("c1").at(-1)).toBe("added");
  });

  it("Given 断られる操作が続く / When その後に直す / Then 枠は減っていない", async () => {
    const h = await threeItems();
    for (let i = 0; i < MEMO_CHANGE_CAPACITY * 2; i += 1) await h.edit("c1", "m-9", "x");
    h.sent.length = 0;
    await h.edit("c1", "m-1", "x");
    expect(h.outcomes("c1")).toEqual(["saved"]);
  });

  it("Given 直し始めの知らせを続ける / When 枠を使い切る / Then それ以上は配らず、前の印は下ろす。終える知らせはいつも通る", async () => {
    const h = await threeItems();
    for (let i = 0; i < MEMO_CHANGE_CAPACITY; i += 1) await h.editing("c1", i % 2 === 0 ? "m-1" : "m-2");
    expect(h.lastEditors("c2")).toEqual([{ id: "m-2", name: "あや" }]);
    await h.editing("c1", "m-3");
    expect(h.lastEditors("c2")).toEqual([]);
    h.advance(MEMO_CHANGE_REFILL_INTERVAL_MS);
    await h.editing("c1", "m-3");
    await h.editing("c1", null);
    expect(h.lastEditors("c2")).toEqual([]);
    const count = h.sent.filter((s) => s.msg.type === "memo.editing").length;
    // 状態の変わらない知らせは配らない
    await h.editing("c1", null);
    expect(h.sent.filter((s) => s.msg.type === "memo.editing")).toHaveLength(count);
  });
});

describe("編集中の知らせ", () => {
  it("Given 2 人 / When 片方が直し始める / Then 相手には id と表示名が届き、本人には自分の分が届かない", async () => {
    const h = await threeItems();
    await h.editing("c1", "m-2");
    expect(h.lastEditors("c2")).toEqual([{ id: "m-2", name: "あや" }]);
    expect(h.lastEditors("c1")).toEqual([]);
    expect(h.sent.filter((s) => s.msg.type === "memo")).toEqual([]);
  });

  it("Given 同じ表示名の 2 人 / When 2 人とも直し始める / Then それぞれに相手の分だけが届く", async () => {
    const h = setup();
    await h.join("c1", "あや");
    await h.join("c2", "あや");
    await h.add("c1", 1, "a");
    await h.add("c1", 2, "b");
    await h.editing("c1", "m-1");
    await h.editing("c2", "m-2");
    expect(h.lastEditors("c1")?.map((e) => e.id)).toEqual(["m-2"]);
    expect(h.lastEditors("c2")?.map((e) => e.id)).toEqual(["m-1"]);
  });

  it("Given 直している人 / When 別の 1 件へ移る・後から人が入る / Then 印は 1 人 1 つで、入った人にも届く", async () => {
    const h = await threeItems();
    await h.editing("c1", "m-1");
    await h.editing("c1", "m-3");
    expect(h.lastEditors("c2")).toEqual([{ id: "m-3", name: "あや" }]);
    await h.handle("c3", { command: "room.join", code: ROOM, displayName: "みお" });
    expect(h.lastEditors("c3")).toEqual([{ id: "m-3", name: "あや" }]);
  });

  it("Given 直している人 / When 保存する / Then 印が下りる", async () => {
    const h = await threeItems();
    await h.editing("c1", "m-1");
    await h.edit("c1", "m-1", "x");
    expect(h.lastEditors("c2")).toEqual([]);
  });

  it("Given 2 人が同じ 1 件を直している / When 片方が保存する / Then 相手の印は残る。消すと全員の印が下りる", async () => {
    const h = await threeItems();
    await h.editing("c1", "m-1");
    await h.editing("c2", "m-1");
    await h.edit("c1", "m-1", "x");
    expect(h.lastEditors("c1")).toEqual([{ id: "m-1", name: "けん" }]);
    await h.editing("c1", "m-1");
    await h.remove("c1", "m-1");
    expect(h.lastEditors("c1")).toEqual([]);
    expect(h.lastEditors("c2")).toEqual([]);
  });

  it("Given 無い 1 件・参加していない接続 / When 知らせる / Then 印は付かない", async () => {
    const h = await threeItems();
    await h.editing("c1", "m-9");
    expect(h.sent).toEqual([]);
    await h.editing("stranger", "m-1");
    expect(h.sent.map((s) => (s.msg.type === "error" ? s.msg.code : s.msg.type))).toEqual(["NOT_IN_ROOM"]);
  });

  it("Given 直している接続 / When 名簿からその接続が消えて配られる / Then 印が下りる。接続が残っていれば下りない", async () => {
    const h = await threeItems();
    await h.editing("c1", "m-1");
    h.handlers.rosterChanged(ROOM);
    expect(h.lastEditors("c2")).toEqual([{ id: "m-1", name: "あや" }]);
    const room = h.store.get(ROOM)!;
    h.store.put({
      ...room,
      participants: room.participants.map((p) => (p.displayName === "あや" ? { ...p, connections: new Map() } : p)),
    });
    h.handlers.rosterChanged(ROOM);
    expect(h.lastEditors("c2")).toEqual([]);
  });
});

describe("編集中の印を下ろす条件と、配り直し", () => {
  /** 同じ参加者の 2 本目の接続を、名簿に足す */
  const secondConnection = (h: ReturnType<typeof setup>, name: string, connId: string) => {
    const room = h.store.get(ROOM)!;
    h.store.put({
      ...room,
      participants: room.participants.map((p) =>
        p.displayName === name ? { ...p, connections: new Map([...p.connections, [connId, "memo"]]) } : p,
      ),
    });
  };

  it("Given 直している接続と、同じ人の別の接続 / When 別の接続が「終えた」と知らせる / Then 印は下りない", async () => {
    const h = await threeItems();
    await h.editing("c1", "m-1");
    secondConnection(h, "あや", "c1b");
    await h.editing("c1b", null);
    h.handlers.rosterChanged(ROOM);
    await h.handle("c3", { command: "room.join", code: ROOM, displayName: "みお" });
    expect(h.lastEditors("c3")).toEqual([{ id: "m-1", name: "あや" }]);
  });

  it("Given 直している人 / When 表示名が変わって名簿が配られる / Then 新しい名前で印を配り直す", async () => {
    const h = await threeItems();
    await h.editing("c1", "m-1");
    const room = h.store.get(ROOM)!;
    h.store.put({
      ...room,
      participants: room.participants.map((p) => (p.displayName === "あや" ? { ...p, displayName: "あや子" } : p)),
    });
    h.handlers.rosterChanged(ROOM);
    expect(h.lastEditors("c2")).toEqual([{ id: "m-1", name: "あや子" }]);
  });
});

/** 親子を `-` で書いた、受け手の見ている並び */
const shape = (h: Awaited<ReturnType<typeof threeItems>>, connId = "c2") =>
  h.lastItems(connId)?.map((i) => `${i.parentId === null ? "" : "-"}${i.keyword}`);

describe("子を足す", () => {
  it("Given 3 件 / When 先頭の子として足す / Then 親の下に入り、返事の id は足した子のもの", async () => {
    const h = await threeItems();
    await h.addChild("c2", "x", "m-1");
    expect(shape(h)).toEqual(["a", "-x", "b", "c"]);
    const ack = h.sent.find((s) => s.connId === "c2" && s.msg.type === "memo.ack")?.msg;
    expect(ack).toMatchObject({ outcome: "added", id: "m-4" });
    // 足した知らせは一覧の差で分かるので、notice は送らない
    expect(h.notices("c1")).toEqual([]);
  });

  it("Given 消された親 / When 子として足す / Then MEMO_PARENT_GONE で、一覧は変わらない", async () => {
    const h = await threeItems();
    await h.remove("c1", "m-1");
    h.sent.length = 0;
    await h.addChild("c2", "x", "m-1");
    expect(h.outcomes("c2")).toEqual(["MEMO_PARENT_GONE"]);
    expect(h.sent.filter((s) => s.msg.type !== "memo.ack")).toEqual([]);
  });

  it("Given 子のある親を消した / When 配られた一覧を読む / Then 子は親なしで届き、戻すと子に戻る", async () => {
    const h = await threeItems();
    await h.addChild("c1", "x", "m-1");
    await h.remove("c1", "m-1");
    expect(shape(h)).toEqual(["x", "b", "c"]);
    await h.restore("c1", "m-1");
    expect(shape(h)).toEqual(["a", "-x", "b", "c"]);
  });
});

describe("動かす", () => {
  it("Given 2 人 / When 片方が動かす / Then 全員に同じ一覧、ほかの人には「だれが動かした」、本人には返事だけ", async () => {
    const h = await threeItems();
    await h.move("c1", "m-3", null, null);
    expect(shape(h, "c1")).toEqual(["c", "a", "b"]);
    expect(shape(h, "c2")).toEqual(["c", "a", "b"]);
    expect(h.outcomes("c1")).toEqual(["moved"]);
    expect(h.notices("c2")).toEqual([{ name: "あや", action: "move" }]);
    expect(h.notices("c1")).toEqual([]);
    // 知らせは一覧の後（受けた時には、一覧が替わっている）
    expect(h.sent.filter((s) => s.connId === "c2").map((s) => s.msg.type)).toEqual(["memo", "memo.notice"]);
  });

  it("Given 知らせ / When 中身を読む / Then 参加者 ID を含まない", async () => {
    const h = await threeItems();
    await h.move("c1", "m-3", null, null);
    const frame = JSON.stringify(h.sent.find((s) => s.msg.type === "memo.notice")?.msg);
    for (const p of h.store.get(ROOM)!.participants) expect(frame).not.toContain(p.id);
  });

  it("Given 何も変わらない移動 / When 送る / Then 返事だけで、配らず知らせない", async () => {
    const h = await threeItems();
    await h.move("c1", "m-2", null, "m-1");
    expect(h.outcomes("c1")).toEqual(["moved"]);
    expect(h.sent.filter((s) => s.msg.type !== "memo.ack")).toEqual([]);
  });

  it("Given 2 人が同時に別の 1 件を動かす / When 受けた順に当てる / Then 両方が反映されて同じ並び", async () => {
    const h = await threeItems();
    await h.move("c1", "m-3", null, null);
    await h.move("c2", "m-1", null, "m-2");
    expect(shape(h, "c1")).toEqual(["c", "b", "a"]);
    expect(shape(h, "c2")).toEqual(["c", "b", "a"]);
  });

  it("Given 後ろに指した 1 件が消された古い画面 / When 動かす / Then MEMO_GONE で、別の 1 件は動かない", async () => {
    const h = await threeItems();
    await h.remove("c1", "m-2");
    h.sent.length = 0;
    await h.move("c2", "m-1", null, "m-2");
    await h.move("c2", "m-2", null, null);
    expect(h.outcomes("c2")).toEqual(["MEMO_GONE", "MEMO_GONE"]);
    expect(h.sent.filter((s) => s.msg.type !== "memo.ack")).toEqual([]);
    expect(visibleItems(h.memos.get(ROOM)!).map((i) => i.id)).toEqual(["m-1", "m-3"]);
  });

  it("Given 親にしようとした 1 件が子になっていた / When 子にする / Then MEMO_NESTING", async () => {
    const h = await threeItems();
    await h.move("c1", "m-2", "m-1", null);
    h.sent.length = 0;
    await h.move("c2", "m-3", "m-2", null);
    expect(h.outcomes("c2")).toEqual(["MEMO_NESTING"]);
    expect(h.sent.filter((s) => s.msg.type !== "memo.ack")).toEqual([]);
  });
});

describe("並べ直す・直前の並びに戻す", () => {
  it("Given 2 人 / When 片方がキーワードの順にして戻す / Then 並びと戻せるかが全員に届き、ほかの人に知らせる", async () => {
    const h = await threeItems();
    await h.move("c1", "m-3", null, null);
    h.sent.length = 0;
    await h.sort("c1", "keyword");
    expect(shape(h)).toEqual(["a", "b", "c"]);
    expect(h.unsortable("c2")).toEqual([null]);
    await h.unsort("c2");
    expect(shape(h, "c1")).toEqual(["c", "a", "b"]);
    expect(h.unsortable("c1")).toEqual([]);
    expect(h.outcomes("c1")).toEqual(["sorted"]);
    expect(h.outcomes("c2")).toEqual(["unsorted"]);
    expect(h.notices("c2")).toEqual([{ name: "あや", action: "keyword" }]);
    expect(h.notices("c1")).toEqual([{ name: "けん", action: "unsort" }]);
  });

  it("Given 話題の区切り / When 並べ直して戻す / Then 知らせはその区切りを持つ", async () => {
    const h = await twoPeople();
    h.setTopics("t-1");
    await h.addTo("c1", "b", "t-1");
    h.advance(MEMO_ADD_REFILL_INTERVAL_MS);
    await h.addTo("c1", "a", "t-1");
    h.sent.length = 0;
    await h.sort("c1", "keyword", "t-1");
    await h.unsort("c1", "t-1");
    const topicIds = h.sent.flatMap((s) => (s.msg.type === "memo.notice" ? [s.msg.topicId] : []));
    expect(topicIds).toEqual(["t-1", "t-1"]);
  });

  it("Given もう並んでいる・戻すものが無い / When 送る / Then 返事だけで知らせない", async () => {
    const h = await threeItems();
    await h.sort("c1", "time");
    await h.unsort("c1");
    expect(h.outcomes("c1")).toEqual(["unchanged", "unchanged"]);
    expect(h.sent.filter((s) => s.msg.type !== "memo.ack")).toEqual([]);
  });

  it("Given 数字・かな・キーワードなし（Bun の照合） / When キーワードの順 / Then memo-core の試験（Node）と同じ順", async () => {
    const h = await twoPeople();
    for (const [i, k] of ["", "かき", "10番", "アオ", "", "2番", "apple", "あお"].entries()) {
      h.advance(MEMO_ADD_REFILL_INTERVAL_MS);
      await h.add("c1", i, k, `b${i}`);
    }
    await h.sort("c1", "keyword");
    expect(h.lastItems("c2")?.map((i) => (i.keyword === "" ? i.body : i.keyword))).toEqual([
      "2番", "10番", "apple", "アオ", "あお", "かき", "b0", "b4",
    ]);
  });

  it("Given 参加していない接続 / When 動かす・並べ直す・戻す / Then NOT_IN_ROOM の返事", async () => {
    const h = await threeItems();
    await h.move("stranger", "m-1", null, null);
    await h.sort("stranger", "time");
    await h.unsort("stranger");
    expect(h.outcomes("stranger")).toEqual(["NOT_IN_ROOM", "NOT_IN_ROOM", "NOT_IN_ROOM"]);
  });

  it("Given 直すの枠を使い切った人 / When 動かす・並べ直す・戻す / Then RATE_LIMITED。足せる", async () => {
    const h = await threeItems();
    for (let i = 0; i < MEMO_CHANGE_CAPACITY; i += 1) await h.edit("c1", "m-1", `k${i}`);
    h.sent.length = 0;
    await h.move("c1", "m-3", null, null);
    await h.sort("c1", "keyword");
    await h.unsort("c1");
    expect(h.outcomes("c1")).toEqual(["RATE_LIMITED", "RATE_LIMITED", "RATE_LIMITED"]);
    expect(h.sent.filter((s) => s.msg.type !== "memo.ack")).toEqual([]);
    await h.add("c1", 99, "k");
    expect(h.outcomes("c1").at(-1)).toBe("added");
  });
});

describe("並びが変わらない戻す", () => {
  it("Given 控えはあるが並びは同じ / When 戻す / Then unchanged を返して知らせず、戻せない状態を配る", async () => {
    const h = await threeItems();
    await h.move("c1", "m-3", null, null);
    await h.sort("c1", "time");
    await h.move("c1", "m-3", null, null);
    // 手で並べ直したので控えは古い。もう一度並べて、戻す前の順へ手で寄せる
    await h.sort("c1", "time");
    await h.move("c1", "m-3", null, null);
    const before = shape(h, "c1");
    h.sent.length = 0;
    await h.unsort("c2");
    expect(shape(h, "c1")).toEqual(before);
    expect(h.outcomes("c2")).toEqual(["unchanged"]);
    expect(h.notices("c1")).toEqual([]);
    expect(h.unsortable("c1")).toEqual([]);
  });
});

describe("お題の話題ごとの区切り", () => {
  const withTopics = async () => {
    const h = await twoPeople();
    h.setTopics("t-1", "t-2");
    return h;
  };

  it("Given 一覧にある話題とない話題 / When 指して足す / Then ある話題はそのまま、ない話題はルーム全体（断らない）", async () => {
    const h = await withTopics();
    await h.addTo("c1", "a", "t-1");
    await h.addTo("c1", "b", "t-9");
    await h.add("c1", 3, "c");
    expect(h.placed("c2")).toEqual([["a", "t-1"], ["b", null], ["c", null]]);
    expect(h.outcomes("c1")).toEqual(["added", "added", "added"]);
  });

  it("Given お題に一度も触れていないルーム / When 話題を指して足す / Then ルーム全体", async () => {
    const h = await twoPeople();
    await h.addTo("c1", "a", "t-1");
    expect(h.placed("c2")).toEqual([["a", null]]);
  });

  it("Given ない話題 / When 指して動かす・並べ直す / Then 何も変えない（移すのは断り、並べ直しは unchanged）", async () => {
    const h = await withTopics();
    await h.addTo("c1", "b", null);
    await h.addTo("c1", "a", null);
    await h.addTo("c1", "x", "t-1");
    h.sent.length = 0;
    await h.move("c1", "m-3", null, null, "t-9");
    await h.sort("c1", "keyword", "t-9");
    expect(h.outcomes("c1")).toEqual(["MEMO_GONE", "unchanged"]);
    expect(h.sent.filter((s) => s.msg.type !== "memo.ack")).toEqual([]);
  });

  it("Given ない話題 / When その区切りを戻す / Then 何も変えない（ルーム全体の控えを使わない）", async () => {
    const h = await withTopics();
    await h.addTo("c1", "b", null);
    await h.addTo("c1", "a", null);
    await h.sort("c1", "keyword");
    h.sent.length = 0;
    await h.unsort("c1", "t-9");
    expect(h.outcomes("c1")).toEqual(["unchanged"]);
    expect(h.sent.filter((s) => s.msg.type === "memo")).toEqual([]);
  });

  it("Given 2 つの区切り / When 片方を並べ直して戻す / Then もう片方の順は変わらない", async () => {
    const h = await withTopics();
    for (const [k, t] of [["d", "t-1"], ["z", "t-2"], ["c", "t-1"], ["y", "t-2"]] as const) await h.addTo("c1", k, t);
    await h.sort("c1", "keyword", "t-1");
    expect(h.placed("c2")).toEqual([["c", "t-1"], ["z", "t-2"], ["d", "t-1"], ["y", "t-2"]]);
    expect(h.unsortable("c2")).toEqual(["t-1"]);
    await h.unsort("c1", "t-1");
    expect(h.placed("c2")).toEqual([["d", "t-1"], ["z", "t-2"], ["c", "t-1"], ["y", "t-2"]]);
  });

  it("Given 話題のメモ（消した控えも） / When 一覧から話題が消える / Then ルーム全体の末尾へ移して配り、件数を知らせる", async () => {
    const h = await withTopics();
    for (const [k, t] of [["a", "t-1"], ["b", null], ["c", "t-2"], ["d", "t-1"], ["e", "t-1"]] as const) await h.addTo("c1", k, t);
    await h.remove("c1", "m-5");
    h.sent.length = 0;
    h.setTopics("t-2");
    h.handlers.topicsChanged(ROOM);
    expect(h.placed("c2")).toEqual([["b", null], ["c", "t-2"], ["a", null], ["d", null]]);
    expect(h.released("c1")).toEqual([2]);
    expect(h.released("c2")).toEqual([2]);
    // 一覧の後に知らせる
    expect(h.sent.filter((s) => s.connId === "c2").map((s) => s.msg.type)).toEqual(["memo", "memo.released"]);
    await h.restore("c1", "m-5");
    expect(h.placed("c2")?.at(-1)).toEqual(["e", null]);
  });

  it("Given 消した控えだけの話題 / When 話題が消える / Then 配り直すが、件数の知らせは出さない", async () => {
    const h = await withTopics();
    await h.addTo("c1", "a", "t-1");
    await h.remove("c1", "m-1");
    h.sent.length = 0;
    h.setTopics();
    h.handlers.topicsChanged(ROOM);
    expect(h.released("c2")).toEqual([]);
  });

  it("Given メモに関わらない変化 / When 一覧が変わる / Then 何も配らない。メモを開いていないルームでも何もしない", async () => {
    const h = await withTopics();
    h.handlers.topicsChanged("ROOM-NONE");
    await h.addTo("c1", "a", "t-1");
    h.sent.length = 0;
    h.setTopics("t-1", "t-2", "t-3");
    h.handlers.topicsChanged(ROOM);
    expect(h.sent).toEqual([]);
  });

  it("Given お題のあるルーム / When メモに入る / Then お題を一覧より先に本人へ送る（後から開いても区切りが分かる）", async () => {
    const h = setup();
    h.setTopics("t-1");
    await h.handle("c1", { command: "room.join", code: ROOM, displayName: "あや" });
    const types = h.sent.filter((s) => s.connId === "c1").map((s) => s.msg.type as string);
    expect(types.indexOf("topic")).toBeGreaterThanOrEqual(0);
    expect(types.indexOf("topic")).toBeLessThan(types.indexOf("memo"));
  });
});
