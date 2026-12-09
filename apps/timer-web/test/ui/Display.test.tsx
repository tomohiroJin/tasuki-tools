/**
 * 映す画面（`/timer/?room=CODE&view=display`・#736）の描画。
 *
 * 会議室の画面に映す読むだけの画面。残り時間（大）・いまのドライバー・次の人・状態の札を出し、
 * **押せる部品を置かない**（同一性が無いときの玄関へのリンクだけが例外）。
 * 判断は `glance-view.ts` の `glanceOf` に任せ、ここは描くだけである。
 *
 * @requirements #736
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import React from "react";
import type { ExtensionPolicy, Room } from "@tasuki/timer-core";
import { Display, type DisplayProps } from "../../src/ui/Display.js";
import { DISPLAY_TEXT } from "../../src/ui/display-text.js";
import { GLANCE_TEXT } from "../../src/ui/glance-view.js";
import { hubRoomPath } from "../../src/ui/entry.js";
import { aRoomView } from "../support/room-view.js";

const NOW = 1_000_000;
const INTERACTIVE = "button, a[href], input, select, textarea";

interface Opts {
  running?: boolean;
  paused?: boolean;
  left?: number;
  overdue?: number;
  onBreak?: boolean;
  policy?: ExtensionPolicy["kind"];
}

/** `glance-view.test.ts` と同じ形の部屋（3 人・5 分）。 */
function roomWith(o: Opts = {}): Room {
  const running = o.running ?? !o.paused;
  const left = o.overdue !== undefined ? 0 : (o.left ?? 200);
  const anchor = o.overdue !== undefined ? NOW - o.overdue * 1000 : NOW;
  return aRoomView({
    code: "ROOM01",
    phase: "session",
    config: { intervalMinutes: 5, extension: { kind: o.policy ?? "free", minutes: 1, perTurn: 1 } },
    memberNames: ["Alice", "Bob", "Carol"],
    session: {
      rotation: ["a", "b", "c"],
      currentIndex: 0,
      isPaused: o.paused === true,
      driverCounts: [0, 0, 0],
      ...(o.onBreak ? { break: { since: NOW - 30_000, suggestedAtElapsedMs: null } } : {}),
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

function props(overrides: Partial<DisplayProps> = {}): DisplayProps {
  return {
    code: "ROOM01",
    needsJoin: false,
    mode: "session",
    room: roomWith(),
    sessionLost: false,
    connectionStatus: "online",
    clockOffset: 0,
    ...overrides,
  };
}

/** 支援技術が読み上げる字（`aria-hidden="true"` の部分木を除いた字。空白は 1 つに畳む）。 */
function readAloud(node: Node): string {
  const read = (n: Node): string => {
    if (n.nodeType === Node.TEXT_NODE) return n.textContent ?? "";
    if (n instanceof Element && n.getAttribute("aria-hidden") === "true") return "";
    return [...n.childNodes].map(read).join("");
  };
  return read(node).replace(/\s+/g, " ").trim();
}

function interactiveCount(container: HTMLElement): number {
  return container.querySelectorAll(INTERACTIVE).length;
}

beforeEach(() => {
  vi.spyOn(Date, "now").mockReturnValue(NOW);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("映す画面: 進行中のセッション", () => {
  it("Given 走っているセッション / When 描く / Then 残り時間・いまのドライバー・次の人・進行中の札を出す", () => {
    // Given / When
    render(<Display {...props({ room: roomWith({ left: 125 }) })} />);

    // Then
    const timer = screen.getByRole("timer");
    expect(timer).toHaveTextContent("02:05");
    expect(timer).toHaveAttribute("aria-live", "off");
    expect(screen.getByText(GLANCE_TEXT.running)).toBeInTheDocument();
    expect(screen.getByTestId("display-driver")).toHaveTextContent("Alice");
    expect(screen.getByTestId("display-next")).toHaveTextContent("Bob");
  });

  it("Given 走っているセッション / When 描く / Then 押せる部品が 1 つも無い（一時停止のボタンも出さない）", () => {
    const { container } = render(<Display {...props()} />);
    expect(interactiveCount(container)).toBe(0);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("Given 一時停止中 / When 描く / Then 札の文字で一時停止中と分かる（色だけに頼らない）", () => {
    render(<Display {...props({ room: roomWith({ paused: true, running: false }) })} />);
    expect(screen.getByText(GLANCE_TEXT.paused)).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveAttribute("data-paused");
  });

  it("Given 残りが 10 秒 / When 描く / Then 急ぎの印（data-urgent）に加えて「残りわずか」の文字を出す", () => {
    render(<Display {...props({ room: roomWith({ left: 10 }) })} />);
    expect(screen.getByRole("timer")).toHaveAttribute("data-urgent");
    expect(screen.getByText(GLANCE_TEXT.urgent)).toBeInTheDocument();
  });

  it("Given 残りに余裕がある / When 描く / Then 急ぎの印も文字も出さない", () => {
    render(<Display {...props({ room: roomWith({ left: 120 }) })} />);
    expect(screen.getByRole("timer")).not.toHaveAttribute("data-urgent");
    expect(screen.queryByText(GLANCE_TEXT.urgent)).toBeNull();
  });

  it("Given 休憩中 / When 描く / Then 札の文字で休憩中と分かる", () => {
    render(<Display {...props({ room: roomWith({ onBreak: true, paused: true, running: false }) })} />);
    expect(screen.getByText(GLANCE_TEXT.onBreak)).toBeInTheDocument();
  });

  it("Given 「交代を待つ」で時間切れから 10 分 / When 描く / Then 数字の長さ（data-length）は過ぎた時間（+10:05 の 6 字）で決まる", () => {
    render(<Display {...props({ room: roomWith({ policy: "wait", overdue: 605 }) })} />);
    expect(screen.getByRole("timer")).toHaveAttribute("data-length", "6");
  });

  it("Given 「交代を待つ」で時間切れから 83 秒 / When 描く / Then 交代待ちの札を出し、過ぎた時間を主役（role=timer）にして 00:00 は出さない", () => {
    render(<Display {...props({ room: roomWith({ policy: "wait", overdue: 83 }) })} />);
    expect(screen.getByText(GLANCE_TEXT.waitingSwitch)).toBeInTheDocument();
    expect(screen.getByTestId("display-overtime")).toHaveTextContent("+1:23");
    const timer = screen.getByRole("timer");
    expect(timer).toHaveTextContent("+1:23");
    expect(timer).toHaveTextContent(DISPLAY_TEXT.overtime);
    expect(timer).not.toHaveTextContent("00:00");
  });

  it("Given 交代待ち / When 描く / Then 「交代の時刻から」を札の上の見出しとして目に見える字でも出す", () => {
    const { container } = render(<Display {...props({ room: roomWith({ policy: "wait", overdue: 83 }) })} />);
    const label = container.querySelector(".timer-display-overlabel");
    expect(label).toHaveTextContent(DISPLAY_TEXT.overtime);
    // 読み上げは role=timer の中の前置きが持つ（重ねて読ませない）
    expect(label).toHaveAttribute("aria-hidden", "true");
  });

  it("Given 残りが 0（時間切れ）で走っている / When 描く / Then 状態の札は「時間切れ」の 1 つだけ（「進行中」「残りわずか」と並べて矛盾させない）", () => {
    render(<Display {...props({ room: roomWith({ left: 0 }) })} />);
    expect(screen.getByText(GLANCE_TEXT.timeUp)).toBeInTheDocument();
    expect(screen.queryByText(GLANCE_TEXT.running)).toBeNull();
    expect(screen.queryByText(GLANCE_TEXT.urgent)).toBeNull();
    expect(screen.getByRole("timer")).toHaveAttribute("data-urgent");
  });

  it("Given 残りが 10 秒 / When 描く / Then 状態の札は「進行中」で、「残りわずか」は数字の上の補助の印として 1 つだけ出す", () => {
    const { container } = render(<Display {...props({ room: roomWith({ left: 10 }) })} />);
    expect(screen.getAllByText(GLANCE_TEXT.running)).toHaveLength(1);
    const marks = screen.getAllByText(GLANCE_TEXT.urgent);
    expect(marks).toHaveLength(1);
    expect(marks[0]).toBe(container.querySelector(".timer-display-overlabel"));
    expect(marks[0]).not.toHaveAttribute("aria-hidden"); // 数字の読み上げには無い語なので、読み上げからは外さない
  });

  it("Given 残り時間 / When 描く / Then 桁ごとに固定幅の箱へ入れる（Fraunces は桁の幅が揃わないので、切り替わるたびに字が動かない）", () => {
    render(<Display {...props({ room: roomWith({ left: 125 }) })} />);
    const timer = screen.getByRole("timer");
    const glyphs = [...timer.querySelectorAll(".timer-display-glyph")];
    expect(glyphs.map((g) => g.textContent)).toEqual(["0", "2", ":", "0", "5"]);
    expect(glyphs.map((g) => g.getAttribute("data-kind"))).toEqual(["digit", "digit", "colon", "digit", "digit"]);
  });

  it("Given 残り 2 分 5 秒 / When 描く / Then 読み上げは「残り時間 02:05」の 1 つの文字列で、桁ごとの箱は読み上げから外す（1 桁ずつ区切って読まれない）", () => {
    // 実画面（レビュー）: 桁を 1 つずつ別の要素にしたので、読み上げが「残り時間 0 2 : 0 5」になった
    render(<Display {...props({ room: roomWith({ left: 125 }) })} />);
    const timer = screen.getByRole("timer");
    expect(readAloud(timer)).toBe("残り時間 02:05");
    const digits = timer.querySelector(".timer-display-digits");
    expect(digits).toHaveAttribute("aria-hidden", "true");
    expect(digits?.querySelectorAll(".timer-display-glyph").length).toBe(5);
  });

  it("Given 交代待ち（83 秒過ぎ） / When 描く / Then 読み上げは「交代の時刻から +1:23」の 1 つの文字列", () => {
    render(<Display {...props({ room: roomWith({ policy: "wait", overdue: 83 }) })} />);
    expect(readAloud(screen.getByRole("timer"))).toBe("交代の時刻から +1:23");
  });

  it("Given 進行中 / When 描く / Then 札の名前は「残り時間」。Given 交代待ち / Then 「交代の時刻から」（00:00 でなく過ぎた時間が主役なので）", () => {
    const running = render(<Display {...props({ room: roomWith({ left: 125 }) })} />);
    expect(screen.getByRole("region", { name: DISPLAY_TEXT.remaining })).toBeInTheDocument();
    running.unmount();
    render(<Display {...props({ room: roomWith({ policy: "wait", overdue: 83 }) })} />);
    expect(screen.getByRole("region", { name: DISPLAY_TEXT.overtime })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: DISPLAY_TEXT.remaining })).toBeNull();
  });

  it("Given 5 分のうち 3 分 45 秒が残っている / When 描く / Then 持ち時間の軌道（装飾）の長さを --ratio（0.75）で渡す", () => {
    // 軌道は数字の下に寄せるため、DOM の箱でなく数字の疑似要素が描く（箱だと字の箱との間が開く）
    const { container } = render(<Display {...props({ room: roomWith({ left: 225 }) })} />);
    expect(container.querySelector(".timer-display-rail")).toBeNull();
    const timer = screen.getByRole("timer");
    expect(Number(timer.style.getPropertyValue("--ratio"))).toBeCloseTo(0.75, 5);
  });

  it("Given 長い名前（全角 12 字）と短い名前 / When 描く / Then 名前は全文を出し（title にも）、名前の幅（--tw 全体・--lw いちばん長い単語）を渡す", () => {
    const room = aRoomView({
      code: "ROOM01",
      phase: "session",
      config: { intervalMinutes: 5, extension: { kind: "free", minutes: 1, perTurn: 1 } },
      memberNames: ["たかはしけんいちろうさん", "山田", "Carol"],
      session: { rotation: ["a", "b", "c"], currentIndex: 0, isPaused: false, driverCounts: [0, 0, 0], extension: { usedThisTurn: 0, secondsThisTurn: 0, totalCount: 0, totalSeconds: 0 } } as Partial<Room["session"]>,
      clock: { running: true, intervalSeconds: 300, anchorServerTime: NOW, secondsLeftAtAnchor: 200 },
    });
    render(<Display {...props({ room })} />);
    const driver = screen.getByTestId("display-driver");
    expect(driver).toHaveTextContent("たかはしけんいちろうさん");
    expect(Number(driver.style.getPropertyValue("--tw"))).toBe(12);
    expect(Number(driver.style.getPropertyValue("--lw"))).toBe(1);
    expect(driver.querySelector(".timer-display-person-name-text")).toHaveAttribute("title", "たかはしけんいちろうさん");
    const next = screen.getByTestId("display-next");
    expect(next).toHaveTextContent("山田");
    expect(Number(next.style.getPropertyValue("--tw"))).toBe(2);
  });

  it("Given 一時停止中 / When 描く / Then 札の上端の伏せ札の帯は装飾（aria-hidden）で、同じ語の札が別にある", () => {
    const { container } = render(<Display {...props({ room: roomWith({ paused: true, running: false }) })} />);
    const strip = container.querySelector(".timer-display-strip");
    expect(strip).toHaveAttribute("aria-hidden", "true");
    // 帯の字は疑似要素（data-label）で出し、DOM の字は札の 1 つだけ（読み上げが二重にならない）
    expect(strip).toHaveAttribute("data-label", GLANCE_TEXT.paused);
    expect(screen.getAllByText(GLANCE_TEXT.paused)).toHaveLength(1);
  });

  it("Given どの状態でも / When 描く / Then 札の飾り（王冠・スート）は aria-hidden で、dl の中は div と dt・dd だけ", () => {
    const { container } = render(<Display {...props()} />);
    const svgs = [...container.querySelectorAll("svg")];
    expect(svgs.length).toBeGreaterThanOrEqual(3); // スート 2 つ・王冠
    for (const svg of svgs) expect(svg.closest("[aria-hidden='true']"), "飾りが読み上げに出る").not.toBeNull();
    const dl = container.querySelector("dl")!;
    for (const child of [...dl.children]) {
      expect(child.tagName).toBe("DIV");
      expect([...child.children].map((c) => c.tagName)).toEqual(["DT", "DD"]);
    }
  });

  it("Given 交代待ちでない / When 描く / Then 過ぎた時間の行を出さない", () => {
    render(<Display {...props()} />);
    expect(screen.queryByTestId("display-overtime")).toBeNull();
  });
});

describe("映す画面: セッションの外", () => {
  it("Given ロビー / When 描く / Then 「セッションの開始を待っています」の 1 行だけ", () => {
    const { container } = render(<Display {...props({ mode: "lobby", room: aRoomView({ code: "ROOM01" }) })} />);
    expect(screen.getByText(DISPLAY_TEXT.lobby)).toBeInTheDocument();
    expect(screen.queryByRole("timer")).toBeNull();
    expect(interactiveCount(container)).toBe(0);
  });

  it("Given まとめ / When 描く / Then 「セッションは終わりました」の 1 行だけ", () => {
    const { container } = render(<Display {...props({ mode: "celebration", room: aRoomView({ code: "ROOM01", phase: "celebration" }) })} />);
    expect(screen.getByText(DISPLAY_TEXT.ended)).toBeInTheDocument();
    expect(interactiveCount(container)).toBe(0);
  });

  it("Given ルームの画面がまだ決まらない / When 描く / Then 読み込み中の 1 行", () => {
    const { container } = render(<Display {...props({ mode: null, room: null, connectionStatus: "connecting" })} />);
    expect(screen.getByText(DISPLAY_TEXT.loading)).toBeInTheDocument();
    expect(interactiveCount(container)).toBe(0);
  });

  it("Given ルームが無くなった / When 描く / Then その旨の 1 行で、押せる部品を出さない", () => {
    const { container } = render(<Display {...props({ sessionLost: true, connectionStatus: "lost" })} />);
    expect(screen.getByText(DISPLAY_TEXT.roomGone)).toBeInTheDocument();
    expect(screen.queryByRole("timer")).toBeNull();
    expect(interactiveCount(container)).toBe(0);
  });
});

describe("映す画面: 端末に同一性が無い", () => {
  it("Given 同一性が無い / When 描く / Then 先にルームに入るよう案内し、玄関のそのルームへのリンクだけを出す", () => {
    // Given / When
    const code = "朝会モブ-a1b2";
    const { container } = render(<Display {...props({ code, needsJoin: true, mode: null, room: null })} />);

    // Then
    expect(screen.getByText(DISPLAY_TEXT.needsJoin)).toBeInTheDocument();
    const link = screen.getByRole("link", { name: DISPLAY_TEXT.joinLink });
    expect(link).toHaveAttribute("href", hubRoomPath(code));
    expect(interactiveCount(container), "リンクのほかに押せる部品がある").toBe(1);
  });
});

describe("映す画面: 時刻（敵対的レビューの指摘 2）", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("Given 走っているセッション / When 3 秒たつ / Then 残り時間が 3 秒減る（画面が自分で描き直す）", () => {
    // Given
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    render(<Display {...props({ room: roomWith({ left: 200 }) })} />);
    expect(screen.getByRole("timer")).toHaveTextContent("03:20");

    // When
    vi.mocked(Date.now).mockReturnValue(NOW + 3000);
    act(() => {
      vi.advanceTimersByTime(1000);
    });

    // Then
    expect(screen.getByRole("timer")).toHaveTextContent("03:17");
  });

  it("対照: Given 一時停止中 / When 3 秒たつ / Then 残り時間は動かない", () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    render(<Display {...props({ room: roomWith({ paused: true, left: 200 }) })} />);

    vi.mocked(Date.now).mockReturnValue(NOW + 3000);
    act(() => {
      vi.advanceTimersByTime(1000);
    });

    expect(screen.getByRole("timer")).toHaveTextContent("03:20");
  });

  it("Given サーバーの時刻が手元より 5 秒進んでいる / When 描く / Then 時刻差を足した残り時間を出す（メインの画面と食い違わない）", () => {
    render(<Display {...props({ room: roomWith({ left: 200 }), clockOffset: 5000 })} />);
    expect(screen.getByRole("timer")).toHaveTextContent("03:15");
  });
});

describe("映す画面: 接続", () => {
  it("Given 接続が切れて再接続中 / When 描く / Then その旨の 1 行を出す", () => {
    render(<Display {...props({ connectionStatus: "reconnecting" })} />);
    expect(screen.getByText(DISPLAY_TEXT.reconnecting)).toBeInTheDocument();
  });

  it("Given つながっている / When 描く / Then 接続の字を出さない（行は空のまま残す。出入りで札が動かず、変化が読み上げに届く）", () => {
    render(<Display {...props()} />);
    expect(screen.queryByText(DISPLAY_TEXT.reconnecting)).toBeNull();
    expect(screen.queryByText(DISPLAY_TEXT.stale)).toBeNull();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("Given 表示が古いかもしれない / When 描く / Then その旨の 1 行を出す", () => {
    render(<Display {...props({ connectionStatus: "stale" })} />);
    expect(screen.getByRole("status")).toHaveTextContent(DISPLAY_TEXT.stale);
  });

  it("Given 同一性が無い・ルームが無くなった / When 描く / Then 接続の行を出さない", () => {
    const joined = render(<Display {...props({ needsJoin: true, mode: null, room: null, connectionStatus: "reconnecting" })} />);
    expect(joined.container.querySelector(".timer-display-connection")).toBeNull();
    joined.unmount();
    const gone = render(<Display {...props({ sessionLost: true, connectionStatus: "reconnecting" })} />);
    expect(gone.container.querySelector(".timer-display-connection")).toBeNull();
  });
});
