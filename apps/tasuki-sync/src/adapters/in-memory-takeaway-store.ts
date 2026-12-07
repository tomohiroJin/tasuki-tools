/**
 * InMemoryTakeawayStore — 持ち帰り箱の揮発インメモリストア（#741）。
 */

import type { TakeawayBox } from "@tasuki/room-core";
import type { TakeawayStore } from "../ports/takeaway-store.js";

export class InMemoryTakeawayStore implements TakeawayStore {
  private readonly boxes = new Map<string, TakeawayBox>();

  get(code: string): TakeawayBox {
    return this.boxes.get(code) ?? [];
  }

  put(code: string, box: TakeawayBox): void {
    this.boxes.set(code, box);
  }

  remove(code: string): void {
    this.boxes.delete(code);
  }
}
