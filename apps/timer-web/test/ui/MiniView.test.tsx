/**
 * ミニ表示（Document Picture-in-Picture・#736）。セッション画面の見せ方の区画から開く小さな窓。
 *
 * - 対応ブラウザでだけ「ミニ表示で出す」を出す（非対応へ代わりの道を作らない・`docs/adr/0038` 追記の決定 3）
 * - 窓に出すのは残り時間・いまのドライバー・次の人・状態の札（急ぎ・交代待ちの過ぎた時間も）。判断は `glanceOf`
 * - 押せるのは一時停止・再開とスキップ（休憩・時間リセット・延長は置かない）。送るものはメインの画面と同じ（#768 でスキップを足した）
 * - 窓のタイマーで、表示の秒が変わる境目に描き直す（元のタブが裏で間引かれても進む）
 * - セッション画面を外したら窓も閉じる
 *
 * 窓の API（`window.documentPictureInPicture`）の差し替え方は、うちわけの `track-display.test.tsx` に倣う。
 *
 * @requirements #736
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import React from "react";
import type { ExtensionPolicy, Room, SessionConfig } from "@tasuki/timer-core";
import { Session } from "../../src/ui/Session.js";
import { MiniView } from "../../src/ui/components/MiniView.js";
import { DISPLAY_TEXT } from "../../src/ui/display-text.js";
import { MINI_TEXT } from "../../src/ui/mini-text.js";
import { GLANCE_TEXT } from "../../src/ui/glance-view.js";
import { aRoomView } from "../support/room-view.js";

const NOW = 1_000_000;
const ELAPSED_BREAK: Partial<SessionConfig> = { break: { trigger: "elapsed", every: 60, mode: "auto" } };

interface Opts {
  running?: boolean;
  paused?: boolean;
  left?: number;
  overdue?: number;
  onBreak?: boolean;
  policy?: ExtensionPolicy["kind"];
}

/** 3 人・5 分の部屋（`Display.test.tsx` と同じ形）。 */
function roomWith(o: Opts = {}): Room {
  const running = o.running ?? !o.paused;
  const left = o.overdue !== undefined ? 0 : (o.left ?? 200);
  const anchor = o.overdue !== undefined ? NOW - o.overdue * 1000 : NOW;
  return aRoomView({
    code: "ROOM01",
    phase: "session",
    config: {
      intervalMinutes: 5,
      extension: { kind: o.policy ?? "free", minutes: 1, perTurn: 1 },
      ...(o.onBreak ? ELAPSED_BREAK : {}),
    },
    memberNames: ["Alice", "Bob", "Carol"],
    participants: [
      { participantId: "a", displayName: "Alice", presence: "online", joinedAt: 0 },
      { participantId: "b", displayName: "Bob", presence: "online", joinedAt: 0 },
      { participantId: "c", displayName: "Carol", presence: "online", joinedAt: 0 },
    ],
    session: {
      rotation: ["a", "b", "c"],
      currentIndex: 0,
      isPaused: o.paused === true,
      driverCounts: [0, 0, 0],
      ...(o.onBreak ? { break: { since: NOW - 30_000, suggestedAtSwitches: null, suggestedAtElapsedMs: null } } : {}),
      extension: { usedThisTurn: 0, secondsThisTurn: 0, totalCount: 0, totalSeconds: 0 },
    } as Partial<Room["session"]>,
    clock: {
      running,
      intervalSeconds: 300,
      anchorServerTime: anchor,
      secondsLeftAtAnchor: left,
      ...(o.overdue !== undefined ? { overtimeSecondsAtAnchor: 0 } : {}),
    },
  });
}

const noop = () => {};
function sessionProps(room: Room, over: { onSkip?: () => void; onPause?: () => void; onResume?: () => void } = {}) {
  return {
    room,
    participantId: "a",
    onSkip: noop, onPause: noop, onResume: noop, onRestartTimer: noop, onComplete: noop, onAbort: noop,
    onReset: noop, onRenameParticipant: noop, onStartBreak: noop, onEndBreak: noop, onExtend: noop,
    onDriverSkip: noop, onDriverResume: noop, onDriverAssign: noop, onAddProxy: noop, onHandoffNoteSet: noop,
    ...over,
  };
}

/** 偽のミニ表示の窓。`close()` は本物と同じく `pagehide` を起こす。 */
function fakeMini() {
  const events = new EventTarget();
  const doc = document.implementation.createHTMLDocument("mini");
  const win = {
    document: doc,
    close: vi.fn(() => events.dispatchEvent(new Event("pagehide"))),
    focus: vi.fn(),
    addEventListener: (type: string, fn: EventListener, opts?: AddEventListenerOptions) => events.addEventListener(type, fn, opts),
    removeEventListener: (type: string, fn: EventListener) => events.removeEventListener(type, fn),
  };
  // 窓の文書でも testing-library が使えるよう、`defaultView` は jsdom の window を指す
  Object.defineProperty(doc, "defaultView", { value: window });
  return { win, doc };
}

function stubMiniWindowApi(win: unknown): void {
  Object.defineProperty(window, "documentPictureInPicture", { configurable: true, value: { requestWindow: vi.fn().mockResolvedValue(win) } });
}

beforeEach(() => {
  vi.spyOn(Date, "now").mockReturnValue(NOW);
  Reflect.deleteProperty(window, "documentPictureInPicture");
});

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(window, "documentPictureInPicture");
});

/** 対応ブラウザでセッション画面を描き、「ミニ表示で出す」を押して窓を開く。 */
async function openMini(room: Room, over: { onSkip?: () => void; onPause?: () => void; onResume?: () => void } = {}) {
  const mini = fakeMini();
  stubMiniWindowApi(mini.win);
  const utils = render(<Session {...sessionProps(room, over)} />);
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: MINI_TEXT.open }));
  });
  return { ...utils, ...mini, panel: within(mini.doc.body) };
}

describe("ミニ表示の口（見せ方の区画）", () => {
  it("Given 非対応のブラウザ / When セッション画面を描く / Then 「ミニ表示で出す」は DOM に無い（代わりの道も無い）", () => {
    render(<Session {...sessionProps(roomWith())} />);
    expect(screen.queryByRole("button", { name: MINI_TEXT.open })).toBeNull();
    expect(screen.queryByRole("button", { name: MINI_TEXT.close })).toBeNull();
  });

  it("Given 対応のブラウザ / When セッション画面を描く / Then 見せ方の区画に「ミニ表示で出す」を出す", () => {
    stubMiniWindowApi(fakeMini().win);
    render(<Session {...sessionProps(roomWith())} />);
    const region = screen.getByRole("region", { name: "見せ方" });
    expect(within(region).getByRole("button", { name: MINI_TEXT.open })).toBeInTheDocument();
  });

  it("Given 対応 / When 押す / Then 窓を頼み、窓の描画先は timer の CSS が効くクラス名を持ち、ボタンは「閉じる」に変わる", async () => {
    const { doc, panel } = await openMini(roomWith());
    const requestWindow = (window as unknown as { documentPictureInPicture: { requestWindow: ReturnType<typeof vi.fn> } })
      .documentPictureInPicture.requestWindow;
    expect(requestWindow).toHaveBeenCalledTimes(1);
    expect(doc.body.querySelector(".timer-mini-root")?.contains(panel.getByRole("timer"))).toBe(true);
    expect(screen.getByRole("button", { name: MINI_TEXT.close })).toBeInTheDocument();
  });

  it("Given 開いている / When 「ミニ表示を閉じる」を押す / Then 窓を閉じ、ボタンは「出す」に戻る", async () => {
    const { win } = await openMini(roomWith());
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: MINI_TEXT.close }));
    });
    expect(win.close).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: MINI_TEXT.open })).toBeInTheDocument();
  });

  it("Given 開いている / When 「ルーム」タブへ移って「セッション」タブへ戻る / Then 窓は開いたままで、中身も描かれ、ボタンは「閉じる」のまま", async () => {
    // 敵対的レビュー（#736）: 選ばれていないタブの中身は外れるので、窓をタブの中で持つと、タブを替えただけで窓が閉じた
    const { win, panel } = await openMini(roomWith());
    act(() => {
      fireEvent.click(screen.getByRole("tab", { name: "ルーム" }));
    });
    expect(win.close).not.toHaveBeenCalled();
    expect(panel.getByRole("timer")).toBeInTheDocument();
    act(() => {
      fireEvent.click(screen.getByRole("tab", { name: "セッション" }));
    });
    expect(win.close).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: MINI_TEXT.close })).toBeInTheDocument();
  });

  it("Given 開いている / When セッション画面を外す / Then 窓を閉じる", async () => {
    const { win, unmount } = await openMini(roomWith());
    unmount();
    expect(win.close).toHaveBeenCalled();
  });
});

describe("ミニ表示の中身", () => {
  it("Given 走っているセッション / When 窓を開く / Then 残り時間・いまのドライバー・次の人・進行中の札を出す", async () => {
    const { panel } = await openMini(roomWith({ left: 125 }));
    const timer = panel.getByRole("timer");
    expect(timer).toHaveTextContent("02:05");
    expect(timer).toHaveAttribute("aria-live", "off");
    expect(panel.getByText(GLANCE_TEXT.running)).toBeInTheDocument();
    expect(panel.getByTestId("mini-driver")).toHaveTextContent("Alice");
    expect(panel.getByTestId("mini-next")).toHaveTextContent("Bob");
  });

  it("Given 残り 10 秒 / When 窓を開く / Then 「残りわずか」の札を文字で出し、残り時間に data-urgent を立てる", async () => {
    const { panel } = await openMini(roomWith({ left: 10 }));
    expect(panel.getByText(GLANCE_TEXT.urgent)).toBeInTheDocument();
    expect(panel.getByRole("timer")).toHaveAttribute("data-urgent");
  });

  it("Given 一時停止中 / When 窓を開く / Then 一時停止中の札を出し、残り時間に data-paused を立てる", async () => {
    const { panel } = await openMini(roomWith({ paused: true, running: false }));
    expect(panel.getByText(GLANCE_TEXT.paused)).toBeInTheDocument();
    expect(panel.getByRole("timer")).toHaveAttribute("data-paused");
  });

  it("Given 交代の時刻を 65 秒過ぎた / When 窓を開く / Then 交代待ちの札を出し、過ぎた時間を主役（role=timer）にして 00:00 は出さない", async () => {
    const { panel } = await openMini(roomWith({ policy: "wait", overdue: 65 }));
    expect(panel.getByText(GLANCE_TEXT.waitingSwitch)).toBeInTheDocument();
    const timer = panel.getByRole("timer");
    expect(timer).toHaveTextContent("+1:05");
    expect(timer).toHaveTextContent(DISPLAY_TEXT.overtime);
    expect(timer).not.toHaveTextContent("00:00");
    expect(panel.getByTestId("mini-overtime")).toHaveTextContent("+1:05");
    expect(panel.queryByText("00:00")).toBeNull();
  });

  it("Given 交代の時刻を 10 分過ぎた / When 窓を開く / Then 数字の長さ（data-length）は過ぎた時間（+10:05 の 6 字）で決まる", async () => {
    const { panel } = await openMini(roomWith({ policy: "wait", overdue: 605 }));
    expect(panel.getByRole("timer")).toHaveAttribute("data-length", "6");
  });

  it("Given 交代待ちでない / When 窓を開く / Then 過ぎた時間は出さない", async () => {
    const { panel } = await openMini(roomWith({ left: 200 }));
    expect(panel.queryByTestId("mini-overtime")).toBeNull();
  });

  it("Given 残りが 0（時間切れ）で走っている / When 窓を開く / Then 状態の札は「時間切れ」の 1 つだけ（「進行中」「残りわずか」と並べて矛盾させない）", async () => {
    const { panel, doc } = await openMini(roomWith({ left: 0 }));
    expect(panel.getByText(GLANCE_TEXT.timeUp)).toBeInTheDocument();
    expect(panel.queryByText(GLANCE_TEXT.running)).toBeNull();
    expect(panel.queryByText(GLANCE_TEXT.urgent)).toBeNull();
    expect(panel.getByRole("timer")).toHaveAttribute("data-urgent");
    expect(doc.body.querySelector(".timer-mini")).toHaveAttribute("data-timeup");
  });

  it("Given 残りが 10 秒 / When 窓を開く / Then 状態の札は「進行中」で、補助の印「残りわずか」を添える（時間切れではないので矛盾しない）", async () => {
    const { panel, doc } = await openMini(roomWith({ left: 10 }));
    expect(panel.getAllByText(GLANCE_TEXT.running)).toHaveLength(1);
    expect(panel.getAllByText(GLANCE_TEXT.urgent)).toHaveLength(1);
    expect(panel.queryByText(GLANCE_TEXT.timeUp)).toBeNull();
    expect(doc.body.querySelector(".timer-mini")).not.toHaveAttribute("data-timeup");
  });

  it("Given 交代待ち / When 窓を開く / Then 「交代の時刻から」を目に見える添え書きとして数字の下に出す（読み上げ専用の字だけにしない）", async () => {
    // 実画面（#768 のレビュー）: 読み上げ専用（ui-visually-hidden）の字だけで、目には「+1:05」だけが見えた（設計 D3 は見える添え書き）
    const { doc } = await openMini(roomWith({ policy: "wait", overdue: 65 }));
    const since = doc.body.querySelector(".timer-mini-since");
    expect(since).not.toBeNull();
    expect(since).toHaveTextContent(DISPLAY_TEXT.overtime);
    expect(since?.closest(".ui-visually-hidden"), "読み上げ専用の箱の中にある").toBeNull();
    expect(since, "hidden 属性で隠さない").not.toHaveAttribute("hidden");
    // 軌道（装飾）は出さず、同じ行をこの字が使う
    expect(doc.body.querySelector(".timer-mini-rail")).toBeNull();
    // 読み上げは role=timer の前置きが持つので、添え書きは読み上げから外す（重ねて読ませない）
    expect(since).toHaveAttribute("aria-hidden", "true");
  });

  it("Given 交代待ちでない / When 窓を開く / Then 添え書きは出さず、持ち時間の軌道を出す", async () => {
    const { doc } = await openMini(roomWith({ left: 200 }));
    expect(doc.body.querySelector(".timer-mini-since")).toBeNull();
    expect(doc.body.querySelector(".timer-mini-rail")).not.toBeNull();
  });

  it("Given 5 分のうち 3 分 45 秒が残っている / When 窓を開く / Then 持ち時間の軌道（装飾・読み上げ対象外）を 75% で描く", async () => {
    const { doc } = await openMini(roomWith({ left: 225 }));
    const rail = doc.body.querySelector(".timer-mini-rail");
    expect(rail).not.toBeNull();
    expect(rail).toHaveAttribute("aria-hidden", "true");
    expect((rail?.firstElementChild as HTMLElement).style.width).toBe("75%");
  });

  it("Given 一時停止中 / When 窓を開く / Then 窓の根が data-state=paused を持つ（軌道の点線・伏せ札の模様はこの印で切り替える）", async () => {
    const { doc } = await openMini(roomWith({ paused: true, running: false, left: 150 }));
    expect(doc.body.querySelector(".timer-mini")).toHaveAttribute("data-state", "paused");
  });

  it("Given 走っているセッション / When 窓を開く / Then 押せるのは一時停止とスキップの 2 つだけで、休憩・時間リセット・延長は無い", async () => {
    const { doc, panel } = await openMini(roomWith());
    const buttons = panel.getAllByRole("button");
    expect(buttons.map((b) => b.textContent?.trim())).toEqual([MINI_TEXT.pause, MINI_TEXT.skip]);
    expect(doc.body.querySelectorAll("button, a[href], input, select, textarea")).toHaveLength(2);
    expect(panel.queryByRole("button", { name: /休憩|時間リセット|延長|完成|中断/ })).toBeNull();
  });
});

describe("ミニ表示の一時停止・再開", () => {
  it("Given 走っている / When 窓の［一時停止］を押す / Then onPause を 1 回呼び、onResume は呼ばない", async () => {
    const onPause = vi.fn();
    const onResume = vi.fn();
    const { panel } = await openMini(roomWith(), { onPause, onResume });
    fireEvent.click(panel.getByRole("button", { name: MINI_TEXT.pause }));
    expect(onPause).toHaveBeenCalledTimes(1);
    expect(onResume).not.toHaveBeenCalled();
  });

  it("Given 一時停止中 / When 窓の［再開］を押す / Then onResume を 1 回呼び、onPause は呼ばない", async () => {
    const onPause = vi.fn();
    const onResume = vi.fn();
    const { panel } = await openMini(roomWith({ paused: true, running: false }), { onPause, onResume });
    fireEvent.click(panel.getByRole("button", { name: MINI_TEXT.resume }));
    expect(onResume).toHaveBeenCalledTimes(1);
    expect(onPause).not.toHaveBeenCalled();
  });

  it("Given 止まっていて一時停止でもない / When 窓を開く / Then 再開を出すが押せない（メインの画面と同じ出し分け）", async () => {
    const { panel } = await openMini(roomWith({ running: false }));
    expect(panel.getByRole("button", { name: MINI_TEXT.resume })).toBeDisabled();
    expect(panel.queryByRole("button", { name: MINI_TEXT.pause })).toBeNull();
  });

  it("Given 休憩中（時計は止まり一時停止） / When 窓を開く / Then 休憩中の札を出し、再開は押せない（休憩の終わりはメインの覆いで行う）", async () => {
    const onResume = vi.fn();
    const { panel } = await openMini(roomWith({ onBreak: true, paused: true, running: false }), { onResume });
    expect(panel.getByText(GLANCE_TEXT.onBreak)).toBeInTheDocument();
    const button = panel.getByRole("button", { name: MINI_TEXT.resume });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onResume).not.toHaveBeenCalled();
  });

  it("Given 休憩中（時計は走ったまま届いた） / When 窓を開く / Then 一時停止も押せない", async () => {
    const onPause = vi.fn();
    const { panel } = await openMini(roomWith({ onBreak: true }), { onPause });
    const button = panel.getByRole("button", { name: MINI_TEXT.pause });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onPause).not.toHaveBeenCalled();
  });
});

describe("ミニ表示のスキップ（#768）", () => {
  it("Given 走っている / When 窓の［スキップ］を押す / Then onSkip を 1 回呼び、onPause・onResume は呼ばない", async () => {
    const onSkip = vi.fn();
    const onPause = vi.fn();
    const onResume = vi.fn();
    const { panel } = await openMini(roomWith(), { onSkip, onPause, onResume });
    fireEvent.click(panel.getByRole("button", { name: MINI_TEXT.skip }));
    expect(onSkip).toHaveBeenCalledTimes(1);
    expect(onPause).not.toHaveBeenCalled();
    expect(onResume).not.toHaveBeenCalled();
  });

  it("Given 交代待ち（時間切れから 65 秒） / When 窓の［スキップ］を押す / Then 押せて onSkip を呼ぶ（窓だけで交代が進む）", async () => {
    const onSkip = vi.fn();
    const { panel } = await openMini(roomWith({ policy: "wait", overdue: 65 }), { onSkip });
    const skip = panel.getByRole("button", { name: MINI_TEXT.skip });
    expect(skip).toBeEnabled();
    fireEvent.click(skip);
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it("Given 一時停止中（時計が止まっている） / When 窓を開く / Then スキップは押せない（メインの画面と同じ・!running で無効）", async () => {
    const onSkip = vi.fn();
    const { panel } = await openMini(roomWith({ paused: true, running: false }), { onSkip });
    const skip = panel.getByRole("button", { name: MINI_TEXT.skip });
    expect(skip).toBeDisabled();
    fireEvent.click(skip);
    expect(onSkip).not.toHaveBeenCalled();
  });

  it("Given 休憩中（時計は走ったまま届いた） / When 窓を開く / Then スキップも押せない（休憩の終わりはメインの覆いで行う）", async () => {
    const onSkip = vi.fn();
    const { panel } = await openMini(roomWith({ onBreak: true }), { onSkip });
    const skip = panel.getByRole("button", { name: MINI_TEXT.skip });
    expect(skip).toBeDisabled();
    fireEvent.click(skip);
    expect(onSkip).not.toHaveBeenCalled();
  });

  it("Given 休憩中（時計は止まり一時停止） / When 窓を開く / Then 一時停止・再開もスキップも、どちらも押せない", async () => {
    const { panel } = await openMini(roomWith({ onBreak: true, paused: true, running: false }));
    const buttons = panel.getAllByRole("button");
    expect(buttons).toHaveLength(2);
    for (const b of buttons) expect(b).toBeDisabled();
  });
});

describe("ミニ表示の描き直し", () => {
  /**
   * 窓の文書の `defaultView` を、元の window と別の偽の窓にする。描き直しの予約がどちらのタイマーに載ったかを見分ける。
   * 元のタブが裏にあると、元の window のタイマーは間引かれる（窓は表に出ている）。
   */
  function fakeWindowWithTimer() {
    const doc = document.implementation.createHTMLDocument("mini");
    const pending: Array<{ fn: () => void; ms: number }> = [];
    const win = {
      setTimeout: vi.fn((fn: () => void, ms: number) => {
        pending.push({ fn, ms });
        return pending.length;
      }),
      clearTimeout: vi.fn(),
    };
    Object.defineProperty(doc, "defaultView", { value: win });
    const container = doc.createElement("div");
    doc.body.appendChild(container);
    return { container, win, pending };
  }

  it("Given 走っている・次の秒の境目まで 0.1 秒 / When 窓のタイマーが境目で鳴る / Then 窓のタイマーで予約し、その境目で残りが 1 秒減る", () => {
    // Given: 残り 200 秒の時点から 0.9 秒たった（表示は切り上げで 03:20。次の境目まで 0.1 秒）
    let now = NOW + 900;
    vi.mocked(Date.now).mockImplementation(() => now);
    const { container, win, pending } = fakeWindowWithTimer();
    render(<MiniView container={container} room={roomWith({ left: 200 })} clockOffset={0} onSkip={noop} onPause={noop} onResume={noop} />);
    expect(container.querySelector("[role=timer]")?.textContent).toContain("03:20");

    // Then: 予約は窓のタイマーで、境目（0.1 秒）の少し後
    expect(win.setTimeout).toHaveBeenCalled();
    const first = pending[pending.length - 1]!;
    expect(first.ms).toBeGreaterThanOrEqual(100);
    expect(first.ms).toBeLessThan(200);

    // When: 境目を過ぎて鳴る
    now = NOW + 1_005;
    act(() => first.fn());

    // Then
    expect(container.querySelector("[role=timer]")?.textContent).toContain("03:19");
    // 次の予約も窓のタイマーで、次の境目（ほぼ 1 秒後）
    const second = pending[pending.length - 1]!;
    expect(second).not.toBe(first);
    expect(second.ms).toBeGreaterThan(900);
    expect(second.ms).toBeLessThanOrEqual(1_000 + 10);
  });

  it("Given サーバーとの時刻差 / When 描く / Then 残りは clockOffset を足した時刻で引く（Session と同じ）", () => {
    const { container } = fakeWindowWithTimer();
    render(<MiniView container={container} room={roomWith({ left: 200 })} clockOffset={10_000} onSkip={noop} onPause={noop} onResume={noop} />);
    expect(container.querySelector("[role=timer]")?.textContent).toContain("03:10");
  });

  it("Given 止まっている / When 描く / Then 描き直しを予約しない", () => {
    const { container, win } = fakeWindowWithTimer();
    render(<MiniView container={container} room={roomWith({ paused: true, running: false })} clockOffset={0} onSkip={noop} onPause={noop} onResume={noop} />);
    expect(win.setTimeout).not.toHaveBeenCalled();
  });
});
