/**
 * InMemoryVoteStore のテスト
 */

import { describe, it, expect } from "bun:test";
import { INITIAL_VOTE_STATE } from "@tasuki/vote-core";
import type { VoteState } from "@tasuki/vote-core";
import { InMemoryVoteStore } from "../src/adapters/in-memory-vote-store.js";

const OTHER: VoteState = { ...INITIAL_VOTE_STATE, lastSeq: INITIAL_VOTE_STATE.lastSeq + 1 };

/**
 * @requirements #573
 */
describe("InMemoryVoteStore", () => {
  it("置いた状態を引け、消すと引けなくなる", () => {
    const store = new InMemoryVoteStore();
    store.put("A1", INITIAL_VOTE_STATE);
    expect(store.get("A1")).toBe(INITIAL_VOTE_STATE);
    store.delete("A1");
    expect(store.get("A1")).toBeUndefined();
  });

  it("存在しないコードは undefined を返す", () => {
    expect(new InMemoryVoteStore().get("NOTEXIST")).toBeUndefined();
  });

  it("ルームごとに状態が独立している", () => {
    const store = new InMemoryVoteStore();
    store.put("A1", INITIAL_VOTE_STATE);
    store.put("A2", OTHER);
    store.delete("A1");
    expect(store.get("A1")).toBeUndefined();
    expect(store.get("A2")).toBe(OTHER);
  });
});
