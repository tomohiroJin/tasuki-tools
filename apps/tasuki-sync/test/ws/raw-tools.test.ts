import { describe, expect, it } from "bun:test";
import { mapRawTools, RAW_BROADCAST, RAW_TOOL_IDS, type RawToolId } from "../../src/adapters/ws/raw-tools.js";
import { TOOL_IDS } from "../../src/application/tool-id.js";

/** ハブを先頭に、道具の一覧から timer・poker を除いた並び。綴りの固定は `test/tool-id.test.ts` が持つ。 */
const EXPECTED: readonly RawToolId[] = ["hub", ...TOOL_IDS.filter((id): id is Exclude<RawToolId, "hub"> => id !== "timer" && id !== "poker")];

describe("生テキストを受けるツールの表（raw-tools）", () => {
  it("ハブと、一覧から timer・poker を除いたもの全部を、一覧の順に並べる", () => {
    expect([...RAW_TOOL_IDS]).toEqual([...EXPECTED]);
  });

  it("一覧（TOOL_IDS）の道具は、timer・poker を除いてすべて表に載る（足し忘れの見張り）", () => {
    for (const id of TOOL_IDS) {
      if (id === "timer" || id === "poker") expect(RAW_TOOL_IDS).not.toContain(id as never);
      else expect(RAW_TOOL_IDS).toContain(id);
    }
  });

  it("チェックインの送る口は、実行時にも broadcast を持たない（受け手ごとに中身が違う）", async () => {
    const { newTestWsAdapter } = await import("../support/test-ws-adapter.js");
    const adapter = newTestWsAdapter({
      port: 0,
      host: "127.0.0.1",
      allowedOrigins: [],
      timer: { handleMessage: async () => {} },
      onDisconnect: () => {},
      logger: { info: () => {}, warn: () => {}, error: () => {} },
    });
    try {
      expect("broadcast" in adapter.to.checkin).toBe(false);
      expect(typeof adapter.to.topic.broadcast).toBe("function");
    } finally {
      await adapter.close();
    }
  });

  it("ダイスの送る口も、実行時に broadcast を持たない（伏せた出目を全員へ同じに送る口は作らない・#725）", async () => {
    const { newTestWsAdapter } = await import("../support/test-ws-adapter.js");
    const adapter = newTestWsAdapter({
      port: 0,
      host: "127.0.0.1",
      allowedOrigins: [],
      timer: { handleMessage: async () => {} },
      onDisconnect: () => {},
      logger: { info: () => {}, warn: () => {}, error: () => {} },
    });
    try {
      expect("broadcast" in adapter.to.dice).toBe(false);
    } finally {
      await adapter.close();
    }
  });

  it("あみだくじの送る口も、実行時に broadcast を持たない（受け手ごとに送る形に揃える・#735）", async () => {
    const { newTestWsAdapter } = await import("../support/test-ws-adapter.js");
    const adapter = newTestWsAdapter({
      port: 0,
      host: "127.0.0.1",
      allowedOrigins: [],
      timer: { handleMessage: async () => {} },
      onDisconnect: () => {},
      logger: { info: () => {}, warn: () => {}, error: () => {} },
    });
    try {
      expect("broadcast" in adapter.to.amida).toBe(false);
    } finally {
      await adapter.close();
    }
  });

  it("broadcast の有無は旗の表（RAW_BROADCAST）の値のとおりに、実行時の口へ現れる", async () => {
    const { newTestWsAdapter } = await import("../support/test-ws-adapter.js");
    const adapter = newTestWsAdapter({
      port: 0,
      host: "127.0.0.1",
      allowedOrigins: [],
      timer: { handleMessage: async () => {} },
      onDisconnect: () => {},
      logger: { info: () => {}, warn: () => {}, error: () => {} },
    });
    try {
      for (const id of RAW_TOOL_IDS) {
        expect("broadcast" in adapter.to[id]).toBe(RAW_BROADCAST[id]);
      }
      // 期待値はリテラルで固定する（旗の表から導くと恒真になる）
      expect(RAW_BROADCAST).toEqual({ hub: true, topic: true, roulette: true, agenda: true, checkin: false, track: true, dice: false, vote: false, amida: false, memo: true });
    } finally {
      await adapter.close();
    }
  });

  it("旗の表（RAW_BROADCAST）の鍵と実行時の並び（RAW_TOOL_IDS）は同じ集合（型の両向きの網羅の、実行時の裏づけ）", () => {
    expect(Object.keys(RAW_BROADCAST).sort()).toEqual([...RAW_TOOL_IDS].sort());
  });

  it("mapRawTools は、並びの鍵ごとに 1 つずつ値を作る", () => {
    const table = mapRawTools((id) => id.toUpperCase());
    expect(Object.keys(table)).toEqual([...EXPECTED]);
    expect(EXPECTED.length).toBeGreaterThan(1);
    expect(table.checkin).toBe("CHECKIN");
  });
});
