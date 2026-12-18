/**
 * 実 WS 越しの試験の補助が、壁時計の跳びで期限切れにならないこと。
 *
 * 手元の WSL では、壁時計（`Date.now`）が 30 秒ごとに約 1 秒戻って約 3.7 秒進む（2026-12-17 に 90 秒測って 3 回）。
 * 補助の待ち（`take`・`until`）が期限を壁時計で計ると、跳んだ瞬間に既定の 3 秒を使い切ったとみなし、
 * 返事が 10ms で届く場面でも落ちていた（`live-ws.rate-limit.test.ts` で起きた）。期限は単調時計で計る。
 *
 * ここでは待ちを始めた後の `Date.now` を 10 秒先へ跳ばして、待ちが返事を受け取れることを見る。
 */
import { describe, it, expect, afterEach, spyOn } from "bun:test";
import { startLiveSyncServer, type LiveSyncServer } from "./support/live-sync-server.js";

/** 壁時計が跳ぶ幅（既定の待ち 3 秒より大きく取る）。 */
const JUMP_MS = 10_000;

let server: LiveSyncServer | undefined;
let restoreClock: (() => void) | undefined;
afterEach(async () => {
  restoreClock?.();
  restoreClock = undefined;
  await server?.close();
  server = undefined;
});

/** これより後に呼ばれた `Date.now` を、最初の 1 回だけ本物で返し、2 回目から `JUMP_MS` 先へ跳ばす。 */
function jumpWallClockAfterFirstRead(): void {
  const realNow = Date.now.bind(Date);
  let reads = 0;
  const spy = spyOn(Date, "now").mockImplementation(() => {
    reads += 1;
    return reads === 1 ? realNow() : realNow() + JUMP_MS;
  });
  restoreClock = () => spy.mockRestore();
}

describe("実 WS 越しの待ちは壁時計の跳びで期限切れにならない", () => {
  it("Given timer の接続 / When time.ping を送った直後に壁時計が 10 秒進む / Then take は time.pong を受け取る", async () => {
    // Given
    server = startLiveSyncServer();
    const client = await server.connect("client");

    // When
    client.send({ command: "time.ping", clientTime: 12_345 });
    jumpWallClockAfterFirstRead();

    // Then
    const pong = await client.take("time.pong");
    expect(pong.type).toBe("time.pong");
  });

  it("Given timer の接続 / When time.ping を送った直後に壁時計が 10 秒進む / Then until は time.pong が届いた状態になる", async () => {
    // Given
    server = startLiveSyncServer();
    const client = await server.connect("client");

    // When
    client.send({ command: "time.ping", clientTime: 12_345 });
    jumpWallClockAfterFirstRead();

    // Then
    await client.until((received) => received.some((m) => m.type === "time.pong"), "time.pong");
    expect(client.all("time.pong")).toHaveLength(1);
  });

  it("Given お題の接続 / When 無いルームへの参加を送った直後に壁時計が 10 秒進む / Then take はエラーを受け取る", async () => {
    // Given
    server = startLiveSyncServer();
    const topic = await server.connectTopic("topic");

    // When
    topic.send({ command: "room.join", code: "NOPE99", displayName: "ボブ" });
    jumpWallClockAfterFirstRead();

    // Then
    const reply = await topic.take((m) => m.type === "error", "エラー応答");
    expect(reply.type).toBe("error");
  });

  it("Given お題の接続 / When 無いルームへの参加を送った直後に壁時計が 10 秒進む / Then until はエラーが届いた状態になる", async () => {
    // Given
    server = startLiveSyncServer();
    const topic = await server.connectTopic("topic");

    // When
    topic.send({ command: "room.join", code: "NOPE99", displayName: "ボブ" });
    jumpWallClockAfterFirstRead();

    // Then
    await topic.until((received) => received.some((m) => m.type === "error"), "エラー応答");
    expect(topic.received.some((m) => m.type === "error")).toBe(true);
  });
});
