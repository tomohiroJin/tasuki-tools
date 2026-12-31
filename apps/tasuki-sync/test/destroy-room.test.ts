/**
 * ルーム破棄の共通経路（Issue #79）。
 *
 * ルームが消える契機は「アイドル回収（TTL）」と「在室者が 0 人になる退出」の 2 つある
 * （#95 S4a で poker の即時破棄を撤去し、この 2 つが全部になった）。
 * ルームを store から消すだけでは足りず、自動交代の予約・道具の予約と生成・
 * 不在検知のタイマー・トークン・各道具の状態はいずれも roomCode をキーに
 * 別々の Map で生きている。
 * 2 つの契機がそれぞれ後始末を並べると片方だけ更新されて必ずずれるため、
 * 順序を 1 箇所に固定し、両方が同じ関数を通ることをここで固定する。
 *
 * ここは**順序と、道具の並びを全部回すこと**を偽物の道具で見る。道具ごとの中身
 * （何を止めて何を捨てるか）は `tool-room-lifetime.test.ts`、本番の配線は `live-ws.room-destroy.test.ts`。
 *
 * @requirements Issue #79, #95 S4a（R10・D8）, #91 E6
 */

import { describe, it, expect } from "bun:test";
import { createRoomDestroyer, type ToolRoomLifetime } from "../src/application/destroy-room.js";
import { InMemoryRoomStore } from "../src/adapters/in-memory-room-store.js";
import { InMemoryTimerStore } from "../src/adapters/in-memory-timer-store.js";
import { InMemoryRoomStateStore } from "../src/adapters/in-memory-room-state-store.js";
import { InMemoryTakeawayStore } from "../src/adapters/in-memory-takeaway-store.js";
import { createRoomCallGate } from "../src/application/room-call.js";
import { spyDestroyer } from "./support/spy-destroyer.js";

/** 状態を持つだけの道具（予約は持たない）。 */
const holding = (states: InMemoryRoomStateStore<string>): ToolRoomLifetime => ({
  stop: () => {},
  remove: (code) => states.remove(code),
});

describe("createRoomDestroyer", () => {
  it("発火しうるものを全部止めてから、実体を消し始める。道具は何本でも全部回る", () => {
    // Given: 道具が 3 本ある
    const store = new InMemoryRoomStore();
    const timers = new InMemoryTimerStore();
    const { destroy, calls } = spyDestroyer(store, timers, ["a", "b", "c"]);

    // When
    destroy("AAA");

    // Then: 先に消すと、停止処理中に発火したタイマーが参照先の無いルームを触りうる
    expect(calls).toEqual([
      "scheduler.clear:AAA",
      "a.stop:AAA",
      "b.stop:AAA",
      "c.stop:AAA",
      "roomCalls.clearRoom:AAA",
      "takeaways.clearRoom:AAA",
      "roomNotes.clearRoom:AAA",
      "presence.clearRoomTimers:AAA",
      "releaseRoom:AAA",
      "store.remove:AAA",
      "timers.remove:AAA",
      "a.remove:AAA",
      "b.remove:AAA",
      "c.remove:AAA",
    ]);
  });

  it("名簿・timer の状態・道具の状態を、破棄したルームの分だけ揃って取り除く", () => {
    // Given: 1 つのルームコードに名簿と各状態がぶら下がっている（#95 S4a）
    const store = new InMemoryRoomStore();
    const timers = new InMemoryTimerStore();
    const states = new InMemoryRoomStateStore<string>();
    for (const code of ["BBB", "CCC"]) {
      store.put({ code, createdAt: 0, participants: [] });
      timers.put({ code } as never);
      states.put(code, code);
    }
    const destroy = createRoomDestroyer({
      store,
      timers,
      tools: [holding(states)],
      roomCalls: { clearRoom: () => {} },
      takeaways: { clearRoom: () => {} },
      roomNotes: { clearRoom: () => {} },
      releaseRoom: () => {},
    });

    // When
    destroy("BBB");

    // Then: どの面も揃って消える（1 面でも残ると「幽霊のルーム」になる）
    expect(store.get("BBB")).toBeUndefined();
    expect(timers.get("BBB")).toBeUndefined();
    expect(states.get("BBB")).toBeUndefined();
    expect(store.get("CCC")).toBeDefined();
    expect(timers.get("CCC")).toBeDefined();
    expect(states.get("CCC")).toBe("CCC");
  });

  it("Given 箱のあるルーム / When 破棄する / Then 箱を捨て ほかのルームの箱は残る（#741）", () => {
    const store = new InMemoryRoomStore();
    const timers = new InMemoryTimerStore();
    const takeaways = new InMemoryTakeawayStore();
    store.put({ code: "TTT", createdAt: 0, participants: [] });
    const box = [{ tool: "poker", slot: "estimates", markdown: "## x", putAt: 1 }];
    takeaways.put("TTT", box);
    takeaways.put("UUU", box);
    const { destroy } = spyDestroyer(store, timers, [], takeaways);

    destroy("TTT");

    expect(takeaways.get("TTT")).toEqual([]);
    expect(takeaways.get("UUU")).toEqual(box);
  });

  it("呼びかけの歯止めの時刻が、破棄したルームの分だけ消える（#677）", () => {
    // Given: 2 つのルームで呼びかけを受け付けた直後（5 秒の歯止めが掛かっている）
    const gate = createRoomCallGate({ now: () => 1_000 });
    gate.tryAccept("LLL");
    gate.tryAccept("MMM");
    expect(gate.tryAccept("LLL")).toBe(false);
    const destroy = createRoomDestroyer({
      store: new InMemoryRoomStore(),
      timers: new InMemoryTimerStore(),
      tools: [],
      roomCalls: gate,
      takeaways: { clearRoom: () => {} },
      roomNotes: { clearRoom: () => {} },
      releaseRoom: () => {},
    });

    // When
    destroy("LLL");

    // Then: 破棄したルームの時刻は消え、ほかのルームの歯止めは残る
    expect(gate.tryAccept("LLL")).toBe(true);
    expect(gate.tryAccept("MMM")).toBe(false);
  });

  it("スケジューラ・presence を持たない構成でも解放とストア削除は行う", () => {
    // Given: makeHandlers 単体（scheduler を省略できる）で組んだ場合
    const store = new InMemoryRoomStore();
    const timers = new InMemoryTimerStore();
    const states = new InMemoryRoomStateStore<string>();
    store.put({ code: "CCC", createdAt: 0, participants: [] });
    timers.put({ code: "CCC" } as never);
    states.put("CCC", "状態");
    const released: string[] = [];
    const destroy = createRoomDestroyer({
      store,
      timers,
      tools: [holding(states)],
      roomCalls: { clearRoom: () => {} },
      takeaways: { clearRoom: () => {} },
      roomNotes: { clearRoom: () => {} },
      releaseRoom: (c) => released.push(c),
    });

    // When
    destroy("CCC");

    // Then
    expect(released).toEqual(["CCC"]);
    expect(store.get("CCC")).toBeUndefined();
    expect(timers.get("CCC")).toBeUndefined();
    expect(states.get("CCC")).toBeUndefined();
  });
});
