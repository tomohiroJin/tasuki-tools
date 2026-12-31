/**
 * spyDestroyer — 後始末の呼び出しを記録するルーム破棄経路（Issue #79）
 *
 * `server.ts` が本番で組み立てるのと同じ `createRoomDestroyer` に、記録だけを行う
 * スケジューラ・道具・presence・トークン解放を差した破棄経路を返す。
 * 名簿と timer の状態は本物を渡すので（消した呼び出しも記録する）、
 * 「後始末が全部呼ばれたか」と「ルームが実際に消えたか」を同じ 1 つの経路で観測できる。
 *
 * 記録は `"scheduler.clear:CODE"` のような文字列にする。**順序も含めて**
 * `toEqual` で固定したいので、呼ばれた種類と対象コードを 1 本の並びで持つ。
 *
 * このヘルパ自身の挙動（記録の書式と並び）は `test/destroy-room.test.ts` が
 * `createRoomDestroyer` の検証として直接固定しているため、専用のテストは置かない
 * （同じ内容を 2 箇所で書くことになるため）。
 */

import { createRoomDestroyer } from "../../src/application/destroy-room.js";
import { InMemoryTakeawayStore } from "../../src/adapters/in-memory-takeaway-store.js";
import type { TakeawayStore } from "../../src/ports/takeaway-store.js";
import type { InMemoryRoomStore } from "../../src/adapters/in-memory-room-store.js";
import type { InMemoryTimerStore } from "../../src/adapters/in-memory-timer-store.js";

export interface SpyDestroyer {
  /** ルームを破棄する（`createRoomDestroyer` の戻り値そのもの）。 */
  destroy: (roomCode: string) => void;
  /** 呼ばれた後始末の並び（`"種類:ルームコード"`）。 */
  calls: string[];
}

/**
 * @param tools 偽の道具の名前（`<名前>.stop` / `<名前>.remove` を記録する）。
 * @param takeaways 持ち帰り箱の保管（#741）。破棄の後に消えたことを見るなら、自分が `put` した同じインスタンスを渡す
 *   （渡さなければ最初から空なので、「消えた」の判定は常に緑になる）。
 */
export function spyDestroyer(
  store: InMemoryRoomStore,
  timers: InMemoryTimerStore,
  tools: readonly string[] = ["tool"],
  takeaways: TakeawayStore = new InMemoryTakeawayStore(),
): SpyDestroyer {
  const calls: string[] = [];
  const destroy = createRoomDestroyer({
    store: {
      remove: (c) => {
        calls.push(`store.remove:${c}`);
        store.remove(c);
      },
    },
    timers: {
      remove: (c) => {
        calls.push(`timers.remove:${c}`);
        timers.remove(c);
      },
    },
    tools: tools.map((name) => ({
      stop: (c: string) => calls.push(`${name}.stop:${c}`),
      remove: (c: string) => calls.push(`${name}.remove:${c}`),
    })),
    roomCalls: { clearRoom: (c) => calls.push(`roomCalls.clearRoom:${c}`) },
    takeaways: {
      clearRoom: (c) => {
        calls.push(`takeaways.clearRoom:${c}`);
        takeaways.remove(c);
      },
    },
    roomNotes: { clearRoom: (c) => calls.push(`roomNotes.clearRoom:${c}`) },
    scheduler: { clear: (c) => calls.push(`scheduler.clear:${c}`) },
    presence: { clearRoomTimers: (c) => calls.push(`presence.clearRoomTimers:${c}`) },
    releaseRoom: (c) => calls.push(`releaseRoom:${c}`),
  });
  return { destroy, calls };
}
