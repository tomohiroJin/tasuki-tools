import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import React from "react";
import { baseFaces } from "@tasuki/test-css/font-base";
import { SessionConfigPanel } from "../../src/ui/components/SessionConfigPanel.js";
import { RotationLineup } from "../../src/ui/components/RotationLineup.js";
import { Lobby } from "../../src/ui/Lobby.js";
import { aRoomView } from "../support/room-view.js";

/**
 * ナビの説明・帯の「ナビ」の印・順を持たない印は、書体の常用の層（base 層）に収める。
 *
 * @requirements #705
 */
describe("ナビまわりの文言は書体の常用の層に収まる", () => {
  it("Given 常用の層の面 / When 読む / Then 3 つの太さが見つかる（0 面だと下が緑に倒れる）", () => {
    expect([...baseFaces().keys()].sort()).toEqual(["zkgn-400-base.woff2", "zkgn-500-base.woff2", "zkgn-700-base.woff2"]);
  });

  it("Given ナビの切り替えの説明と帯の印 / When 描いて常用の層の範囲に当てる / Then 外れる字が無い", () => {
    // Given
    const panel = render(<SessionConfigPanel config={{ intervalMinutes: 7 }} eligibleSeats={1} onChange={vi.fn()} />);
    const lineup = render(
      <RotationLineup
        rotation={[
          { participantId: "a", displayName: "A", label: "A", skipReason: null },
          { participantId: "b", displayName: "B", label: "B", skipReason: null },
        ]}
        currentIndex={0} nextIndex={1} intervalSeconds={300} selfIndex={-1} isPaused={false} random navigatorIndex={1}
      />,
    );
    const lobby = render(
      <Lobby
        room={aRoomView({
          memberNames: ["A"],
          config: { intervalMinutes: 5, rotationMode: "random" },
          participants: [{ participantId: "a", displayName: "A", presence: "online", joinedAt: 1 }],
          session: { rotation: ["a"], driverCounts: [0] },
        })}
        participantId="a"
        onStartSession={vi.fn()}
      />,
    );
    const hint = [...panel.container.querySelectorAll("*")].map((e) => e.textContent ?? "").find((t) => t.includes("直前にドライバー"));
    const texts = [
      hint ?? "",
      lobby.container.querySelector(".lobby-participant-badge-driver")?.textContent ?? "",
      lineup.container.querySelector(".rotation-lineup-navigator-mark")?.textContent ?? "",
      lineup.container.querySelector(".rotation-lineup-badge-unordered")?.textContent ?? "",
    ];
    for (const text of texts) expect(text.length).toBeGreaterThan(0);
    const outside = new Set<string>();
    // When
    for (const [, ranges] of baseFaces()) {
      for (const text of texts) {
        for (const ch of text) {
          const cp = ch.codePointAt(0) ?? 0;
          if (cp > 0x7e && !ranges.some(([a, b]) => cp >= a && cp <= b)) outside.add(ch);
        }
      }
    }
    // Then
    expect([...outside]).toEqual([]);
  });
});
