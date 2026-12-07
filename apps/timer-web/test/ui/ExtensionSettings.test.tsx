/**
 * ロビーの時間切れのルールの欄（#742）。
 *
 * @requirements #742
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import type { ExtensionPolicy } from "@tasuki/timer-core";
import { ExtensionSettings } from "../../src/ui/components/ExtensionSettings.js";
import { EXTENSION_KIND_HINT } from "../../src/ui/extension-text.js";

const render_ = (policy: ExtensionPolicy | undefined, onChange = vi.fn()) => {
  render(<ExtensionSettings policy={policy} onChange={onChange} />);
  return onChange;
};

const pressed = (name: string) => screen.getByRole("button", { name }).getAttribute("aria-pressed");

describe("ExtensionSettings（型を選ぶ）", () => {
  it("Given 方針の無い設定 / When 描く / Then 自由に足すが選ばれている（無い項目は自由に足す）", () => {
    render_(undefined);
    expect(pressed("自由に足す")).toBe("true");
    expect(pressed("足さない")).toBe("false");
  });

  it.each([
    ["足さない", "forbid"],
    ["回数を決めて足す", "limited"],
    ["交代を待つ", "wait"],
  ] as const)("Given 自由に足す・2 分・2 回 / When %s を選ぶ / Then 長さと回数を保って extension を載せる", async (name, kind) => {
    // Given
    const onChange = render_({ kind: "free", minutes: 2, perTurn: 2 });
    // When
    await userEvent.click(screen.getByRole("button", { name }));
    // Then
    expect(onChange).toHaveBeenCalledWith({ kind, minutes: 2, perTurn: 2 });
  });

  it("Given 選ばれている型 / When 描く / Then その型だけが aria-pressed", () => {
    render_({ kind: "wait", minutes: 1, perTurn: 1 });
    expect(pressed("交代を待つ")).toBe("true");
    expect(pressed("自由に足す")).toBe("false");
    expect(pressed("回数を決めて足す")).toBe("false");
    expect(pressed("足さない")).toBe("false");
  });

  it.each(["forbid", "limited", "wait", "free"] as const)("Given %s / When 描く / Then 型の添え書きが出る", (kind) => {
    render_({ kind, minutes: 1, perTurn: 1 });
    expect(screen.getByText(EXTENSION_KIND_HINT[kind])).toBeTruthy();
  });
});

describe("ExtensionSettings（長さと回数）", () => {
  it("Given 回数を決めて足す / When 描く / Then 長さと回数の両方の段を出す", () => {
    render_({ kind: "limited", minutes: 2, perTurn: 3 });
    expect(screen.getByRole("group", { name: "1回に足す時間" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "1人の番で足せる回数" })).toBeTruthy();
    expect(pressed("2分")).toBe("true");
    expect(pressed("3回")).toBe("true");
  });

  it("Given 自由に足す / When 描く / Then 長さの段だけを出す（回数は読まない）", () => {
    render_({ kind: "free", minutes: 3, perTurn: 1 });
    expect(screen.getByRole("group", { name: "1回に足す時間" })).toBeTruthy();
    expect(screen.queryByRole("group", { name: "1人の番で足せる回数" })).toBeNull();
    expect(pressed("3分")).toBe("true");
  });

  it.each(["forbid", "wait"] as const)("Given %s / When 描く / Then 長さも回数も出さず添え書きだけ", (kind) => {
    render_({ kind, minutes: 1, perTurn: 1 });
    expect(screen.queryByRole("group", { name: "1回に足す時間" })).toBeNull();
    expect(screen.queryByRole("group", { name: "1人の番で足せる回数" })).toBeNull();
  });

  it("Given 回数を決めて足す / When 長さを 3 分にする / Then 型と回数を保つ", async () => {
    const onChange = render_({ kind: "limited", minutes: 1, perTurn: 2 });
    await userEvent.click(screen.getByRole("button", { name: "3分" }));
    expect(onChange).toHaveBeenCalledWith({ kind: "limited", minutes: 3, perTurn: 2 });
  });

  it("Given 回数を決めて足す / When 回数を 3 回にする / Then 型と長さを保つ", async () => {
    const onChange = render_({ kind: "limited", minutes: 2, perTurn: 1 });
    await userEvent.click(screen.getByRole("button", { name: "3回" }));
    expect(onChange).toHaveBeenCalledWith({ kind: "limited", minutes: 2, perTurn: 3 });
  });
});
