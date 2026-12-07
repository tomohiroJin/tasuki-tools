/**
 * 見せ方の区画（`ViewOptions`・#736）。セッション画面から映す画面へ行く口。
 *
 * 「映す画面を開く」は新しいタブで開くリンクで、行き先は `displayHref` 1 か所で組む。
 * 子（あとで「ミニ表示で出す」のボタンが入る口）をそのまま並べる。
 *
 * @requirements #736
 */
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import React from "react";
import { ViewOptions } from "../../src/ui/components/ViewOptions.js";
import { DISPLAY_TEXT } from "../../src/ui/display-text.js";
import { displayHref } from "../../src/ui/entry.js";
import { Session } from "../../src/ui/Session.js";
import { aRoomView } from "../support/room-view.js";

describe("ViewOptions", () => {
  it("Given ルームのコード / When 描く / Then 映す画面を新しいタブで開くリンクを出す（行き先は displayHref）", () => {
    // Given / When
    render(<ViewOptions roomCode="朝会モブ-a1b2" />);

    // Then
    const link = screen.getByRole("link", { name: new RegExp(DISPLAY_TEXT.openDisplay) });
    expect(link).toHaveAttribute("href", displayHref("朝会モブ-a1b2"));
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")?.split(/\s+/)).toContain("noopener");
  });

  it("Given 子 / When 描く / Then 子を同じ区画に並べる（ミニ表示のボタンが入る口）", () => {
    render(
      <ViewOptions roomCode="ROOM01">
        <button type="button">ミニ</button>
      </ViewOptions>,
    );
    const region = screen.getByRole("region", { name: DISPLAY_TEXT.viewOptions });
    expect(within(region).getByRole("button", { name: "ミニ" })).toBeInTheDocument();
    expect(within(region).getByRole("link", { name: new RegExp(DISPLAY_TEXT.openDisplay) })).toBeInTheDocument();
  });
});

describe("セッション画面の見せ方の区画", () => {
  it("Given セッション画面 / When 描く / Then 計器のカードの後・終える区画の前に「映す画面を開く」がある", () => {
    // Given
    const noop = vi.fn();
    const room = aRoomView({ code: "ROOM01", phase: "session" });

    // When
    const { container } = render(
      <Session
        room={room}
        participantId="creator-p"
        onSkip={noop}
        onPause={noop}
        onResume={noop}
        onRestartTimer={noop}
        onComplete={noop}
        onStartBreak={noop}
        onEndBreak={noop}
        onExtend={noop}
        onAbort={noop}
        onReset={noop}
        onRenameParticipant={noop}
        onDriverSkip={noop}
        onDriverResume={noop}
        onDriverAssign={noop}
        onAddProxy={noop}
        onHandoffNoteSet={noop}
        onJoinRotation={noop}
        onLeaveRotation={noop}
        onRemoveParticipant={noop}
        onMoveRotation={noop}
        onShuffle={noop}
      />,
    );

    // Then
    const link = screen.getByRole("link", { name: new RegExp(DISPLAY_TEXT.openDisplay) });
    expect(link).toHaveAttribute("href", displayHref("ROOM01"));
    const driverCard = container.querySelector(".session-driver-card");
    const endButton = screen.getByRole("button", { name: "完成!" });
    expect(driverCard).not.toBeNull();
    // 文書の順: 計器のカード → リンク → 終える区画
    expect(driverCard!.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(link.compareDocumentPosition(endButton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
