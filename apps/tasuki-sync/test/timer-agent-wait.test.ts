/**
 * エージェント待ち（#938）の同期サーバー側の振る舞い。
 *
 * 時計は差し替える（`FakeClock` と偽のタイマー）。本物の時間には頼らない。
 */

import { describe, it, expect, jest, beforeEach, afterEach } from "bun:test";
import { makeTestHandlers } from "./support/room-builder.js";
import { Scheduler } from "../src/application/schedule.js";
import { InMemoryRoomStore } from "../src/adapters/in-memory-room-store.js";
import { InMemoryTimerStore } from "../src/adapters/in-memory-timer-store.js";
import { FakeClock } from "../src/adapters/system-clock.js";
import { SpyBroadcaster } from "./support/spy-broadcaster.js";
import { roomViewOf, participantIdOfConn } from "./support/room-view.js";
import { FakeCodeGen } from "./support/fake-code-gen.js";

const START_MS = 1_000_000;

describe("エージェント待ち（同期サーバー）", () => {
  let store: InMemoryRoomStore;
  let timers: InMemoryTimerStore;
  let clock: FakeClock;
  let scheduler: Scheduler;
  let handlers: ReturnType<typeof makeTestHandlers>;

  beforeEach(() => {
    jest.useFakeTimers();
    store = new InMemoryRoomStore();
    timers = new InMemoryTimerStore();
    clock = new FakeClock(START_MS);
    scheduler = new Scheduler(clock);
    handlers = makeTestHandlers({ store, timers, clock, broadcaster: new SpyBroadcaster(), codeGen: new FakeCodeGen(), scheduler });
  });

  afterEach(() => {
    scheduler.clearAll();
    jest.useRealTimers();
  });

  /** 時計と偽のタイマーを同じだけ進める */
  const advance = (ms: number): void => {
    let remaining = ms;
    while (remaining > 0) {
      const step = Math.min(100, remaining);
      clock.advance(step);
      jest.advanceTimersByTime(step);
      remaining -= step;
    }
  };

  const send = async (conn: string, command: Parameters<typeof handlers.handleCommand>[1]) => {
    const r = await handlers.handleCommand(conn, command);
    return r.isOk() ? "ok" : r.error;
  };

  /** Alice（host-conn）と Bob（bob-conn）が輪に並んだルームを作る（開始前） */
  async function lobby(): Promise<string> {
    await send("host-conn", { command: "room.create", displayName: "Alice", config: { intervalMinutes: 5 } });
    const code = store.list().at(-1)!.code;
    await send("bob-conn", { command: "room.join", code, displayName: "Bob" });
    await send("bob-conn", { command: "member.add", participantId: participantIdOfConn(store, "bob-conn") });
    return code;
  }

  async function running(): Promise<string> {
    const code = await lobby();
    await send("host-conn", { command: "phase.set", phase: "session" });
    expect(await send("host-conn", { command: "session.act", action: "START" })).toBe("ok");
    return code;
  }

  const view = (code: string) => roomViewOf(store, timers, code);

  it("Given ロビー / When 待ちの開始・終了 / Then NOT_IN_SESSION で拒む", async () => {
    await lobby();
    expect(await send("host-conn", { command: "agentWait.start" })).toBe("NOT_IN_SESSION");
    expect(await send("host-conn", { command: "agentWait.end" })).toBe("NOT_IN_SESSION");
  });

  it("Given 走行中 / When 待ちに入る / Then 持ち時間を過ぎても交代せず、snapshot に待ちが載る", async () => {
    const code = await running();
    advance(60_000);
    expect(await send("bob-conn", { command: "agentWait.start" })).toBe("ok");

    advance(600_000);

    expect(view(code).session.agentWait).toEqual({ since: START_MS + 60_000, count: 0, totalMs: 0 });
    expect(view(code).session.totalSwitches).toBe(0);
    expect(view(code).clock.running).toBe(false);
  });

  it("Given 待ちの間 / When 終える / Then 残りの続きで自動交代が予約し直される", async () => {
    const code = await running();
    advance(60_000);
    await send("host-conn", { command: "agentWait.start" });
    advance(600_000);
    expect(await send("host-conn", { command: "agentWait.end" })).toBe("ok");

    advance(239_000);
    expect(view(code).session.totalSwitches).toBe(0);
    advance(2_000);

    expect(view(code).session.totalSwitches).toBe(1);
    expect(view(code).session.agentWait).toEqual({ since: null, count: 1, totalMs: 600_000 });
  });

  it("Given 待ちの間に運転者が番を外れた / When 終える / Then 次の人へ繰り上げる", async () => {
    const code = await running();
    await send("host-conn", { command: "agentWait.start" });
    await send("host-conn", { command: "driver.skip", participantId: participantIdOfConn(store, "host-conn") });
    expect(view(code).session.currentIndex).toBe(0);

    await send("bob-conn", { command: "agentWait.end" });

    expect(view(code).session.currentIndex).toBe(1);
  });

  it("Given 待ってから終えた会 / When 完成 / Then 記録に回数と合計が残る", async () => {
    const code = await running();
    await send("host-conn", { command: "agentWait.start" });
    advance(90_000);
    await send("host-conn", { command: "session.complete" });

    expect(view(code).sessionRecords.at(-1)?.agentWait).toEqual({ count: 1, totalSeconds: 90 });
  });
});
