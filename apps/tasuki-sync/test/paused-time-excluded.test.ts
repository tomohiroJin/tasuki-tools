/**
 * 一時停止・休憩で止まっていた時間は、完成記録の所要時間（`elapsedSeconds`）に混ざらない。
 *
 * `evolveDriverSwitched`（`packages/timer-core/src/evolve.ts`）は、時計が止まっていても `runningSince: now` を書き、
 * 次の交代で `now - runningSince` を稼働の累計へ足す。止まった時計に交代が 2 回届けば、止まっていた時間が混ざる。
 * いまはどの経路も止まった時計に交代を届けない（手動の交代・指名は decide が断り、自動交代・不在の繰り上げ・
 * driver.skip の繰り上げは時計が走っているときだけ動く。休憩中は時計が止まり、evolve も交代を無視する）。
 * この試験は、その振る舞いを同期サーバーの入口から固定する。
 */
import { describe, expect, it } from "bun:test";
import type { BreakPolicy } from "@tasuki/timer-core";
import { FakeClock } from "../src/adapters/system-clock.js";
import { FakeCodeGen } from "./support/fake-code-gen.js";
import { makeTestHandlers } from "./support/room-builder.js";
import { SpyBroadcaster } from "./support/spy-broadcaster.js";

describe("止まっていた時間は所要時間に混ざらない", () => {
  it("Given 一時停止中に手動の交代・指名・自動交代（不在の繰り上げ）・代理の追加・席を外すを試し、休憩もはさむ / When 完成にする / Then 所要時間は走っていた時間だけで、止まっている間の交代は起きない", async () => {
    const clock = new FakeClock(1_000_000);
    const broadcaster = new SpyBroadcaster();
    const handlers = makeTestHandlers({ clock, broadcaster, codeGen: new FakeCodeGen() });
    const host = "host-conn";
    // 休憩を取れるルーム（条件「なし」では break.start が断られる）。60 分ごとなので、この試験の稼働では自動の休憩は入らない
    const policy: BreakPolicy = { trigger: "elapsed", every: 60, mode: "auto" };
    const ok = async (connId: string, cmd: Parameters<typeof handlers.handleCommand>[1]) => {
      const r = await handlers.handleCommand(connId, cmd);
      if (!r.isOk()) throw new Error(`前提の ${cmd.command} に失敗した（${String(r.error)}）`);
    };
    await ok(host, { command: "room.create", displayName: "Host", config: { intervalMinutes: 5, break: policy } });
    const code = broadcaster.createdFor(host).code;
    const ids: Record<string, string> = { Host: broadcaster.createdFor(host).participantId };
    await ok("bob-conn", { command: "room.join", code, displayName: "Bob" });
    ids["Bob"] = broadcaster.joinedFor("bob-conn").participantId;
    await ok("bob-conn", { command: "member.add", participantId: ids["Bob"] });
    await ok(host, { command: "phase.set", phase: "session" });
    await ok(host, { command: "session.act", action: "START" });

    // 30 秒走ってから一時停止
    clock.advance(30_000);
    expect((await handlers.handleCommand(host, { command: "session.act", action: "PAUSE" })).isOk()).toBe(true);
    const before = broadcaster.latestSnapshot()!.session;

    // 一時停止中: 手動の交代と指名は断られる（decide の `!clock.running`）
    clock.advance(60_000);
    expect((await handlers.handleCommand(host, { command: "session.act", action: "SWITCH" })).isErr()).toBe(true);
    clock.advance(60_000);
    expect((await handlers.handleCommand(host, { command: "driver.assign", participantId: ids["Bob"]! })).isErr()).toBe(true);
    // 自動交代・不在の繰り上げ（同じ autoSwitch）は時計が止まっていれば何もしない
    clock.advance(60_000);
    handlers.advanceForAbsence(code);
    // 代理を足す・運転者が席を外す（繰り上げは走っているときだけ）
    clock.advance(60_000);
    expect((await handlers.handleCommand(host, { command: "participant.addProxy", displayName: "Dave", participantId: "proxy-dave" })).isOk()).toBe(true);
    clock.advance(60_000);
    expect((await handlers.handleCommand(host, { command: "driver.skip", participantId: ids["Host"]! })).isOk()).toBe(true);
    clock.advance(60_000);

    const paused = broadcaster.latestSnapshot()!.session;
    expect(paused.currentIndex).toBe(before.currentIndex);
    expect(paused.totalSwitches).toBe(before.totalSwitches);

    // 再開して 20 秒、休憩を 5 分、明けて 10 秒（明けの時点で席を外した運転者が繰り上がる）
    expect((await handlers.handleCommand(host, { command: "session.act", action: "RESUME" })).isOk()).toBe(true);
    clock.advance(20_000);
    expect((await handlers.handleCommand(host, { command: "break.start" })).isOk()).toBe(true);
    clock.advance(300_000);
    handlers.advanceForAbsence(code);
    expect((await handlers.handleCommand(host, { command: "break.end" })).isOk()).toBe(true);
    clock.advance(10_000);
    expect((await handlers.handleCommand(host, { command: "session.complete" })).isOk()).toBe(true);

    const record = broadcaster.latestSnapshot()!.sessionRecords[0];
    expect(record?.elapsedSeconds).toBe(30 + 20 + 10);
    // 交代は休憩明けの繰り上げの 1 回だけ（一時停止中・休憩中には起きていない）
    expect(record?.totalSwitches).toBe(before.totalSwitches + 1);
  });
});
