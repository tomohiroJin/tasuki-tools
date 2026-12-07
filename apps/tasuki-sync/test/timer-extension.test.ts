/**
 * 時間切れのルール（時間を足す・交代を待つ）の同期サーバー側の振る舞い（#742）。
 *
 * 時計は差し替える（`FakeClock` と偽のタイマー）。本物の時間には頼らない。
 */

import { describe, it, expect, jest, beforeEach, afterEach } from "bun:test";
import { makeTestHandlers } from "./support/room-builder.js";
import { Scheduler } from "../src/application/schedule.js";
import { InMemoryRoomStore } from "../src/adapters/in-memory-room-store.js";
import { InMemoryTimerStore } from "../src/adapters/in-memory-timer-store.js";
import { FakeClock } from "../src/adapters/system-clock.js";
import type { ExtensionPolicy, SessionConfig } from "@tasuki/timer-core";
import { SpyBroadcaster } from "./support/spy-broadcaster.js";
import { roomViewOf, participantIdOfConn } from "./support/room-view.js";
import { FakeCodeGen } from "./support/fake-code-gen.js";

const START_MS = 1_000_000;
const policy = (kind: ExtensionPolicy["kind"], minutes = 1, perTurn = 1): ExtensionPolicy => ({ kind, minutes, perTurn });

describe("時間切れのルール（同期サーバー）", () => {
  let store: InMemoryRoomStore;
  let timers: InMemoryTimerStore;
  let clock: FakeClock;
  let broadcaster: SpyBroadcaster;
  let scheduler: Scheduler;
  let handlers: ReturnType<typeof makeTestHandlers>;

  beforeEach(() => {
    jest.useFakeTimers();
    store = new InMemoryRoomStore();
    timers = new InMemoryTimerStore();
    clock = new FakeClock(START_MS);
    broadcaster = new SpyBroadcaster();
    scheduler = new Scheduler(clock);
    handlers = makeTestHandlers({ store, timers, clock, broadcaster, codeGen: new FakeCodeGen(), scheduler });
  });

  afterEach(() => {
    scheduler.clearAll();
    jest.useRealTimers();
  });

  /** 時計と偽のタイマーを同じだけ進める（自己補正のスケジューラは毎刻み時計を読む） */
  const advance = (ms: number): void => {
    let remaining = ms;
    while (remaining > 0) {
      const step = Math.min(100, remaining);
      clock.advance(step);
      jest.advanceTimersByTime(step);
      remaining -= step;
    }
  };

  /** Alice（host-conn）と Bob（bob-conn）が輪に並んだルームを作り、開始する */
  async function startRoom(config: SessionConfig): Promise<string> {
    const create = await handlers.handleCommand("host-conn", { command: "room.create", displayName: "Alice", config });
    if (!create.isOk()) throw new Error("create failed");
    const code = store.list().at(-1)!.code;
    const join = await handlers.handleCommand("bob-conn", { command: "room.join", code, displayName: "Bob" });
    if (!join.isOk()) throw new Error("join failed");
    const add = await handlers.handleCommand("bob-conn", { command: "member.add", participantId: participantIdOfConn(store, "bob-conn") });
    if (!add.isOk()) throw new Error("member.add failed");
    const phase = await handlers.handleCommand("host-conn", { command: "phase.set", phase: "session" });
    if (!phase.isOk()) throw new Error("phase.set failed");
    const start = await handlers.handleCommand("host-conn", { command: "session.act", action: "START" });
    if (!start.isOk()) throw new Error("START failed");
    return code;
  }
  const alice = () => participantIdOfConn(store, "host-conn");
  const bob = () => participantIdOfConn(store, "bob-conn");
  const currentIndex = (code: string) => roomViewOf(store, timers, code).session.currentIndex;

  it("Given 交代を待つ / When 持ち時間が過ぎる / Then 自動で交代せず、過ぎた時間だけが増える", async () => {
    const code = await startRoom({ intervalMinutes: 5, extension: policy("wait") });

    advance(300_000 + 30_000);

    expect(currentIndex(code)).toBe(0);
    expect(timers.get(code)!.session.totalSwitches).toBe(0);
    expect(timers.get(code)!.clock.running).toBe(true);
  });

  it("Given 自由に足す / When 持ち時間が過ぎる / Then 自動で交代する（予約は今までどおり）", async () => {
    const code = await startRoom({ intervalMinutes: 5, extension: policy("free") });

    advance(300_000 + 1_000);

    expect(currentIndex(code)).toBe(1);
  });

  it("Given 方針の無い設定（古い画面が作ったルーム） / When 持ち時間が過ぎる / Then 自由に足す扱いで自動交代する", async () => {
    const code = await startRoom({ intervalMinutes: 5 });

    advance(300_000 + 1_000);

    expect(currentIndex(code)).toBe(1);
  });

  it("Given 時間を足した / When 元の時間切れの時刻を過ぎる / Then 交代せず、延びた残りで予約し直されている", async () => {
    const code = await startRoom({ intervalMinutes: 5, extension: policy("free") });
    advance(250_000);

    const extended = await handlers.handleCommand("host-conn", { command: "session.extend", driverId: alice() });
    expect(extended.isOk()).toBe(true);
    advance(50_000 + 5_000); // 元なら 300 秒で交代する時刻を過ぎる
    expect(currentIndex(code)).toBe(0);
    advance(60_000); // 延びた時刻（360 秒）を過ぎる
    expect(currentIndex(code)).toBe(1);
  });

  it("Given 時間を足した / When 全員の snapshot を見る / Then 残りが全員同じだけ延びる", async () => {
    const code = await startRoom({ intervalMinutes: 5, extension: policy("limited", 2, 2) });
    advance(250_000);

    await handlers.handleCommand("host-conn", { command: "session.extend", driverId: alice() });

    const room = roomViewOf(store, timers, code);
    expect(room.clock.secondsLeftAtAnchor).toBeCloseTo(50 + 120, 6);
  });

  it("Given 交代を待つで運転者が不在 / When 不在の繰り上げが働く / Then 交代する", async () => {
    const code = await startRoom({ intervalMinutes: 5, extension: policy("wait") });
    advance(300_000 + 10_000);
    expect(currentIndex(code)).toBe(0);

    handlers.advanceForAbsence(code);

    expect(currentIndex(code)).toBe(1);
  });

  it("Given 交代を待つで過ぎている / When 運転中の人を外す / Then 次の運転者は満タンで始まり、予約は入らない", async () => {
    const code = await startRoom({ intervalMinutes: 5, extension: policy("wait") });
    advance(300_000 + 60_000);

    const removed = await handlers.handleCommand("host-conn", { command: "member.remove", index: 0 });
    expect(removed.isOk()).toBe(true);

    const room = roomViewOf(store, timers, code);
    expect(room.session.rotation.length).toBe(1);
    expect(room.clock.secondsLeftAtAnchor).toBe(300);
    expect(room.clock.overtimeSecondsAtAnchor).toBeUndefined();
    advance(10_000);
    expect(timers.get(code)!.clock.running).toBe(true);
  });

  it("Given 足さない / When 時間リセットを送る / Then RestartNotAllowed で断られ、状態は変わらない", async () => {
    const code = await startRoom({ intervalMinutes: 5, extension: policy("forbid") });
    advance(100_000);
    const before = timers.get(code)!;

    const result = await handlers.handleCommand("host-conn", { command: "session.act", action: "RESTART" });

    expect(result.isErr() && result.error).toBe("RestartNotAllowed");
    expect(timers.get(code)!.clock).toEqual(before.clock);
    expect(broadcaster.hasErrorCode("host-conn", "RestartNotAllowed")).toBe(true);
  });

  it("Given 足さない / When 時間を足す / Then ExtensionNotAllowed", async () => {
    await startRoom({ intervalMinutes: 5, extension: policy("forbid") });

    const result = await handlers.handleCommand("host-conn", { command: "session.extend", driverId: alice() });

    expect(result.isErr() && result.error).toBe("ExtensionNotAllowed");
  });

  it("Given 回数を決めて足す（1 回） / When 2 回足す / Then 2 回目は ExtensionLimitReached", async () => {
    await startRoom({ intervalMinutes: 5, extension: policy("limited", 1, 1) });
    advance(250_000);

    const first = await handlers.handleCommand("host-conn", { command: "session.extend", driverId: alice() });
    const second = await handlers.handleCommand("bob-conn", { command: "session.extend", driverId: alice() });

    expect(first.isOk()).toBe(true);
    expect(second.isErr() && second.error).toBe("ExtensionLimitReached");
  });

  it("Given 番が変わったあと / When 前の運転者を指して足す / Then ExtensionTurnChanged で、次の人の番は延びない", async () => {
    const code = await startRoom({ intervalMinutes: 5, extension: policy("free") });
    advance(300_000 + 1_000); // 時間切れの交代で Bob の番になる
    const before = timers.get(code)!.clock;

    const result = await handlers.handleCommand("host-conn", { command: "session.extend", driverId: alice() });

    expect(result.isErr() && result.error).toBe("ExtensionTurnChanged");
    expect(timers.get(code)!.clock).toEqual(before);
    expect(currentIndex(code)).toBe(1);
    expect(bob()).toBeTruthy();
  });

  it("Given 経過時間の休憩の条件を満たす直前 / When 時間を足す / Then 休憩に入らない", async () => {
    const code = await startRoom({
      intervalMinutes: 5,
      extension: policy("free"),
      break: { trigger: "elapsed", every: 30, mode: "auto" },
    });
    // タイマーを発火させず時計だけを進める（稼働の累計は交代・停止で確定する値なので、足しても変わらない）
    clock.advance(31 * 60_000);

    const extended = await handlers.handleCommand("host-conn", { command: "session.extend", driverId: alice() });

    expect(extended.isOk()).toBe(true);
    expect(roomViewOf(store, timers, code).onBreak).toBe(false);
    expect(timers.get(code)!.session.break.since).toBeNull();
    // 対照: 交代の切れ目では同じ状態で休憩に入る（この条件が成り立っていたことの確認）
    await handlers.handleCommand("host-conn", { command: "session.act", action: "SWITCH" });
    expect(roomViewOf(store, timers, code).onBreak).toBe(true);
  });
});

describe("時間切れのルール: 完成記録（同期サーバー）", () => {
  it("Given 足してから完成した / When 記録を見る / Then 方針・席ごとの回数・合計が記録に入る", async () => {
    const store = new InMemoryRoomStore();
    const timers = new InMemoryTimerStore();
    const clock = new FakeClock(START_MS);
    const handlers = makeTestHandlers({ store, timers, clock, broadcaster: new SpyBroadcaster(), codeGen: new FakeCodeGen() });
    const created = await handlers.handleCommand("host-conn", {
      command: "room.create",
      displayName: "Alice",
      config: { intervalMinutes: 5, extension: policy("limited", 2, 2) },
    });
    if (!created.isOk()) throw new Error("create failed");
    const code = store.list().at(-1)!.code;
    await handlers.handleCommand("host-conn", { command: "phase.set", phase: "session" });
    await handlers.handleCommand("host-conn", { command: "session.act", action: "START" });
    clock.advance(250_000);
    const extended = await handlers.handleCommand("host-conn", {
      command: "session.extend",
      driverId: participantIdOfConn(store, "host-conn"),
    });
    expect(extended.isOk()).toBe(true);

    await handlers.handleCommand("host-conn", { command: "session.complete" });

    const record = roomViewOf(store, timers, code).sessionRecords[0]!;
    expect(record.extension).toEqual({
      policy: policy("limited", 2, 2),
      counts: [1],
      totalCount: 1,
      totalSeconds: 120,
      overtimeSeconds: 0,
    });
  });

  it("Given 足していない完成 / When 記録を見る / Then 合計 0 の extension が載る", async () => {
    const store = new InMemoryRoomStore();
    const timers = new InMemoryTimerStore();
    const handlers = makeTestHandlers({
      store,
      timers,
      clock: new FakeClock(START_MS),
      broadcaster: new SpyBroadcaster(),
      codeGen: new FakeCodeGen(),
    });
    await handlers.handleCommand("host-conn", { command: "room.create", displayName: "Alice" });
    const code = store.list().at(-1)!.code;
    await handlers.handleCommand("host-conn", { command: "phase.set", phase: "session" });
    await handlers.handleCommand("host-conn", { command: "session.act", action: "START" });

    await handlers.handleCommand("host-conn", { command: "session.complete" });

    expect(roomViewOf(store, timers, code).sessionRecords[0]!.extension).toMatchObject({
      policy: { kind: "free", minutes: 1, perTurn: 1 },
      counts: [0],
      totalCount: 0,
      totalSeconds: 0,
    });
  });
});
