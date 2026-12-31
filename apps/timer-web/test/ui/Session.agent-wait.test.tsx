/**
 * Session × エージェント待ち（#938）
 *
 * 待ちの間も輪・お題・共有メモは読めるまま、時計の区画の中だけが切り替わる。
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { Session } from "../../src/ui/Session.js";
import { AGENT_WAIT_LONG_MS, AGENT_WAIT_TEXT } from "../../src/ui/agent-wait-view.js";
import type { Room, Participant } from "@tasuki/timer-core";
import { aRoomView } from "../support/room-view.js";

const NOW = 1_000_000_000;

function participant(id: string, name: string): Participant {
  return { participantId: id, displayName: name, presence: "online", joinedAt: 1000 };
}

interface RoomOpts {
  /** 待ちに入った時刻。undefined はサーバーが項目を配らない（古いサーバー） */
  since?: number | null | undefined;
  running?: boolean;
  isPaused?: boolean;
}

function roomWith(o: RoomOpts): Room {
  const since = "since" in o ? o.since : null;
  return aRoomView({
    code: "AA0001",
    config: { intervalMinutes: 5 },
    memberNames: ["Alice", "Bob"],
    session: {
      rotation: ["p-alice", "p-bob"],
      driverCounts: [0, 0],
      isPaused: o.isPaused ?? false,
      ...(since !== undefined ? { agentWait: { since, count: 0, totalMs: 0 } } : {}),
    },
    clock: { running: o.running ?? since === null, secondsLeftAtAnchor: 240, anchorServerTime: NOW },
    phase: "session",
    participants: [participant("p-alice", "Alice"), participant("p-bob", "Bob")],
  });
}

const noop = () => {};
function props(room: Room) {
  return {
    room,
    participantId: "p-alice",
    onSkip: noop, onPause: noop, onResume: noop, onRestartTimer: noop, onComplete: noop, onAbort: noop,
    onReset: noop, onRenameParticipant: noop, onStartBreak: noop, onEndBreak: noop,
    onDriverSkip: noop, onDriverResume: noop, onDriverAssign: noop, onAddProxy: noop, onHandoffNoteSet: noop,
    onStartAgentWait: noop, onEndAgentWait: noop,
  };
}

const button = (name: string) => screen.queryByRole("button", { name });

afterEach(() => vi.useRealTimers());

describe("エージェント待ちを始める操作", () => {
  it("走行中は 1 回押すだけで始められる", async () => {
    const onStartAgentWait = vi.fn();
    render(<Session {...props(roomWith({}))} onStartAgentWait={onStartAgentWait} />);
    await userEvent.click(button(AGENT_WAIT_TEXT.startButton)!);
    expect(onStartAgentWait).toHaveBeenCalledTimes(1);
  });

  it("一時停止中は理由を添えて押せない", () => {
    render(<Session {...props(roomWith({ running: false, isPaused: true }))} />);
    const start = button(AGENT_WAIT_TEXT.startButton)!;
    expect(start).toBeDisabled();
    expect(start).toHaveAccessibleDescription(AGENT_WAIT_TEXT.startUnavailable);
  });

  it("サーバーが状態を配らなければ、操作を出さない", () => {
    render(<Session {...props(roomWith({ since: undefined, running: true }))} />);
    expect(button(AGENT_WAIT_TEXT.startButton)).toBeNull();
  });
});

describe("エージェント待ちの間", () => {
  const waiting = () => roomWith({ since: NOW - 65_000 });

  it("経過と、待つ間にやることの札を見せる", () => {
    vi.useFakeTimers({ now: NOW });
    render(<Session {...props(waiting())} />);
    const panel = screen.getByRole("region", { name: AGENT_WAIT_TEXT.label });
    expect(panel).toHaveTextContent("01:05");
    for (const task of AGENT_WAIT_TEXT.tasks) expect(panel).toHaveTextContent(task);
    act(() => void vi.advanceTimersByTime(2000));
    expect(panel).toHaveTextContent("01:07");
  });

  it("「待ちを終える」が主の操作で、一時停止と再開は出ず、時間リセットとスキップは押せない", async () => {
    const onEndAgentWait = vi.fn();
    render(<Session {...props(waiting())} onEndAgentWait={onEndAgentWait} />);
    expect(button("一時停止")).toBeNull();
    expect(button("再開")).toBeNull();
    expect(button("時間リセット")).toBeDisabled();
    expect(button("スキップ")).toBeDisabled();
    expect(button(AGENT_WAIT_TEXT.startButton)).toBeNull();
    const end = button(AGENT_WAIT_TEXT.endButton)!;
    expect(end).not.toHaveClass("ui-button--secondary");
    await userEvent.click(end);
    expect(onEndAgentWait).toHaveBeenCalledTimes(1);
  });

  it("5 分を超えたら、画面と読み上げで知らせる", () => {
    vi.useFakeTimers({ now: NOW });
    render(<Session {...props(roomWith({ since: NOW - (AGENT_WAIT_LONG_MS - 1000) }))} />);
    const spoken = () => screen.getAllByRole("status").map((el) => el.textContent).join("");
    expect(screen.queryByText(AGENT_WAIT_TEXT.longNotice)).toBeNull();
    act(() => void vi.advanceTimersByTime(2000));
    expect(screen.getByText(AGENT_WAIT_TEXT.longNotice, { selector: ".agent-wait-long" })).toBeInTheDocument();
    expect(spoken()).toContain(AGENT_WAIT_TEXT.longNotice);
  });

  it("始まりと終わりを読み上げる", () => {
    const { rerender } = render(<Session {...props(roomWith({}))} />);
    const spoken = () => screen.getAllByRole("status").map((el) => el.textContent).join("");
    rerender(<Session {...props(roomWith({ since: Date.now() }))} />);
    expect(spoken()).toContain(AGENT_WAIT_TEXT.announceStarted);
    rerender(<Session {...props(roomWith({}))} />);
    expect(spoken()).toContain(AGENT_WAIT_TEXT.announceEnded("Alice"));
  });
});
