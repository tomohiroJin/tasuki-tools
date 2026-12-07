/**
 * セッションの時間切れのルールの表示（#742）。ルールの 1 行・足す操作・使い切り・過ぎた時間の帯・知らせ。
 *
 * @requirements #742
 */
import { describe, it, expect, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import type { ExtensionPolicy } from "@tasuki/timer-core";
import { EXTEND_PENDING_MS, ExtensionStatus, type ExtensionStatusProps } from "../../src/ui/components/ExtensionStatus.js";

const policy = (kind: ExtensionPolicy["kind"], minutes = 1, perTurn = 1): ExtensionPolicy => ({ kind, minutes, perTurn });

const NO_OFFER = { visible: false, exhausted: false, left: 0, minutes: 1 };

function renderStatus(over: Partial<ExtensionStatusProps> = {}) {
  const props: ExtensionStatusProps = {
    policy: policy("free"),
    offer: NO_OFFER,
    band: { visible: false, tier: "none" },
    overtime: 0,
    canSwitch: true,
    driverId: "p-alice",
    extendedCount: 0,
    notice: null,
    announcement: "",
    reducedMotion: false,
    onExtend: vi.fn(),
    onSwitch: vi.fn(),
    ...over,
  };
  const view = render(<ExtensionStatus {...props} />);
  return { props, ...view };
}

describe("ExtensionStatus（ルールの 1 行）", () => {
  it("Given 回数を決めて足す / When 描く / Then ルールの 1 行が出る", () => {
    renderStatus({ policy: policy("limited", 2, 3) });
    expect(screen.getByText("時間切れのルール：回数を決めて足す（1回2分・1人の番で3回まで）")).toBeTruthy();
  });
});

describe("ExtensionStatus（足す操作）", () => {
  it("Given 足せる / When 描く / Then 「+1 分」を読み上げ名つきで出し、あと何回かを添える", () => {
    renderStatus({ policy: policy("limited", 1, 2), offer: { visible: true, exhausted: false, left: 2, minutes: 1 } });
    expect(screen.getByRole("button", { name: "時間を1分足す" }).textContent).toBe("+1 分");
    expect(screen.getByText("この番であと2回")).toBeTruthy();
  });

  it("Given 自由に足す / When 描く / Then あと何回かは添えない", () => {
    renderStatus({ offer: { visible: true, exhausted: false, left: Infinity, minutes: 2 } });
    expect(screen.getByRole("button", { name: "時間を2分足す" }).textContent).toBe("+2 分");
    expect(screen.queryByText(/この番であと/)).toBeNull();
  });

  it("Given 足せる / When 押す / Then いまの運転者の席の識別子で onExtend を呼ぶ", async () => {
    // Given
    const { props } = renderStatus({ offer: { visible: true, exhausted: false, left: Infinity, minutes: 1 } });
    // When
    await userEvent.click(screen.getByRole("button", { name: "時間を1分足す" }));
    // Then
    expect(props.onExtend).toHaveBeenCalledWith("p-alice");
  });

  describe("押したあと、結果が届くまで", () => {
    const offer = { visible: true, exhausted: false, left: Infinity, minutes: 1 };
    const name = "時間を1分足す";

    it("Given 足せる / When 続けて 2 回押す / Then 送るのは 1 回で、ボタンは押せなくなる", () => {
      const { props } = renderStatus({ offer });
      const button = screen.getByRole("button", { name });

      fireEvent.click(button);
      fireEvent.click(button);

      expect(props.onExtend).toHaveBeenCalledTimes(1);
      expect((button as HTMLButtonElement).disabled).toBe(true);
    });

    it("Given 足せる / When 描き直しを挟まず（同じ処理の中で）2 回押す / Then 送るのは 1 回", () => {
      const { props } = renderStatus({ offer });
      const button = screen.getByRole("button", { name }) as HTMLButtonElement;

      // 1 つの act の中なので、1 回目の setState の描き直し（ボタンの disabled）は 2 回目の前に起きない
      act(() => {
        button.click();
        button.click();
      });

      expect(props.onExtend).toHaveBeenCalledTimes(1);
    });

    it("Given 押した / When 足した回数が増えた snapshot が届く / Then また押せる", () => {
      const { props, rerender } = renderStatus({ offer, extendedCount: 0 });
      fireEvent.click(screen.getByRole("button", { name }));

      rerender(<ExtensionStatus {...props} extendedCount={1} />);

      const button = screen.getByRole("button", { name }) as HTMLButtonElement;
      expect(button.disabled).toBe(false);
      fireEvent.click(button);
      expect(props.onExtend).toHaveBeenCalledTimes(2);
    });

    it("Given 押した / When 番が替わった snapshot が届く / Then 次の人の番ではまた押せる", () => {
      const { props, rerender } = renderStatus({ offer });
      fireEvent.click(screen.getByRole("button", { name }));

      rerender(<ExtensionStatus {...props} driverId="p-bob" />);

      expect((screen.getByRole("button", { name }) as HTMLButtonElement).disabled).toBe(false);
    });

    it("Given 押した / When snapshot が届かない（断り・接続が切れた） / Then 一定時間のあとまた押せる", () => {
      vi.useFakeTimers();
      try {
        renderStatus({ offer });
        fireEvent.click(screen.getByRole("button", { name }));
        expect((screen.getByRole("button", { name }) as HTMLButtonElement).disabled).toBe(true);

        act(() => {
          vi.advanceTimersByTime(EXTEND_PENDING_MS);
        });

        expect((screen.getByRole("button", { name }) as HTMLButtonElement).disabled).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  it("Given 出す時機でない / When 描く / Then 操作は出ない", () => {
    renderStatus();
    expect(screen.queryByRole("button", { name: /時間を.*足す/ })).toBeNull();
  });

  it("Given 使い切った / When 描く / Then 操作は出さず「この番の分は使い切りました」を出す", () => {
    renderStatus({ policy: policy("limited"), offer: { visible: false, exhausted: true, left: 0, minutes: 1 } });
    expect(screen.queryByRole("button", { name: /時間を.*足す/ })).toBeNull();
    expect(screen.getByText("この番の分は使い切りました")).toBeTruthy();
  });
});

describe("ExtensionStatus（過ぎた時間の帯）", () => {
  const wait = { policy: policy("wait"), band: { visible: true, tier: "over" as const }, overtime: 83 };

  it("Given 時間切れ / When 描く / Then 過ぎた時間・交代を待っています・交代するを出す", () => {
    renderStatus(wait);
    expect(screen.getByText("時間を過ぎています（+1:23）")).toBeTruthy();
    expect(screen.getByText("交代を待っています")).toBeTruthy();
    expect(screen.getByRole("button", { name: "交代する" })).toBeTruthy();
  });

  it("Given 2 分以内 / When 描く / Then 「2分を過ぎました」の字は出さない", () => {
    renderStatus(wait);
    expect(screen.queryByText("2分を過ぎました")).toBeNull();
  });

  it("Given 交代する / When 押す / Then onSwitch を呼ぶ", async () => {
    const { props } = renderStatus(wait);
    await userEvent.click(screen.getByRole("button", { name: "交代する" }));
    expect(props.onSwitch).toHaveBeenCalledTimes(1);
  });

  it("Given 一時停止中（時計が止まっている） / When 描く / Then 交代するは押せない（スキップと同じ）", () => {
    renderStatus({ ...wait, canSwitch: false });
    expect((screen.getByRole("button", { name: "交代する" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("Given 帯を出さない / When 描く / Then 交代するも出ない", () => {
    renderStatus({ policy: policy("wait") });
    expect(screen.queryByRole("button", { name: "交代する" })).toBeNull();
    expect(screen.queryByText("交代を待っています")).toBeNull();
  });

  it("Given 2 分を越えた / When 描く / Then 色だけでなく、字と印と data 属性で目立たせる", () => {
    // Given / When
    const { container } = renderStatus({ policy: policy("wait"), band: { visible: true, tier: "alert" }, overtime: 130 });
    // Then
    const band = container.querySelector(".extension-overtime");
    expect(band?.getAttribute("data-tier")).toBe("alert");
    expect(screen.getByText("2分を過ぎました")).toBeTruthy();
    // 字の隣に印（svg）が付く。色を抜いても見分けられる
    expect(screen.getByText("2分を過ぎました").closest(".extension-overtime-alert")?.querySelector("svg")).not.toBeNull();
  });

  it("Given 段がふつう / When 描く / Then data-tier は over", () => {
    const { container } = renderStatus(wait);
    expect(container.querySelector(".extension-overtime")?.getAttribute("data-tier")).toBe("over");
  });
});

describe("ExtensionStatus（知らせ）", () => {
  it("Given 足した知らせ / When 描く / Then 役割を名乗らない polite の領域に文言を出す", () => {
    // Given / When
    renderStatus({ notice: "Aliceの番に1分足しました" });
    // Then
    const region = screen.getByText("Aliceの番に1分足しました");
    expect(region.getAttribute("aria-live")).toBe("polite");
    expect(region.getAttribute("role")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("Given 知らせが無い / When 描く / Then 領域は空のまま残る（後から入る文言が読み上げられる）", () => {
    const { container } = renderStatus();
    const regions = [...container.querySelectorAll('[aria-live="polite"]')];
    expect(regions.length).toBeGreaterThanOrEqual(1);
    expect(regions.every((r) => (r.textContent ?? "") === "")).toBe(true);
  });

  it("Given 動きを減らさない設定 / When 知らせを出す / Then 動きの印（クラス）が付く", () => {
    renderStatus({ notice: "Aliceの番に1分足しました", reducedMotion: false });
    expect(screen.getByText("Aliceの番に1分足しました").className).toContain("extension-notice-motion");
  });

  it("Given 動きを減らす設定 / When 知らせを出す / Then 動きの印を付けない", () => {
    renderStatus({ notice: "Aliceの番に1分足しました", reducedMotion: true });
    expect(screen.getByText("Aliceの番に1分足しました").className).not.toContain("extension-notice-motion");
  });

  it("Given 過ぎた時間の読み上げ / When 描く / Then 画面に見えない polite の領域に流す", () => {
    const { container } = renderStatus({ announcement: "2分を過ぎました" });
    const region = [...container.querySelectorAll('[aria-live="polite"]')].find((r) => r.textContent === "2分を過ぎました");
    expect(region).toBeTruthy();
    expect(region?.className).toContain("ui-visually-hidden");
    expect(region?.getAttribute("role")).toBeNull();
  });
});
