/**
 * エージェント待ち（#938）のミニ表示と映す画面の描画。
 *
 * どちらも残りではなく待ちの経過を出して進め、ミニ表示の「待ちを終える」は待ちの終了を送る。
 */

import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";
import React from "react";
import type { Room } from "@tasuki/timer-core";
import { Display } from "../../src/ui/Display.js";
import { MiniView } from "../../src/ui/components/MiniView.js";
import { AGENT_WAIT_PRESS_GUARD_MS, AGENT_WAIT_TEXT } from "../../src/ui/agent-wait-view.js";
import { MINI_TEXT } from "../../src/ui/mini-text.js";
import { aRoomView } from "../support/room-view.js";

const NOW = 1_000_000_000;

function roomWith(since: number | null): Room {
  return aRoomView({
    code: "ROOM01",
    phase: "session",
    config: { intervalMinutes: 5 },
    memberNames: ["Alice", "Bob"],
    session: { rotation: ["a", "b"], agentWait: { since, count: 0, totalMs: 0 } },
    clock: { running: since === null, secondsLeftAtAnchor: 240, anchorServerTime: NOW },
  });
}

beforeEach(() => void vi.useFakeTimers({ now: NOW }));
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("映す画面", () => {
  const view = (room: Room) => (
    <Display code="ROOM01" needsJoin={false} mode="session" room={room} sessionLost={false} connectionStatus="online" clockOffset={0} />
  );

  it("待ちの間は、残りではなく経過を出して進める", () => {
    render(view(roomWith(NOW - 65_000)));
    expect(screen.getByTestId("display-agent-wait")).toHaveTextContent("01:05");
    expect(screen.queryByText("04:00")).toBeNull();
    act(() => void vi.advanceTimersByTime(2000));
    expect(screen.getByTestId("display-agent-wait")).toHaveTextContent("01:07");
  });
});

describe("ミニ表示", () => {
  function mount(room: Room) {
    const container = document.body.appendChild(document.createElement("div"));
    const handlers = { onSkip: vi.fn(), onPause: vi.fn(), onResume: vi.fn(), onEndAgentWait: vi.fn() };
    const view = (r: Room) => <MiniView container={container} room={r} clockOffset={0} {...handlers} />;
    const { rerender } = render(view(room));
    return { handlers, rerender: (r: Room) => rerender(view(r)) };
  }

  it("待ちの間は、残りではなく経過を出して進める", () => {
    mount(roomWith(NOW - 65_000));
    expect(screen.getByTestId("mini-agent-wait")).toHaveTextContent("01:05");
    expect(screen.queryByText("04:00")).toBeNull();
    act(() => void vi.advanceTimersByTime(2100));
    expect(screen.getByTestId("mini-agent-wait")).toHaveTextContent("01:07");
  });

  it("「待ちを終える」は待ちの終了だけを送る", () => {
    const { handlers } = mount(roomWith(NOW));
    fireEvent.click(screen.getByRole("button", { name: AGENT_WAIT_TEXT.endButton }));
    expect(handlers.onEndAgentWait).toHaveBeenCalledTimes(1);
    expect(handlers.onResume).not.toHaveBeenCalled();
    expect(handlers.onPause).not.toHaveBeenCalled();
  });

  it("待ちが終わった直後の「一時停止」は受けない（disabled にはしない）", () => {
    const { handlers, rerender } = mount(roomWith(NOW));
    rerender(roomWith(null));
    const pause = screen.getByRole("button", { name: MINI_TEXT.pause });
    expect(pause).toBeEnabled();
    fireEvent.click(pause);
    expect(handlers.onPause).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(AGENT_WAIT_PRESS_GUARD_MS));
    fireEvent.click(screen.getByRole("button", { name: MINI_TEXT.pause }));
    expect(handlers.onPause).toHaveBeenCalledTimes(1);
  });
});
