/**
 * InMemoryDiceStore — ダイスの状態の揮発インメモリストア（#725）。
 */

import type { DiceState } from "@tasuki/dice-core";
import type { DiceStore } from "../ports/dice-store.js";

export class InMemoryDiceStore implements DiceStore {
  private readonly states = new Map<string, DiceState>();

  get(code: string): DiceState | undefined {
    return this.states.get(code);
  }

  put(code: string, state: DiceState): void {
    this.states.set(code, state);
  }

  delete(code: string): void {
    this.states.delete(code);
  }
}
