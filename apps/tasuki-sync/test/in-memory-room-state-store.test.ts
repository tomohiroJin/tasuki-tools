/**
 * InMemoryRoomStateStore のテスト。道具の状態の型に依らないので、値は試験の中の型で見る。
 */

import { describe, it, expect } from "bun:test";
import { InMemoryRoomStateStore } from "../src/adapters/in-memory-room-state-store.js";

interface State {
  readonly label: string;
}

const FIRST: State = { label: "一つ目" };
const SECOND: State = { label: "二つ目" };

/**
 * @requirements #91, #94 E10, #406, #429, #476, #573, #725, #735
 */
describe("InMemoryRoomStateStore", () => {
  it("置いた状態をそのまま引け、消すと引けなくなる", () => {
    const store = new InMemoryRoomStateStore<State>();
    store.put("A1", FIRST);
    expect(store.get("A1")).toBe(FIRST);
    store.remove("A1");
    expect(store.get("A1")).toBeUndefined();
  });

  it("存在しないコードは undefined を返す", () => {
    expect(new InMemoryRoomStateStore<State>().get("NOTEXIST")).toBeUndefined();
  });

  it("同じインスタンスでも、ルームごとに状態が独立している", () => {
    // Given: 1 つのストアに 2 つのルームの状態を置く（単一スロットの実装なら片方しか残らない）
    const store = new InMemoryRoomStateStore<State>();
    store.put("A1", FIRST);
    store.put("A2", SECOND);

    // When / Then: 互いを上書きせず、それぞれ独立に引ける
    expect(store.get("A1")).toBe(FIRST);
    expect(store.get("A2")).toBe(SECOND);

    // When: A1 だけを消す
    store.remove("A1");

    // Then: A2 は影響を受けない
    expect(store.get("A1")).toBeUndefined();
    expect(store.get("A2")).toBe(SECOND);
  });
});
