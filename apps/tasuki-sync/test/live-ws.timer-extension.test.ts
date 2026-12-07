/**
 * 実 WS 越しの「時間を足す」（#742）。session.extend が全員の snapshot の残りを延ばす。
 */

import { describe, it, expect, afterEach } from "bun:test";
import { startLiveSyncServer, createRoom, joinRoom, addToRotation, type LiveSyncServer } from "./support/live-sync-server.js";

let server: LiveSyncServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

describe("実 WS 越しの時間切れのルール", () => {
  it("room.create の extension が全員の snapshot に載り、session.extend で全員の残りが同じだけ延びる", async () => {
    // Given
    server = startLiveSyncServer();
    const host = await server.connect("host");
    const guest = await server.connect("guest");
    const created = await createRoom(host, "ホスト", {
      config: { intervalMinutes: 5, extension: { kind: "limited", minutes: 2, perTurn: 1 } },
    });
    const joined = await joinRoom(guest, created.code, "ゲスト");
    await addToRotation(guest, joined.participantId);
    host.send({ command: "phase.set", phase: "session" });
    await host.take("snapshot", (m) => m.room.phase === "session");
    host.send({ command: "session.act", action: "START" });
    const started = await guest.take("snapshot", (m) => m.room.clock.running);
    expect(started.room.config.extension).toEqual({ kind: "limited", minutes: 2, perTurn: 1 });
    expect(started.room.session.extension).toEqual({ usedThisTurn: 0, secondsThisTurn: 0, totalCount: 0, totalSeconds: 0 });
    const before = started.room.clock.secondsLeftAtAnchor;

    // When: ゲストが、いまの運転者（ホスト）の番に足す
    guest.send({ command: "session.extend", driverId: created.participantId });

    // Then: 全員の snapshot で、残りが 120 秒延び、回数が載る
    const hostSees = await host.take("snapshot", (m) => (m.room.session.extension?.usedThisTurn ?? 0) === 1);
    const guestSees = await guest.take("snapshot", (m) => (m.room.session.extension?.usedThisTurn ?? 0) === 1);
    for (const room of [hostSees.room, guestSees.room]) {
      expect(room.session.extension).toEqual({ usedThisTurn: 1, secondsThisTurn: 120, totalCount: 1, totalSeconds: 120 });
      expect(room.clock.secondsLeftAtAnchor).toBeGreaterThan(before + 100);
      expect(room.session.totalSwitches).toBe(0);
    }
  });

  it("足し切ったあとの session.extend は ExtensionLimitReached の error で返る", async () => {
    server = startLiveSyncServer();
    const host = await server.connect("host");
    const created = await createRoom(host, "ホスト", {
      config: { intervalMinutes: 5, extension: { kind: "limited", minutes: 1, perTurn: 1 } },
    });
    host.send({ command: "phase.set", phase: "session" });
    await host.take("snapshot", (m) => m.room.phase === "session");
    host.send({ command: "session.act", action: "START" });
    await host.take("snapshot", (m) => m.room.clock.running);
    host.send({ command: "session.extend", driverId: created.participantId });
    await host.take("snapshot", (m) => (m.room.session.extension?.usedThisTurn ?? 0) === 1);

    host.send({ command: "session.extend", driverId: created.participantId });

    const error = await host.take("error");
    expect(error.code).toBe("ExtensionLimitReached");
    expect(error.message).toBe("この番で足せる回数を使い切りました。");
  });
});
