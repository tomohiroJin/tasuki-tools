/**
 * うちわけの配信の、時刻軸の 0（#476）。0 は**最初に誰かがそのルームでこの道具を開いた時点**である。
 */
import { describe, expect, it } from "bun:test";
import type { Room } from "@tasuki/room-core";
import type { TrackState } from "@tasuki/track-core";
import { InMemoryRoomStateStore } from "../src/adapters/in-memory-room-state-store.js";
import { TOOL_TRACK } from "../src/application/tool-id.js";
import { makeTrackBroadcaster } from "../src/application/track-broadcast.js";

const roomOf = (code: string): Room => ({
  code,
  createdAt: 0,
  participants: [{ id: "p1", displayName: "p1", joinedAt: 0, connections: new Map([[`${code}-conn`, TOOL_TRACK]]) }],
});

describe("うちわけの時刻軸の 0", () => {
  it("Given 組み立ての後に時計が進んでいる / When 2 つのルームを時間を空けて開く / Then それぞれ開いた時点が 0 になる", () => {
    // Given
    let mono = 1_000;
    let wall = 500_000;
    const tracks = new InMemoryRoomStateStore<TrackState>();
    const broadcaster = makeTrackBroadcaster({
      store: { get: roomOf },
      tracks,
      clock: { now: () => mono },
      wallClock: { now: () => wall },
      send: () => {},
    });

    // When
    mono = 3_000;
    wall = 502_000;
    broadcaster.sendCurrent("A-conn", "A");
    mono = 9_000;
    wall = 508_000;
    broadcaster.sendCurrent("B-conn", "B");

    // Then
    expect(tracks.get("A")).toMatchObject({ epochMono: 3_000, epochWallMs: 502_000 });
    expect(tracks.get("B")).toMatchObject({ epochMono: 9_000, epochWallMs: 508_000 });
  });
});
