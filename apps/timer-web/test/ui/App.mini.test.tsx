/**
 * ミニ表示（#736）とルームの段階の配線。セッションが終わってまとめ（celebration）に移ったら、
 * セッション画面が外れるので、ミニ表示の窓も閉じる（窓の寿命は `useMiniWindow` が持つ）。
 * 窓の中身と操作の細部は `MiniView.test.tsx` が見る。
 *
 * @requirements #736
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, fireEvent, within } from "@testing-library/react";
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

import App from "../../src/App.js";
import { MINI_TEXT } from "../../src/ui/mini-text.js";
import { FakeWS } from "../support/fakes.js";
import { aRoomView } from "../support/room-view.js";

const CODE = "ROOM01";
const ME = "me-1";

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
  Object.defineProperty(doc, "defaultView", { value: window });
  return { win, doc };
}

beforeEach(() => {
  FakeWS.instances = [];
  vi.stubGlobal("WebSocket", FakeWS);
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState(null, "", "/");
  Reflect.deleteProperty(window, "documentPictureInPicture");
});

function sendServer(ws: FakeWS, msg: Record<string, unknown>): void {
  act(() => {
    ws.onmessage?.({ data: JSON.stringify(msg) } as MessageEvent);
  });
}

function room(phase: "session" | "celebration") {
  return aRoomView({
    code: CODE,
    phase,
    memberNames: ["アリス", "ボブ"],
    session: { rotation: [ME, "p-2"], driverCounts: [0, 0] },
    participants: [
      { participantId: ME, displayName: "アリス", presence: "online", joinedAt: 0 },
      { participantId: "p-2", displayName: "ボブ", presence: "online", joinedAt: 0 },
    ],
  });
}

describe("ミニ表示とセッションの終わり", () => {
  it("Given セッション中にミニ表示を開いた / When まとめ（celebration）へ移る / Then 窓を閉じ、窓の中の描画も外す", async () => {
    // Given
    const mini = fakeMini();
    Object.defineProperty(window, "documentPictureInPicture", { configurable: true, value: { requestWindow: vi.fn().mockResolvedValue(mini.win) } });
    saveResumeIdentity({ code: CODE, participantId: ME, resumeToken: "rt", displayName: "アリス" });
    window.history.replaceState(null, "", `/?room=${CODE}`);
    render(<App />);
    const ws = FakeWS.instances[FakeWS.instances.length - 1]!;
    ws.readyState = FakeWS.OPEN;
    act(() => {
      ws.onopen?.();
    });
    sendServer(ws, { type: "room.joined", resumeToken: "rt", participantId: ME });
    sendServer(ws, { type: "snapshot", room: room("session") });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: MINI_TEXT.open }));
    });
    expect(within(mini.doc.body).getByRole("timer")).toBeInTheDocument();

    // When
    sendServer(ws, { type: "snapshot", room: room("celebration") });

    // Then
    expect(mini.win.close).toHaveBeenCalled();
    expect(within(mini.doc.body).queryByRole("timer")).toBeNull();
    expect(screen.queryByRole("button", { name: MINI_TEXT.close })).toBeNull();
  });
});
