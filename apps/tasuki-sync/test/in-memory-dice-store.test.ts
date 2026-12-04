/**
 * InMemoryDiceStore のテスト
 */

import { describe, it, expect } from "bun:test";
import { INITIAL_DICE_STATE } from "@tasuki/dice-core";
import type { DiceState } from "@tasuki/dice-core";
import { InMemoryDiceStore } from "../src/adapters/in-memory-dice-store.js";

const OTHER: DiceState = { ...INITIAL_DICE_STATE, nextSeq: INITIAL_DICE_STATE.nextSeq + 1 };

/**
 * @requirements #725
 */
describe("InMemoryDiceStore", () => {
  it("置いた状態を引け、消すと引けなくなる", () => {
    const store = new InMemoryDiceStore();
    store.put("A1", INITIAL_DICE_STATE);
    expect(store.get("A1")).toEqual(INITIAL_DICE_STATE);
    store.delete("A1");
    expect(store.get("A1")).toBeUndefined();
  });

  it("存在しないコードは undefined を返す", () => {
    expect(new InMemoryDiceStore().get("NOTEXIST")).toBeUndefined();
  });

  it("ルームごとに状態が独立している", () => {
    const store = new InMemoryDiceStore();
    store.put("A1", INITIAL_DICE_STATE);
    store.put("A2", OTHER);
    store.delete("A1");
    expect(store.get("A1")).toBeUndefined();
    expect(store.get("A2")).toEqual(OTHER);
  });
});
