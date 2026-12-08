/**
 * InMemoryAmidaStore — あみだくじの状態の揮発インメモリストア（#735）。
 */

import type { AmidaState } from "@tasuki/amida-core";
import type { AmidaStore } from "../ports/amida-store.js";

export class InMemoryAmidaStore implements AmidaStore {
  private readonly states = new Map<string, AmidaState>();

  get(code: string): AmidaState | undefined {
    return this.states.get(code);
  }

  put(code: string, state: AmidaState): void {
    this.states.set(code, state);
  }

  delete(code: string): void {
    this.states.delete(code);
  }
}
