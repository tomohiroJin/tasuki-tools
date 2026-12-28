/**
 * うちわけの状態を配る（#476）。
 *
 * 配り方の決まりは `tool-broadcast.ts` の**全員に同じもの**の骨組みが持つ
 * （受け手ごとの出し分けは無い。誰が操作したかは状態に無い）。
 * **位置と取り消しの残りは送る時点で計る**（`toView` に単調時計の現在値を渡す。単調時計の値そのものは載せない）。
 */
import { createTrackState, toView, type TrackState } from "@tasuki/track-core";
import type { MonotonicClock } from "../ports/monotonic-clock.js";
import type { RoomStore } from "../ports/room-store.js";
import type { TrackServerMsg } from "../ports/track-server-msg.js";
import type { RoomStateStore } from "../ports/room-state-store.js";
import type { WallClock } from "../ports/wall-clock.js";
import { makeSharedBroadcaster, type ToolBroadcaster } from "./tool-broadcast.js";
import { TOOL_TRACK } from "./tool-id.js";

export interface TrackBroadcasterDeps {
  store: Pick<RoomStore, "get">;
  tracks: RoomStateStore<TrackState>;
  /** 単調時計。時刻軸はこれで測る */
  clock: MonotonicClock;
  /** 壁時計。**状態を最初に置くときに 1 度だけ読む**（時刻軸の 0 に当たる時刻。表示のためだけに持つ） */
  wallClock: WallClock;
  send: (connIds: string[], msg: TrackServerMsg) => void;
}

export type TrackBroadcaster = ToolBroadcaster;

export function makeTrackBroadcaster(deps: TrackBroadcasterDeps): TrackBroadcaster {
  /** 送る時点の位置で写しを作る。写しの配列は readonly、wire の型は可変なので配列だけ複製する。 */
  const frameOf = (state: TrackState): TrackServerMsg => {
    const view = toView(state, deps.clock.now());
    return { type: "track", state: { ...view, segments: [...view.segments], pinned: [...view.pinned] } };
  };

  return makeSharedBroadcaster({
    tool: TOOL_TRACK,
    store: deps.store,
    states: deps.tracks,
    // **置いた時点が時刻軸の 0 になる**（最初に誰かがこの道具を開いた時点）。
    initial: () => createTrackState({ mono: deps.clock.now(), wallMs: deps.wallClock.now() }),
    frameOf,
    send: deps.send,
  });
}
