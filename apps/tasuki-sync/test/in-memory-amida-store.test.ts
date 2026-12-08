/**
 * InMemoryAmidaStore のテスト
 */

import { describe, it, expect } from "bun:test";
import { INITIAL_AMIDA_STATE, type AmidaState } from "@tasuki/amida-core";
import { InMemoryAmidaStore } from "../src/adapters/in-memory-amida-store.js";

const OTHER: AmidaState = { ...INITIAL_AMIDA_STATE, seq: INITIAL_AMIDA_STATE.seq + 1 };

/**
 * @requirements #735
 */
describe("InMemoryAmidaStore", () => {
  it("置いた状態を引け、消すと引けなくなる", () => {
    const store = new InMemoryAmidaStore();
    store.put("A1", INITIAL_AMIDA_STATE);
    expect(store.get("A1")).toEqual(INITIAL_AMIDA_STATE);
    store.delete("A1");
    expect(store.get("A1")).toBeUndefined();
  });

  it("存在しないコードは undefined を返す", () => {
    expect(new InMemoryAmidaStore().get("NOTEXIST")).toBeUndefined();
  });

  it("ルームごとに状態が独立している", () => {
    const store = new InMemoryAmidaStore();
    store.put("A1", INITIAL_AMIDA_STATE);
    store.put("A2", OTHER);
    store.delete("A1");
    expect(store.get("A1")).toBeUndefined();
    expect(store.get("A2")).toEqual(OTHER);
  });
});
