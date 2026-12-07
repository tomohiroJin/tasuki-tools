/**
 * 持ち帰りに入れる（#741）。セッションのまとめの Markdown コピーの隣に「持ち帰りに入れる」が出て、
 * 押すとコピーと同じ文字列を `session` の枠で送る。送るのは `sendIfOpen` だけで、返事の無いまま閉じたら失敗にする。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import React from "react";
import { saveResumeIdentity } from "@tasuki/sync-client";
import type { CompletionRecord } from "@tasuki/timer-core";
import type { TakeawayPort } from "@tasuki/web-kit/room";
import { useTimerSync } from "../../src/sync/use-timer-sync.js";
import { Summary } from "../../src/ui/Summary.js";
import { RecordMarkdownCopy } from "../../src/ui/components/RecordMarkdownCopy.js";
import { formatRecordMarkdown } from "../../src/records/record-markdown.js";
import { FakeWS } from "../support/fakes.js";

vi.mock("../../src/platform/location.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/platform/location.js")>();
  return { ...actual, navigateTo: vi.fn(), redirectTo: vi.fn() };
});
vi.mock("../../src/records/indexeddb.js", () => ({
  saveRecord: vi.fn().mockResolvedValue(undefined),
  loadRecords: vi.fn().mockResolvedValue([]),
  deleteRecord: vi.fn().mockResolvedValue(undefined),
}));

const RECORD: CompletionRecord = {
  id: "rec-1",
  topicTitle: "FizzBuzz",
  elapsedSeconds: 300,
  members: ["Alice", "Bob"],
  totalSwitches: 2,
  completedAt: 1_000_000,
};

const PUT = { name: "持ち帰りに入れる" };

function fakePort(): { port: TakeawayPort; put: ReturnType<typeof vi.fn<(slot: string, markdown: string) => void>> } {
  const put = vi.fn<(slot: string, markdown: string) => void>();
  return { port: { put, statusOf: () => "idle" }, put };
}

beforeEach(() => {
  FakeWS.instances = [];
  vi.stubGlobal("WebSocket", FakeWS);
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("セッションのまとめの持ち帰り（画面）", () => {
  it("Given 完成のまとめ / When 持ち帰りに入れるを押す / Then コピーと同じ文字列を session の枠で渡す", () => {
    const { port, put } = fakePort();
    render(<Summary endType="complete" record={RECORD} onNewSession={vi.fn()} onSaveRecord={vi.fn()} takeaway={port} />);
    fireEvent.click(screen.getByRole("button", PUT));
    expect(put).toHaveBeenCalledExactlyOnceWith("session", formatRecordMarkdown(RECORD));
  });

  it("Given 中断のまとめ / When 画面を見る / Then 持ち帰りに入れるは出ない（記録が無い）", () => {
    const { port } = fakePort();
    render(<Summary endType="abort" record={null} onNewSession={vi.fn()} onSaveRecord={vi.fn()} takeaway={port} />);
    expect(screen.queryByRole("button", PUT)).toBeNull();
  });

  it("Given 口を渡さない（端末の記録の画面） / When 画面を見る / Then 持ち帰りに入れるは描かない", () => {
    render(<RecordMarkdownCopy record={RECORD} />);
    expect(screen.queryByRole("button", PUT)).toBeNull();
    expect(screen.getByRole("button", { name: "Markdown をコピー" })).toBeTruthy();
  });
});

const BANNER = { banner: null, show: () => undefined, clear: () => undefined };

function enterRoom() {
  saveResumeIdentity({ code: "ROOM01", participantId: "me", resumeToken: "rt", displayName: "Creator" });
  window.history.replaceState(null, "", "/?room=ROOM01");
  const hook = renderHook(() => useTimerSync(BANNER));
  const ws = FakeWS.instances[FakeWS.instances.length - 1]!;
  act(() => {
    ws.readyState = FakeWS.OPEN;
    ws.onopen?.();
  });
  const sent = vi.spyOn(ws, "send");
  const deliver = (msg: Record<string, unknown>) => act(() => void ws.onmessage?.({ data: JSON.stringify(msg) } as MessageEvent));
  const puts = () => sent.mock.calls.map((c) => JSON.parse(String(c[0])) as Record<string, unknown>).filter((m) => m.command === "takeaway.put");
  return { ...hook, ws, deliver, puts };
}

describe("セッションのまとめの持ち帰り（同期）", () => {
  it("Given 開いた接続 / When put する / Then takeaway.put を送り、送っている間は sending", () => {
    const { result, puts } = enterRoom();
    act(() => result.current.takeaway.put("session", "## まとめ"));
    expect(puts()).toEqual([{ command: "takeaway.put", slot: "session", markdown: "## まとめ" }]);
    expect(result.current.takeaway.statusOf("session")).toBe("sending");
  });

  it("Given 送った / When 受け取り stored が届く / Then stored になり、同期の古い印を立てない", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { result, deliver } = enterRoom();
    act(() => result.current.takeaway.put("session", "## まとめ"));
    deliver({ type: "takeaway.receipt", slot: "session", result: "stored" });
    expect(result.current.takeaway.statusOf("session")).toBe("stored");
    expect(result.current.syncStale).toBe(false);
    expect(warn).not.toHaveBeenCalled();
  });

  it("Given 送った / When 返事の前に接続が閉じる / Then failed になる", () => {
    const { result, ws } = enterRoom();
    act(() => result.current.takeaway.put("session", "## まとめ"));
    act(() => void ws.onclose?.());
    expect(result.current.takeaway.statusOf("session")).toBe("failed");
  });

  it("Given 接続が開いていない / When put する / Then 送らず（溜めず）failed になる", () => {
    const { result, ws, puts } = enterRoom();
    act(() => void ws.onclose?.());
    ws.readyState = 3;
    act(() => result.current.takeaway.put("session", "## まとめ"));
    expect(puts()).toEqual([]);
    expect(result.current.takeaway.statusOf("session")).toBe("failed");
  });
});
