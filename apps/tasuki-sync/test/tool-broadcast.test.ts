/**
 * 配信の骨組み（`tool-broadcast.ts`・#856）の決まり。
 *
 * 道具ごとの投影・配信は各道具の試験が見る。ここは骨組みが持つ決まりを、受け手を写すだけの偽の道具で見る。
 */
import { describe, expect, it } from "bun:test";
import type { Participant, Room, ToolId } from "@tasuki/room-core";
import { InMemoryRoomStateStore } from "../src/adapters/in-memory-room-state-store.js";
import { makeSharedBroadcaster, makeViewerBroadcaster } from "../src/application/tool-broadcast.js";
import { TOOL_DICE, TOOL_HUB, TOOL_VOTE } from "../src/application/tool-id.js";

const ROOM = "ROOM01";

const person = (id: string, connections: [string, ToolId | null][]): Participant => ({
  id,
  displayName: id,
  joinedAt: 0,
  connections: new Map(connections),
});

/** 宛先になる道具は vote。同じ人の 2 本・別の道具・ハブ・切断した人を混ぜる */
const roster = (): Room => ({
  code: ROOM,
  createdAt: 0,
  participants: [
    person("p1", [
      ["c1-vote", TOOL_VOTE],
      ["c1-hub", TOOL_HUB],
    ]),
    person("p2", [
      ["c2-dice", TOOL_DICE],
      ["c2-vote", TOOL_VOTE],
      ["c2-vote-b", TOOL_VOTE],
    ]),
    person("p3", []),
    person("p4", [["c4-hub", TOOL_HUB]]),
  ],
});

function fixture(room: Room | undefined) {
  const states = new InMemoryRoomStateStore<string>();
  const calls = { initial: 0, prepare: 0 };
  const sent: [string, string][] = [];
  const shared: [string[], string][] = [];
  const source = {
    tool: TOOL_VOTE,
    store: { get: () => room },
    states,
    initial: () => {
      calls.initial += 1;
      return "初期";
    },
  };
  return {
    states,
    calls,
    sent,
    shared,
    viewer: makeViewerBroadcaster({
      ...source,
      prepare: () => (calls.prepare += 1),
      frameFor: (state, viewerId, nth) => `${state}/${viewerId}/${nth}`,
      send: (connId, msg) => sent.push([connId, msg]),
    }),
    everyone: makeSharedBroadcaster({
      ...source,
      frameOf: (state) => state,
      send: (connIds, msg) => shared.push([connIds, msg]),
    }),
  };
}

describe("受け手ごとの配信の骨組み", () => {
  it("Given 道具の接続を持つ 2 人とほかの接続 / When 配る / Then 持ち主に向けたフレームが、その道具の接続だけに名簿の順で届く", () => {
    // Given
    const f = fixture(roster());
    f.states.put(ROOM, "S");

    // When
    f.viewer.publish(ROOM);

    // Then
    expect(f.sent).toEqual([
      ["c1-vote", "S/p1/1"],
      ["c2-vote", "S/p2/1"],
      ["c2-vote-b", "S/p2/1"],
    ]);
  });

  it("Given 受け手が 3 本 / When 1 回配る / Then 名簿と時刻の計算は 1 度だけ", () => {
    // Given
    const f = fixture(roster());
    f.states.put(ROOM, "S");

    // When
    f.viewer.publish(ROOM);

    // Then
    expect(f.calls.prepare).toBe(1);
  });

  it("Given 状態の無いルーム / When 配る / Then 何も送らず、状態も置かない", () => {
    // Given
    const f = fixture(roster());

    // When
    f.viewer.publish(ROOM);

    // Then
    expect(f.sent).toEqual([]);
    expect(f.states.get(ROOM)).toBeUndefined();
  });

  it("Given 状態の無いルーム / When 参加した接続へ 2 回送る / Then 初期状態は 1 度だけ作り、本人の接続にだけ届く", () => {
    // Given
    const f = fixture(roster());

    // When
    f.viewer.sendCurrent("c2-vote", ROOM);
    f.viewer.sendCurrent("c2-vote", ROOM);

    // Then
    expect(f.calls.initial).toBe(1);
    expect(f.states.get(ROOM)).toBe("初期");
    expect(f.sent).toEqual([
      ["c2-vote", "初期/p2/1"],
      ["c2-vote", "初期/p2/2"],
    ]);
  });

  it("Given 消えたルーム / When 参加した接続へ送る / Then 送らず、状態も置かない", () => {
    // Given
    const f = fixture(undefined);

    // When
    f.viewer.sendCurrent("c1-vote", ROOM);

    // Then
    expect(f.sent).toEqual([]);
    expect(f.states.get(ROOM)).toBeUndefined();
  });

  it("Given 名簿に居ない接続 / When その接続へ送る / Then 送らず、状態も置かない", () => {
    // Given
    const f = fixture(roster());

    // When
    f.viewer.sendCurrent("c9", ROOM);

    // Then
    expect(f.sent).toEqual([]);
    expect(f.states.get(ROOM)).toBeUndefined();
  });
});

describe("全員に同じものを配る骨組み", () => {
  it("Given 道具の接続とほかの接続 / When 配る / Then その道具の接続だけを名簿の順で宛先にする", () => {
    // Given
    const f = fixture(roster());
    f.states.put(ROOM, "S");

    // When
    f.everyone.publish(ROOM);

    // Then
    expect(f.shared).toEqual([[["c1-vote", "c2-vote", "c2-vote-b"], "S"]]);
  });

  it("Given 状態の無いルーム / When 配る / Then 何も送らない", () => {
    // Given
    const f = fixture(roster());

    // When
    f.everyone.publish(ROOM);

    // Then
    expect(f.shared).toEqual([]);
  });

  it("Given 状態の無いルーム / When 参加した接続へ 2 回送る / Then 初期状態は 1 度だけ作り、本人の接続にだけ届く", () => {
    // Given
    const f = fixture(roster());

    // When
    f.everyone.sendCurrent("c2-vote", ROOM);
    f.everyone.sendCurrent("c2-vote", ROOM);

    // Then
    expect(f.calls.initial).toBe(1);
    expect(f.shared).toEqual([
      [["c2-vote"], "初期"],
      [["c2-vote"], "初期"],
    ]);
  });

  it("Given 消えたルーム / When 参加した接続へ送る / Then 送らず、状態も置かない", () => {
    // Given
    const f = fixture(undefined);

    // When
    f.everyone.sendCurrent("c1-vote", ROOM);

    // Then
    expect(f.shared).toEqual([]);
    expect(f.states.get(ROOM)).toBeUndefined();
  });
});
