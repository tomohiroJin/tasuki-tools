/**
 * ロビー × 時間切れのルール（#742）。欄はサーバーが `session.extension` を配るときだけ出し、選ぶと config.set の差分を送る。
 *
 * @requirements #742
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { Lobby } from "../../src/ui/Lobby.js";
import { aRoomView } from "../support/room-view.js";

const room = (withExtension: boolean) =>
  aRoomView({
    memberNames: ["Alice"],
    session: {
      rotation: ["creator-p"],
      ...(withExtension ? { extension: { usedThisTurn: 0, secondsThisTurn: 0, totalCount: 0, totalSeconds: 0 } } : {}),
    },
    participants: [{ participantId: "creator-p", displayName: "Alice", presence: "online", joinedAt: 0 }],
  });

describe("ロビーの時間切れのルールの欄", () => {
  it("Given 新しいサーバーの snapshot / When ロビーを描く / Then 欄が出る", () => {
    render(<Lobby room={room(true)} participantId="creator-p" onStartSession={vi.fn()} />);
    expect(screen.getByRole("group", { name: "時間切れのルール" })).toBeTruthy();
  });

  it("Given 旧サーバーの snapshot（session.extension が無い） / When ロビーを描く / Then 欄を出さない", () => {
    render(<Lobby room={room(false)} participantId="creator-p" onStartSession={vi.fn()} />);
    expect(screen.queryByRole("group", { name: "時間切れのルール" })).toBeNull();
  });

  it("Given 新しいサーバーのロビー / When 型を選ぶ / Then onConfigSet が extension を受け取る", async () => {
    // Given
    const onConfigSet = vi.fn();
    render(<Lobby room={room(true)} participantId="creator-p" onStartSession={vi.fn()} onConfigSet={onConfigSet} />);
    // When
    await userEvent.click(screen.getByRole("button", { name: "足さない" }));
    // Then
    expect(onConfigSet).toHaveBeenCalledWith({ extension: { kind: "forbid", minutes: 1, perTurn: 1 } });
  });
});
