/**
 * 「いまどこ」の一行メモ（#941）が、timer の画面で**読めて書ける**ことを App を通して固定する。
 *
 * `room.note`・`room.note.receipt` は timer の契約（`ServerMsgSchema`）に無い言葉なので、先に見分けないと
 * 「契約に合わないフレーム」として捨てられ、同期の告知（#209）が立つ。
 *
 * @requirements #941
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, act, fireEvent } from "@testing-library/react";
import { FakeWS } from "../support/fakes.js";
import { enterRoomAndConnect } from "../support/enter-room.js";
import { aRoomView } from "../support/room-view.js";

vi.mock("../../src/records/indexeddb.js", () => ({
  saveRecord: vi.fn().mockResolvedValue(undefined),
}));

const CREATOR_ID = "p-alice";

function sendServer(ws: FakeWS, msg: Record<string, unknown>): void {
  act(() => {
    ws.onmessage?.({ data: JSON.stringify(msg) } as MessageEvent);
  });
}

function enterLobby(): FakeWS {
  const ws = enterRoomAndConnect({ participantId: CREATOR_ID });
  sendServer(ws, { type: "room.joined", resumeToken: "rt", participantId: CREATOR_ID });
  sendServer(ws, {
    type: "snapshot",
    room: aRoomView({
      code: "ROOM01",
      phase: "ready",
      participants: [{ participantId: CREATOR_ID, displayName: "Creator", presence: "online", joinedAt: 0 }],
    }),
  });
  return ws;
}

type SendSpy = { mock: { calls: unknown[][] } };

const sentNotes = (spy: SendSpy): unknown[] =>
  spy.mock.calls
    .map(([raw]) => JSON.parse(raw as string) as { command?: string })
    .filter((c) => c.command === "room.note.set");

const connectionText = () => screen.getByLabelText("接続状態").textContent ?? "";

beforeEach(() => {
  FakeWS.instances = [];
  localStorage.clear();
  vi.stubGlobal("WebSocket", FakeWS);
  sessionStorage.clear();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  vi.restoreAllMocks();
  sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("timer の「いまどこ」", () => {
  it("Given 参加した / When メモが届く / Then 見出しのすぐ下に出て、同期できていないとは出さない", () => {
    const ws = enterLobby();

    sendServer(ws, { type: "room.note", note: "失敗時のテストを書いている" });

    expect(screen.getByText("失敗時のテストを書いている")).toBeInTheDocument();
    expect(connectionText()).not.toContain("同期できていません");
  });

  it("Given ほかの人が直した / When 届く / Then 読み上げの欄に入る", () => {
    const ws = enterLobby();
    sendServer(ws, { type: "room.note", note: "" });

    sendServer(ws, { type: "room.note", note: "次は文言" });

    const live = [...document.querySelectorAll('p.ui-visually-hidden[aria-live="polite"]')].map((e) => e.textContent);
    expect(live).toContain("いまどこ: 次は文言");
  });

  it("Given 空のメモ / When 書いて保存し、stored が返る / Then 命令を 1 通送って閉じる", () => {
    const ws = enterLobby();
    const spy = vi.spyOn(ws, "send");
    sendServer(ws, { type: "room.note", note: "" });

    fireEvent.click(screen.getByRole("button", { name: "いまどこを書く" }));
    const input = screen.getByRole("textbox", { name: "いまどこ" });
    fireEvent.change(input, { target: { value: "文言" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(sentNotes(spy)).toEqual([{ command: "room.note.set", note: "文言" }]);
    sendServer(ws, { type: "room.note.receipt", result: "stored" });
    sendServer(ws, { type: "room.note", note: "文言", mine: true });

    expect(screen.queryByRole("textbox", { name: "いまどこ" })).toBeNull();
    expect(screen.getByText("文言")).toBeInTheDocument();
    expect(connectionText()).not.toContain("同期できていません");
  });
});
