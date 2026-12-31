/**
 * Session × エージェント待ち（#938）
 *
 * 待ちの間も輪・お題・共有メモは読めるまま、時計の区画の中だけが切り替わる。
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { Session } from "../../src/ui/Session.js";
import { AGENT_WAIT_LONG_MS, AGENT_WAIT_PRESS_GUARD_MS, AGENT_WAIT_TEXT } from "../../src/ui/agent-wait-view.js";
import { BREAK_TEXT } from "../../src/ui/break-view.js";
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
  /** 休憩の条件を設定したルームか */
  breakEnabled?: boolean;
}

function roomWith(o: RoomOpts): Room {
  const since = "since" in o ? o.since : null;
  return aRoomView({
    code: "AA0001",
    config: {
      intervalMinutes: 5,
      ...(o.breakEnabled ? { break: { trigger: "elapsed" as const, every: 60, mode: "auto" as const } } : {}),
    },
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

const dockNames = (container: HTMLElement) =>
  [...container.querySelectorAll(".session-actions button")].map((el) => el.textContent?.trim());
const statuses = () => screen.getAllByRole("status").map((el) => el.textContent ?? "").join("|");

describe("操作の帯の並び", () => {
  it("時間リセット・スキップ・エージェント待ち・一時停止の順に、帯の中へ置く", () => {
    const { container } = render(<Session {...props(roomWith({}))} />);
    expect(dockNames(container)).toEqual(["時間リセット", "スキップ", AGENT_WAIT_TEXT.startButton, "一時停止"]);
  });

  it("休憩を設定したルームでは、「休憩する」を帯の外へ出して 4 つを保つ", () => {
    const { container } = render(<Session {...props(roomWith({ breakEnabled: true }))} />);
    expect(dockNames(container)).toEqual(["時間リセット", "スキップ", AGENT_WAIT_TEXT.startButton, "一時停止"]);
    const rest = button(BREAK_TEXT.startButton)!;
    expect(rest.closest(".session-actions")).toBeNull();
    // 待ちの間も帯の外のまま（位置を動かさない）
  });

  it("休憩を設定したルームでは、待ちの間も「休憩する」は帯の外にある", () => {
    render(<Session {...props(roomWith({ breakEnabled: true, since: NOW }))} />);
    expect(button(BREAK_TEXT.startButton)!.closest(".session-actions")).toBeNull();
  });

  it("サーバーが待ちを配らないルームでは、「休憩する」は帯の中のまま", () => {
    render(<Session {...props(roomWith({ breakEnabled: true, since: undefined, running: true }))} />);
    expect(button(BREAK_TEXT.startButton)!.closest(".session-actions")).not.toBeNull();
  });

  it("押せない理由は帯の下の行に出す", () => {
    const { container } = render(<Session {...props(roomWith({ running: false, isPaused: true }))} />);
    const dock = container.querySelector(".session-actions")!;
    const hint = screen.getByText(AGENT_WAIT_TEXT.startUnavailable);
    expect(hint).toHaveClass("session-config-hint");
    expect(dock.contains(hint)).toBe(false);
    expect(dock.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("待ちの間の並び順", () => {
  // 「約 M 分後」は次の人の次から出るので、3 人で見る
  const three = (since: number | null) =>
    aRoomView({
      code: "AA0001",
      phase: "session",
      config: { intervalMinutes: 5 },
      memberNames: ["Alice", "Bob", "Carol"],
      participants: [participant("p-alice", "Alice"), participant("p-bob", "Bob"), participant("p-carol", "Carol")],
      session: { rotation: ["p-alice", "p-bob", "p-carol"], driverCounts: [0, 0, 0], agentWait: { since, count: 0, totalMs: 0 } },
      clock: { running: since === null, secondsLeftAtAnchor: 240, anchorServerTime: NOW },
    });

  it("「約 M 分後」は出さない", () => {
    const { container, rerender } = render(<Session {...props(three(null))} />);
    const lineup = () => container.querySelector(".rotation-lineup")!.textContent;
    expect(lineup()).toMatch(/約\d+分後/);
    rerender(<Session {...props(three(NOW))} />);
    expect(lineup()).not.toMatch(/約\d+分後/);
  });
});

describe("フォーカス", () => {
  it("始めた本人は「待ちを終える」へ移り、終えても body に落ちない", async () => {
    const { rerender } = render(<Session {...props(roomWith({}))} />);
    await userEvent.click(button(AGENT_WAIT_TEXT.startButton)!);
    rerender(<Session {...props(roomWith({ since: NOW }))} />);
    expect(document.activeElement).toBe(button(AGENT_WAIT_TEXT.endButton));
    rerender(<Session {...props(roomWith({}))} />);
    expect(document.activeElement).toBe(button("一時停止"));
  });

  it("ほかの人が始めた待ちでは、フォーカスを動かさない", () => {
    const { rerender } = render(<Session {...props(roomWith({}))} />);
    const skip = button("スキップ")!;
    const reset = button("時間リセット")!;
    reset.focus();
    rerender(<Session {...props(roomWith({ since: NOW }))} />);
    expect(document.activeElement).not.toBe(button(AGENT_WAIT_TEXT.endButton));
    expect(skip).toBeInTheDocument();
  });

  it("押しても始まらなかったあと、しばらくして始まった待ちではフォーカスを動かさない", () => {
    vi.useFakeTimers({ now: NOW });
    const { rerender } = render(<Session {...props(roomWith({}))} />);
    fireEvent.click(button(AGENT_WAIT_TEXT.startButton)!);
    act(() => void vi.advanceTimersByTime(60_000));
    rerender(<Session {...props(roomWith({ since: NOW + 60_000 }))} />);
    expect(document.activeElement).not.toBe(button(AGENT_WAIT_TEXT.endButton));
  });
});

describe("切り替わった直後の押し間違い", () => {
  it("待ちが終わった直後は、同じ場所の操作を受けない（disabled にはしない）", () => {
    vi.useFakeTimers({ now: NOW });
    const onPause = vi.fn();
    const onStartAgentWait = vi.fn();
    const handlers = { onPause, onStartAgentWait };
    const { rerender } = render(<Session {...props(roomWith({ since: NOW }))} {...handlers} />);
    rerender(<Session {...props(roomWith({}))} {...handlers} />);
    act(() => void vi.advanceTimersByTime(AGENT_WAIT_PRESS_GUARD_MS - 1));
    expect(button("一時停止")).toBeEnabled();
    fireEvent.click(button("一時停止")!);
    fireEvent.click(button(AGENT_WAIT_TEXT.startButton)!);
    expect(onPause).not.toHaveBeenCalled();
    expect(onStartAgentWait).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(1));
    fireEvent.click(button("一時停止")!);
    fireEvent.click(button(AGENT_WAIT_TEXT.startButton)!);
    expect(onPause).toHaveBeenCalledTimes(1);
    expect(onStartAgentWait).toHaveBeenCalledTimes(1);
  });

  it("待ちが始まった直後の「待ちを終える」も受けない", () => {
    vi.useFakeTimers({ now: NOW });
    const onEndAgentWait = vi.fn();
    const { rerender } = render(<Session {...props(roomWith({}))} onEndAgentWait={onEndAgentWait} />);
    rerender(<Session {...props(roomWith({ since: NOW }))} onEndAgentWait={onEndAgentWait} />);
    fireEvent.click(button(AGENT_WAIT_TEXT.endButton)!);
    expect(onEndAgentWait).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(AGENT_WAIT_PRESS_GUARD_MS));
    fireEvent.click(button(AGENT_WAIT_TEXT.endButton)!);
    expect(onEndAgentWait).toHaveBeenCalledTimes(1);
  });
});

describe("5 分の知らせ（途中から・繋ぎ直し・時計の補正）", () => {
  /** 読み上げの中身が長い待ちの文に変わった回数を数えながら、時間を進める */
  function listen() {
    const heard: string[] = [];
    let last = "";
    const note = () => {
      const s = statuses();
      if (s !== last && s.includes(AGENT_WAIT_TEXT.longNotice)) heard.push(s);
      last = s;
    };
    const pass = (seconds: number) => {
      for (let i = 0; i < seconds; i++) {
        act(() => void vi.advanceTimersByTime(1000));
        note();
      }
    };
    return { heard, note, pass };
  }

  it("時計の補正が後から届いて境目を行き来しても、同じ待ちでは 1 回だけ", () => {
    vi.useFakeTimers({ now: NOW });
    const room = roomWith({ since: NOW - 25_000 - 270_000 });
    const { heard, note, pass } = listen();
    const { rerender } = render(<Session {...props(room)} clockOffset={0} />);
    note();
    pass(10);
    rerender(<Session {...props(room)} clockOffset={-25_000} />);
    note();
    pass(30);
    expect(heard).toHaveLength(1);
  });

  it("切れている間に始まって 5 分を超えた待ちは、待ちの最中であることと超えたことの両方を伝える", () => {
    vi.useFakeTimers({ now: NOW });
    const { rerender } = render(<Session {...props(roomWith({}))} />);
    rerender(<Session {...props(roomWith({ since: NOW - 360_000 }))} />);
    expect(statuses()).toContain(AGENT_WAIT_TEXT.announceStarted);
    expect(statuses()).toContain(AGENT_WAIT_TEXT.longNotice);
  });

  it("5 分を超えた待ちに途中から入っても、両方を伝える", () => {
    vi.useFakeTimers({ now: NOW });
    render(<Session {...props(roomWith({ since: NOW - 360_000 }))} />);
    expect(statuses()).toContain(AGENT_WAIT_TEXT.announceStarted);
    expect(statuses()).toContain(AGENT_WAIT_TEXT.longNotice);
  });

  it("次の待ちが 5 分を超えたら、また 1 回知らせる", () => {
    vi.useFakeTimers({ now: NOW });
    const { heard, pass } = listen();
    const { rerender } = render(<Session {...props(roomWith({}))} />);
    rerender(<Session {...props(roomWith({ since: NOW - 299_000 }))} />);
    pass(3);
    rerender(<Session {...props(roomWith({}))} />);
    rerender(<Session {...props(roomWith({ since: Date.now() - 299_000 }))} />);
    pass(3);
    expect(heard).toHaveLength(2);
  });
});
