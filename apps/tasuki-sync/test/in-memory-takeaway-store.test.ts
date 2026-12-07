/**
 * InMemoryTakeawayStore のテスト（#741）。持ち帰り箱はルームと寿命を共にする揮発の保管で、永続化しない。
 */

import { describe, it, expect } from "bun:test";
import type { TakeawayBox } from "@tasuki/room-core";
import { InMemoryTakeawayStore } from "../src/adapters/in-memory-takeaway-store.js";

const box = (markdown: string): TakeawayBox => [{ tool: "poker", slot: "estimates", markdown, putAt: 1 }];

describe("InMemoryTakeawayStore", () => {
  it("Given 置いた箱 / When 引く / Then 置いたそのままを引け、消すと空の並びに戻る", () => {
    const store = new InMemoryTakeawayStore();
    store.put("R1", box("A"));
    expect(store.get("R1")).toEqual(box("A"));
    store.remove("R1");
    expect(store.get("R1")).toEqual([]);
  });

  it("Given 置いていないルーム / When 引く / Then 空の並び", () => {
    expect(new InMemoryTakeawayStore().get("NONE")).toEqual([]);
  });

  it("Given 2 つのルームの箱 / When 片方を消す / Then もう片方は残る", () => {
    const store = new InMemoryTakeawayStore();
    store.put("R1", box("A"));
    store.put("R2", box("B"));
    store.remove("R1");
    expect(store.get("R2")).toEqual(box("B"));
  });

  it("Given 同じルームの箱 / When 置き直す / Then 新しい箱で置き換わる", () => {
    const store = new InMemoryTakeawayStore();
    store.put("R1", box("A"));
    store.put("R1", box("B"));
    expect(store.get("R1")).toEqual(box("B"));
  });
});
