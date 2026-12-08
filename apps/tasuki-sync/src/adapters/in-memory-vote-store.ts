/**
 * InMemoryVoteStore — 投票の状態の揮発インメモリストア（#573）。
 */

import type { VoteState } from "@tasuki/vote-core";
import type { VoteStore } from "../ports/vote-store.js";

export class InMemoryVoteStore implements VoteStore {
  private readonly states = new Map<string, VoteState>();

  get(code: string): VoteState | undefined {
    return this.states.get(code);
  }

  put(code: string, state: VoteState): void {
    this.states.set(code, state);
  }

  delete(code: string): void {
    this.states.delete(code);
  }
}
