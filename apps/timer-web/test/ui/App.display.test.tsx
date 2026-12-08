/**
 * 映す画面（`?room=CODE&view=display`・#736）の入口と配線。
 *
 * - 端末に同一性があれば、ルームの画面と同じく保存済みの組で `room.join` を送って入る
 *   （名簿には普通の参加者として載る。同じ参加者が複数の接続を持てる・D14）
 * - 同一性が無ければ、**玄関へ自動では送らず**、先にルームに入るよう案内して玄関のそのルームへのリンクを出す
 *   （名乗った後の戻り先は操作できるルームの画面で、映す画面へは戻れないため。うちわけと同じ）
 * - 読むだけ: 押せる部品を置かず、`room.join` のほかに何も送らない。上端の帯・見出し（戻る・招待）を出さない。
 *   セッション画面（音・通知のフックを持つ）を描かない
 *
 * 描画の細部（各状態の札）は `Display.test.tsx` が見る。
 *
 * @requirements #736
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import React from "react";
import { saveResumeIdentity } from "@tasuki/sync-client";

vi.mock("../../src/records/indexeddb.js", () => ({
  saveRecord: vi.fn().mockResolvedValue(undefined),
  loadRecords: vi.fn().mockResolvedValue([]),
  deleteRecord: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../../src/platform/location.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/platform/location.js")>();
  return { ...actual, navigateTo: vi.fn(), redirectTo: vi.fn() };
});

// セッション画面は音・通知のフック（交代・休憩・予告音・時間切れ）を持つ。映す画面では描かない
const sessionSpy = vi.fn();
vi.mock("../../src/ui/Session.js", () => ({
  Session: (p: unknown) => {
    sessionSpy(p);
    return null;
  },
}));

import App from "../../src/App.js";
import { redirectTo, navigateTo } from "../../src/platform/location.js";
import { DISPLAY_TEXT } from "../../src/ui/display-text.js";
import { GLANCE_TEXT } from "../../src/ui/glance-view.js";
import { FakeWS } from "../support/fakes.js";
import { aRoomView } from "../support/room-view.js";

const CODE = "朝会モブ-a1b2";
const ME = "me-1";
const INTERACTIVE = "button, a[href], input, select, textarea";

beforeEach(() => {
  FakeWS.instances = [];
  vi.stubGlobal("WebSocket", FakeWS);
  localStorage.clear();
  sessionStorage.clear();
  vi.mocked(navigateTo).mockClear();
  vi.mocked(redirectTo).mockClear();
  sessionSpy.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

function sendServer(ws: FakeWS, msg: Record<string, unknown>): void {
  act(() => {
    ws.onmessage?.({ data: JSON.stringify(msg) } as MessageEvent);
  });
}

function sentFrames(spy: { mock: { calls: unknown[][] } }): Array<Record<string, unknown>> {
  return spy.mock.calls.map((c) => JSON.parse(String(c[0])) as Record<string, unknown>);
}

/** 名乗った端末として映す画面を開き、接続を開いてセッションの snapshot まで進める。送信の見張りを返す。 */
function openDisplayInSession() {
  saveResumeIdentity({ code: CODE, participantId: ME, resumeToken: "rt", displayName: "アリス" });
  window.history.replaceState(null, "", `/?room=${encodeURIComponent(CODE)}&view=display`);
  const view = render(<App />);
  const ws = FakeWS.instances[FakeWS.instances.length - 1];
  if (ws === undefined) throw new Error("映す画面がルームへ入る接続を張っていない");
  // 接続前の送信はキューへ積まれる。開く前から見張る（App.entry.test.tsx と同じ作法）
  const sendSpy = vi.spyOn(ws, "send");
  ws.readyState = FakeWS.OPEN;
  act(() => {
    ws.onopen?.();
  });
  sendServer(ws, { type: "room.joined", resumeToken: "rt", participantId: ME });
  sendServer(ws, {
    type: "snapshot",
    room: aRoomView({
      code: CODE,
      phase: "session",
      memberNames: ["アリス", "ボブ"],
      session: { rotation: [ME, "p-2"], driverCounts: [0, 0] },
      participants: [
        { participantId: ME, displayName: "アリス", presence: "online", joinedAt: 0 },
        { participantId: "p-2", displayName: "ボブ", presence: "online", joinedAt: 0 },
      ],
      clock: { running: true, anchorServerTime: Date.now(), secondsLeftAtAnchor: 300 },
    }),
  });
  return { view, ws, sendSpy };
}

describe("映す画面の入口（同一性あり）", () => {
  it("Given 名乗った端末 / When 映す画面を開く / Then 保存済みの組で room.join を送ってルームに入る", () => {
    const { sendSpy } = openDisplayInSession();
    expect(sentFrames(sendSpy)).toContainEqual({ command: "room.join", code: CODE, displayName: "アリス", resumeToken: "rt" });
    expect(redirectTo).not.toHaveBeenCalled();
  });

  it("Given セッション中のルーム / When 映す画面を描く / Then 残り時間と札を出し、押せる部品が 0 で、room.join のほかに何も送らない", () => {
    // Given / When
    const { view, sendSpy } = openDisplayInSession();

    // Then: 読むだけの画面
    expect(screen.getByRole("timer")).toBeInTheDocument();
    expect(screen.getByText(GLANCE_TEXT.running)).toBeInTheDocument();
    expect(view.container.querySelectorAll(INTERACTIVE)).toHaveLength(0);
    // 操作のフレームを送らない（commands の関数を 1 つも呼ばない）
    const commandsSent = sentFrames(sendSpy).map((f) => f.command);
    expect(commandsSent.filter((c) => c !== "room.join")).toEqual([]);
  });

  it("Given サーバーの時刻が手元より 60 秒進んでいる / When 時刻合わせ（time.pong）の後に描き直す / Then 残り時間に時刻差を足す（敵対的レビューの指摘 2）", () => {
    // Given: 時計を手元で進める。時刻合わせの ping は接続から 10 秒ごと
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    try {
      const anchor = Date.now();
      const { ws, sendSpy } = openDisplayInSession();
      expect(screen.getByRole("timer")).toHaveTextContent("05:00");

      // When: 10 秒たって ping が出る。サーバーは手元より 60 秒進んだ時刻を返す（往復 0 秒）
      act(() => {
        vi.advanceTimersByTime(10_000);
      });
      expect(sentFrames(sendSpy).map((f) => f.command)).toContain("time.ping");
      expect(screen.getByRole("timer"), "時計が走っている間は画面が自分で進む").toHaveTextContent("04:50");
      sendServer(ws, { type: "time.pong", serverTime: Date.now() + 60_000 });
      // 時刻差は次の描き直しで効く（部屋の更新を同じ中身で送り直す）
      sendServer(ws, {
        type: "snapshot",
        room: aRoomView({
          code: CODE,
          phase: "session",
          memberNames: ["アリス", "ボブ"],
          session: { rotation: [ME, "p-2"], driverCounts: [0, 0] },
          participants: [
            { participantId: ME, displayName: "アリス", presence: "online", joinedAt: 0 },
            { participantId: "p-2", displayName: "ボブ", presence: "online", joinedAt: 0 },
          ],
          clock: { running: true, anchorServerTime: anchor, secondsLeftAtAnchor: 300 },
        }),
      });

      // Then: 300 −（手元で過ぎた 10 秒 + 時刻差 60 秒）= 230 秒
      expect(screen.getByRole("timer")).toHaveTextContent("03:50");
    } finally {
      vi.useRealTimers();
    }
  });

  it("Given セッション中のルーム / When 映す画面を描く / Then セッション画面・上端の帯・見出し（戻る・招待）を出さない", () => {
    const { view } = openDisplayInSession();
    expect(sessionSpy, "音・通知のフックを持つセッション画面を描いている").not.toHaveBeenCalled();
    expect(view.container.querySelector(".app-status-strip")).toBeNull();
    expect(view.container.querySelector(".app-room-header")).toBeNull();
  });

  it("対照: Given 同じ端末 / When view の無い ?room=CODE を開く / Then セッション画面を描く（仕込みが効いている）", () => {
    saveResumeIdentity({ code: CODE, participantId: ME, resumeToken: "rt", displayName: "アリス" });
    window.history.replaceState(null, "", `/?room=${encodeURIComponent(CODE)}`);
    render(<App />);
    const ws = FakeWS.instances[FakeWS.instances.length - 1]!;
    ws.readyState = FakeWS.OPEN;
    act(() => {
      ws.onopen?.();
    });
    sendServer(ws, { type: "room.joined", resumeToken: "rt", participantId: ME });
    sendServer(ws, { type: "snapshot", room: aRoomView({ code: CODE, phase: "session" }) });
    expect(sessionSpy).toHaveBeenCalled();
  });
});

describe("映す画面の入口（同一性なし）", () => {
  it("Given 端末に同一性が無い / When 映す画面を開く / Then 玄関へ自動で送らず、案内と玄関のそのルームへのリンクを出す", () => {
    // Given
    window.history.replaceState(null, "", `/?room=${encodeURIComponent(CODE)}&view=display`);

    // When
    const { container } = render(<App />);

    // Then
    expect(redirectTo, "映す画面から玄関へ自動で送っている").not.toHaveBeenCalled();
    expect(FakeWS.instances, "名乗れないのに接続を張っている").toHaveLength(0);
    expect(screen.getByText(DISPLAY_TEXT.needsJoin)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: DISPLAY_TEXT.joinLink })).toHaveAttribute(
      "href",
      "/?room=%E6%9C%9D%E4%BC%9A%E3%83%A2%E3%83%96-a1b2",
    );
    expect(container.querySelectorAll(INTERACTIVE)).toHaveLength(1);
  });

  it("対照: Given 同一性が無い / When ルームの画面（view なし）を開く / Then 今までどおり玄関の参加画面へ送る", () => {
    window.history.replaceState(null, "", `/?room=${encodeURIComponent(CODE)}`);
    render(<App />);
    expect(redirectTo).toHaveBeenCalledWith("/?room=%E6%9C%9D%E4%BC%9A%E3%83%A2%E3%83%96-a1b2&from=timer");
    expect(screen.queryByText(DISPLAY_TEXT.needsJoin)).toBeNull();
  });
});
