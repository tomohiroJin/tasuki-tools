/**
 * Session × 時間切れのルール（#742）
 *
 * ルールの 1 行・足す操作（残り 60 秒を切ったら）・使い切り・時間リセットの可否・「交代を待つ」で過ぎた時間・足した知らせ。
 * 項目の無い旧サーバーの snapshot では、今までと同じ画面になる（ルール・足す操作・添え書きのどれも出ない）。
 *
 * @requirements #742
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";

vi.mock("../../src/platform/sound.js", () => ({ playChime: vi.fn(), vibrateSwitch: vi.fn() }));

import { playChime } from "../../src/platform/sound.js";
import { Session } from "../../src/ui/Session.js";
import type { ExtensionPolicy, Participant, Room } from "@tasuki/timer-core";
import { aRoomView } from "../support/room-view.js";
import { DEFAULT_NOTIFY_PREFERENCES, saveNotifyPreferences } from "../../src/prefs/local-prefs.js";

const policy = (kind: ExtensionPolicy["kind"], minutes = 1, perTurn = 1): ExtensionPolicy => ({ kind, minutes, perTurn });

interface Opts {
  policy?: ExtensionPolicy;
  /** 旧サーバーの snapshot（session.extension も config.extension も無い） */
  legacy?: boolean;
  /** アンカー時点の残り（秒）。アンカーは「いま」 */
  left?: number;
  /** 時間切れから何秒過ぎたか（アンカーをその分だけ過去に置く。left は 0 にする） */
  overdue?: number;
  paused?: boolean;
  usedThisTurn?: number;
  secondsThisTurn?: number;
  totalCount?: number;
  totalSeconds?: number;
  currentIndex?: number;
}

const participant = (id: string, name: string): Participant => ({ participantId: id, displayName: name, presence: "online", joinedAt: 0 });

function roomWith(o: Opts = {}): Room {
  const left = o.overdue !== undefined ? 0 : (o.left ?? 200);
  const anchor = Date.now() - (o.overdue !== undefined ? Math.round(o.overdue * 1000) + 200 : 0);
  const paused = o.paused === true;
  return aRoomView({
    code: "AA0001",
    config: { intervalMinutes: 5, ...(o.legacy ? {} : { extension: o.policy ?? policy("free") }) },
    memberNames: ["Alice", "Bob"],
    session: {
      rotation: ["p-alice", "p-bob"],
      driverCounts: [0, 0],
      currentIndex: o.currentIndex ?? 0,
      isPaused: paused,
      ...(o.legacy
        ? {}
        : {
            extension: {
              usedThisTurn: o.usedThisTurn ?? 0,
              secondsThisTurn: o.secondsThisTurn ?? 0,
              totalCount: o.totalCount ?? 0,
              totalSeconds: o.totalSeconds ?? 0,
            },
          }),
    },
    clock: { running: !paused, anchorServerTime: anchor, secondsLeftAtAnchor: left, intervalSeconds: 300 },
    phase: "session",
    participants: [participant("p-alice", "Alice"), participant("p-bob", "Bob")],
  });
}

const noop = () => {};
function props(room: Room, extra: Record<string, unknown> = {}) {
  return {
    room,
    participantId: "p-alice",
    onSkip: noop, onPause: noop, onResume: noop, onRestartTimer: noop, onComplete: noop, onAbort: noop,
    onReset: noop, onRenameParticipant: noop, onStartBreak: noop, onEndBreak: noop,
    onDriverSkip: noop, onDriverResume: noop, onDriverAssign: noop, onAddProxy: noop, onHandoffNoteSet: noop,
    onExtend: noop,
    ...extra,
  };
}

const extendButton = () => screen.queryByRole("button", { name: /時間を\d分足す/ });
const restartButton = () => screen.getByRole("button", { name: /時間リセット/ }) as HTMLButtonElement;
const actionBand = (container: HTMLElement) => container.querySelector(".session-actions") as HTMLElement;

// 通知を入にしておく（初回ヒントの role="status" が出ず、足した知らせの音も鳴る）
beforeEach(() => {
  vi.clearAllMocks();
  saveNotifyPreferences({ ...DEFAULT_NOTIFY_PREFERENCES, enabled: true });
});
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("Session × ルールの 1 行", () => {
  it("Given 回数を決めて足す / When 描く / Then 全員の画面にルールの 1 行が出る", () => {
    render(<Session {...props(roomWith({ policy: policy("limited", 2, 3) }))} />);
    expect(screen.getByText("時間切れのルール：回数を決めて足す（1回2分・1人の番で3回まで）")).toBeTruthy();
  });

  it("Given 旧サーバー（項目が無い） / When 描く / Then ルールも足す操作も出ない", () => {
    render(<Session {...props(roomWith({ legacy: true, left: 20 }))} />);
    expect(screen.queryByText(/時間切れのルール/)).toBeNull();
    expect(extendButton()).toBeNull();
  });
});

describe("Session × 足す操作", () => {
  it("Given 自由に足す・残り 30 秒 / When 描く / Then 「+1 分」が出る", () => {
    render(<Session {...props(roomWith({ left: 30 }))} />);
    expect(extendButton()?.textContent).toBe("+1 分");
  });

  it("Given 自由に足す・残り 3 分 / When 描く / Then 出さない（60 秒を切ってから）", () => {
    render(<Session {...props(roomWith({ left: 180 }))} />);
    expect(extendButton()).toBeNull();
  });

  it("Given 一時停止中の残り 30 秒 / When 描く / Then 出す", () => {
    render(<Session {...props(roomWith({ left: 30, paused: true }))} />);
    expect(extendButton()).not.toBeNull();
  });

  it.each(["forbid", "wait"] as const)("Given %s・残り 30 秒 / When 描く / Then 出さない", (kind) => {
    render(<Session {...props(roomWith({ policy: policy(kind), left: 30 }))} />);
    expect(extendButton()).toBeNull();
  });

  it("Given 回数を決めて足す・あと 2 回 / When 描く / Then 「この番であと2回」を添える", () => {
    render(<Session {...props(roomWith({ policy: policy("limited", 1, 3), usedThisTurn: 1, left: 30 }))} />);
    expect(screen.getByText("この番であと2回")).toBeTruthy();
  });

  it("Given 使い切った / When 描く / Then 操作は出さず「この番の分は使い切りました」", () => {
    render(<Session {...props(roomWith({ policy: policy("limited", 1, 1), usedThisTurn: 1, left: 30 }))} />);
    expect(extendButton()).toBeNull();
    expect(screen.getByText("この番の分は使い切りました")).toBeTruthy();
  });

  it("Given 押したのは運転者でない Bob / When +1 分を押す / Then 押した人でなく、いまの運転者（Alice）の席で送る", async () => {
    // Given
    const onExtend = vi.fn();
    render(<Session {...props(roomWith({ left: 30 }), { participantId: "p-bob", onExtend })} />);
    // When
    await userEvent.click(screen.getByRole("button", { name: "時間を1分足す" }));
    // Then
    expect(onExtend).toHaveBeenCalledWith("p-alice");
  });

  it("Given 次の運転者（Bob）の番 / When +1 分を押す / Then Bob の席で送る", async () => {
    const onExtend = vi.fn();
    render(<Session {...props(roomWith({ left: 30, currentIndex: 1 }), { onExtend })} />);
    await userEvent.click(screen.getByRole("button", { name: "時間を1分足す" }));
    expect(onExtend).toHaveBeenCalledWith("p-bob");
  });

  it("Given 足す操作のあるセッション / When 操作の帯を見る / Then 帯の数は変わらず、足す操作は帯の外にある", () => {
    // Given
    const without = render(<Session {...props(roomWith({ legacy: true, left: 30 }))} />);
    const before = actionBand(without.container).children.length;
    without.unmount();
    // When
    const { container } = render(<Session {...props(roomWith({ left: 30 }))} />);
    // Then
    expect(actionBand(container).children.length).toBe(before);
    expect(actionBand(container).contains(extendButton())).toBe(false);
  });

  it("Given 足した直後（間隔 5 分に 1 分足した 330 秒） / When 描く / Then 残りの数字は間隔を超えて出る", () => {
    render(<Session {...props(roomWith({ policy: policy("free"), left: 330, secondsThisTurn: 60, usedThisTurn: 1 }))} />);
    expect(screen.getByRole("timer").getAttribute("aria-label")).toBe("残り時間 05:30");
  });

  it("Given 足した記録の無い番に 330 秒 / When 描く / Then 間隔で抑える（旧画面と同じ）", () => {
    render(<Session {...props(roomWith({ legacy: true, left: 330 }))} />);
    expect(screen.getByRole("timer").getAttribute("aria-label")).toBe("残り時間 05:00");
  });
});

describe("Session × 時間リセット", () => {
  it.each(["forbid", "limited"] as const)("Given %s / When 描く / Then 押せず、理由を添える", (kind) => {
    render(<Session {...props(roomWith({ policy: policy(kind) }))} />);
    expect(restartButton().disabled).toBe(true);
    expect(screen.getAllByText("このルールでは時間リセットは使えません").length).toBeGreaterThanOrEqual(1);
  });

  it.each(["wait", "free"] as const)("Given %s / When 描く / Then 押せて、添え書きは出ない", (kind) => {
    render(<Session {...props(roomWith({ policy: policy(kind) }))} />);
    expect(restartButton().disabled).toBe(false);
    expect(screen.queryByText("このルールでは時間リセットは使えません")).toBeNull();
  });

  it("Given 旧サーバー / When 描く / Then 今までどおり押せる", () => {
    render(<Session {...props(roomWith({ legacy: true }))} />);
    expect(restartButton().disabled).toBe(false);
  });

  it("Given 足さない・一時停止中 / When 描く / Then 一時停止（再開）は残る", () => {
    render(<Session {...props(roomWith({ policy: policy("forbid"), paused: true }))} />);
    expect((screen.getByRole("button", { name: /再開/ }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("Session × 交代を待つ（過ぎた時間）", () => {
  it("Given 交代を待つ・時間切れから 83 秒 / When 描く / Then 過ぎた時間・交代を待っています・交代するが出る", () => {
    render(<Session {...props(roomWith({ policy: policy("wait"), overdue: 83 }))} />);
    expect(screen.getByText("時間を過ぎています（+1:23）")).toBeTruthy();
    expect(screen.getByText("交代を待っています")).toBeTruthy();
    expect(screen.getByRole("button", { name: "交代する" })).toBeTruthy();
  });

  it("Given 時間切れの帯 / When 交代するを押す / Then スキップと同じ交代（onSkip）を呼ぶ", async () => {
    // Given
    const onSkip = vi.fn();
    render(<Session {...props(roomWith({ policy: policy("wait"), overdue: 10 }), { onSkip })} />);
    // When
    await userEvent.click(screen.getByRole("button", { name: "交代する" }));
    // Then
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it("Given 時間切れから 130 秒 / When 描く / Then 「2分を過ぎました」と印と data 属性で目立たせる", () => {
    // Given / When
    const { container } = render(<Session {...props(roomWith({ policy: policy("wait"), overdue: 130 }))} />);
    // Then
    expect(screen.getByText("2分を過ぎました")).toBeTruthy();
    expect(container.querySelector(".extension-overtime")?.getAttribute("data-tier")).toBe("alert");
    expect(container.querySelector(".extension-overtime-mark")).not.toBeNull();
  });

  it("Given 時間切れから 30 秒 / When 描く / Then 「2分を過ぎました」は出ない", () => {
    render(<Session {...props(roomWith({ policy: policy("wait"), overdue: 30 }))} />);
    expect(screen.queryByText("2分を過ぎました")).toBeNull();
  });

  it("Given 残りがある交代を待つ / When 描く / Then 帯は出ない", () => {
    render(<Session {...props(roomWith({ policy: policy("wait"), left: 100 }))} />);
    expect(screen.queryByText("交代を待っています")).toBeNull();
  });

  it.each(["forbid", "limited", "free"] as const)("Given %s で残り 0 / When 描く / Then 過ぎた時間の帯は出ない", (kind) => {
    render(<Session {...props(roomWith({ policy: policy(kind), overdue: 5 }))} />);
    expect(screen.queryByText("交代を待っています")).toBeNull();
  });
});

describe("Session × 足した知らせ", () => {
  it("Given 入り直した直後（すでに足した回数がある） / When 描く / Then 知らせは出ない", () => {
    render(<Session {...props(roomWith({ left: 100, totalCount: 2, totalSeconds: 120 }))} />);
    expect(screen.queryByText(/足しました/)).toBeNull();
    expect(playChime).not.toHaveBeenCalled();
  });

  it("Given 描いたあと / When 足した回数が増えた snapshot が届く / Then 運転者の名前つきで知らせを polite の領域に出す", () => {
    // Given
    const { rerender } = render(<Session {...props(roomWith({ left: 100 }))} />);
    // When
    rerender(<Session {...props(roomWith({ left: 160, usedThisTurn: 1, secondsThisTurn: 60, totalCount: 1, totalSeconds: 60 }))} />);
    // Then
    const notice = screen.getByText(/Aliceの番に1分足しました/);
    expect(notice.getAttribute("aria-live")).toBe("polite");
    expect(playChime).toHaveBeenCalledTimes(1);
  });

  it("Given 通知の設定が切 / When 足した回数が増える / Then 知らせは出るが音は鳴らさない", () => {
    // Given
    saveNotifyPreferences({ ...DEFAULT_NOTIFY_PREFERENCES, enabled: false });
    const { rerender } = render(<Session {...props(roomWith({ left: 100 }))} />);
    // When
    rerender(<Session {...props(roomWith({ left: 160, totalCount: 1, totalSeconds: 60 }))} />);
    // Then
    expect(screen.getByText(/Aliceの番に1分足しました/)).toBeTruthy();
    expect(playChime).not.toHaveBeenCalled();
  });

  it("Given 知らせた / When 同じ snapshot で描き直す / Then 二度出さず、二度鳴らさない", () => {
    // Given
    const grown = roomWith({ left: 160, usedThisTurn: 1, secondsThisTurn: 60, totalCount: 1, totalSeconds: 60 });
    const { rerender } = render(<Session {...props(roomWith({ left: 100 }))} />);
    rerender(<Session {...props(grown)} />);
    // When
    rerender(<Session {...props(grown)} />);
    // Then
    expect(screen.getAllByText(/Aliceの番に1分足しました/)).toHaveLength(1);
    expect(playChime).toHaveBeenCalledTimes(1);
  });

  it("Given 動きを減らさない設定 / When 知らせる / Then 動きの印が付く", () => {
    const { rerender } = render(<Session {...props(roomWith({ left: 100 }))} />);
    rerender(<Session {...props(roomWith({ left: 160, totalCount: 1, totalSeconds: 60 }))} />);
    expect(screen.getByText(/Aliceの番に1分足しました/).className).toContain("extension-notice-motion");
  });

  it("Given 動きを減らす設定 / When 知らせる / Then 動きの印を付けない", () => {
    // Given
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("reduce"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const { rerender } = render(<Session {...props(roomWith({ left: 100 }))} />);
    // When
    rerender(<Session {...props(roomWith({ left: 160, totalCount: 1, totalSeconds: 60 }))} />);
    // Then
    expect(screen.getByText(/Aliceの番に1分足しました/).className).not.toContain("extension-notice-motion");
  });

  it("Given 時間切れのルールのセッション / When 描く / Then role=status の領域は増えない（既存の 1 つだけ）", () => {
    render(<Session {...props(roomWith({ policy: policy("wait"), overdue: 130 }))} />);
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });
});
