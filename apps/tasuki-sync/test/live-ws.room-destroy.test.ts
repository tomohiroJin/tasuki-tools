/**
 * ルームの破棄で、本番の配線（`createSyncServer`）が**全部の道具**の状態を捨てることを確かめる。
 *
 * 道具ごとの後始末の中身は `tool-room-lifetime.test.ts`、順序は `destroy-room.test.ts` が見る。
 * ここは「組み立ての表の全部が破棄へ渡っている」ことだけを見る（1 つ抜けても型検査は通る）。
 */
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { TOOL_IDS } from "../src/application/tool-id.js";
import { createRoom, startLiveSyncServer, type LiveSyncServer } from "./support/live-sync-server.js";

let server: LiveSyncServer;

beforeEach(() => {
  server = startLiveSyncServer();
});
afterEach(async () => {
  await server.close();
});

describe("ルームの破棄と道具の状態（実 WebSocket）", () => {
  it("Given 全部の道具の状態があるルーム / When 最後の 1 人が抜ける / Then どの道具の状態も残らない", async () => {
    const solo = await server.connect("solo");
    const created = await createRoom(solo, "ひとり");
    const stores = Object.entries(server.toolStates);
    expect(stores.map(([tool]) => tool).sort()).toEqual(TOOL_IDS.filter((id) => id !== "timer").sort());
    // 在室者が 0 人になる退出は、名簿を配り直さずに破棄するので、中身は読まれない。
    for (const [, states] of stores) {
      states.put(created.code, {});
      states.put("OTHER-ROOM", {});
    }

    solo.send({ command: "participant.remove", participantId: created.participantId });
    const left = await solo.take("error");
    expect(left.code).toBe("LEFT_ROOM");

    expect(stores.filter(([, states]) => states.get(created.code) !== undefined).map(([tool]) => tool)).toEqual([]);
    expect(stores.filter(([, states]) => states.get("OTHER-ROOM") === undefined).map(([tool]) => tool)).toEqual([]);
  });
});
