/**
 * SessionConfigPanel（交代間隔＋詳細設定）のテスト。ConfigPanel から分割（v2.9）。
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import React from "react";
import { SessionConfigPanel } from "../../src/ui/components/SessionConfigPanel.js";
import type { SessionConfig } from "@tasuki/timer-core";

const config: SessionConfig = { intervalMinutes: 7 };

describe("SessionConfigPanel", () => {
  it("交代間隔グループが表示される", () => {
    render(<SessionConfigPanel config={config} eligibleSeats={1} onChange={vi.fn()} />);
    expect(screen.getByRole("group", { name: /交代間隔/ })).toBeTruthy();
  });

  it("交代間隔ボタンを押すと交代間隔が変更される", () => {
    // Given
    const onChange = vi.fn();
    render(<SessionConfigPanel config={config} eligibleSeats={1} onChange={onChange} />);
    // When
    fireEvent.click(screen.getByRole("button", { name: "10分" }));
    // Then
    expect(onChange).toHaveBeenCalledWith({ intervalMinutes: 10 });
  });

  it("詳細設定のナビゲータートグルを押すとナビゲーター機能が有効になる", () => {
    // Given
    const onChange = vi.fn();
    render(<SessionConfigPanel config={config} eligibleSeats={1} onChange={onChange} />);
    // When
    fireEvent.click(screen.getByRole("checkbox", { name: /ナビゲーター/ }));
    // Then
    expect(onChange).toHaveBeenCalledWith({ navigatorEnabled: true });
  });

  it("ナビゲーターの説明は、実際の決め方（直前にドライバーをした人）と合っている（#705）", () => {
    render(<SessionConfigPanel config={config} eligibleSeats={1} onChange={vi.fn()} />);
    expect(screen.getByText("直前にドライバーをした人をナビゲーター（指示役）として強調表示します。")).toBeTruthy();
  });

  it("ランダム交代のトグルを押すと、交代先の決め方がランダムになる（#660）", () => {
    // Given（設定に rotationMode が無い = 輪の順）
    const onChange = vi.fn();
    render(<SessionConfigPanel config={config} eligibleSeats={1} onChange={onChange} />);
    const toggle = screen.getByRole("checkbox", { name: /ランダム/ }) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    // When
    fireEvent.click(toggle);
    // Then
    expect(onChange).toHaveBeenCalledWith({ rotationMode: "random" });
  });

  it("ランダム交代のルームでは、トグルが入っていて、押すと輪の順に戻る（#660）", () => {
    // Given
    const onChange = vi.fn();
    render(<SessionConfigPanel config={{ ...config, rotationMode: "random" }} eligibleSeats={1} onChange={onChange} />);
    const toggle = screen.getByRole("checkbox", { name: /ランダム/ }) as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    // When
    fireEvent.click(toggle);
    // Then
    expect(onChange).toHaveBeenCalledWith({ rotationMode: "order" });
  });

  it("輪の順と明示されたルームでは、ランダム交代のトグルは入っていない（#660）", () => {
    render(<SessionConfigPanel config={{ ...config, rotationMode: "order" }} eligibleSeats={1} onChange={vi.fn()} />);
    expect((screen.getByRole("checkbox", { name: /ランダム/ }) as HTMLInputElement).checked).toBe(false);
  });

  it("休憩リマインダが存在しない", () => {
    render(<SessionConfigPanel config={config} eligibleSeats={1} onChange={vi.fn()} />);
    expect(screen.queryByText(/休憩リマインダ/)).toBeNull();
  });
});

/** @requirements #742 */
describe("SessionConfigPanel × 時間切れのルール", () => {
  it("Given サーバーがルールを配る / When 描く / Then 交代間隔の下（詳細設定の外）にルールの欄が出る", () => {
    // Given / When
    const { container } = render(
      <SessionConfigPanel config={config} eligibleSeats={1} onChange={vi.fn()} extensionSupported />,
    );
    // Then
    const field = screen.getByRole("group", { name: "時間切れのルール" });
    expect(field).toBeTruthy();
    expect(container.querySelector("details")?.contains(field)).toBe(false);
  });

  it("Given サーバーがルールを配らない（旧サーバー） / When 描く / Then 欄を出さない", () => {
    render(<SessionConfigPanel config={config} eligibleSeats={1} onChange={vi.fn()} />);
    expect(screen.queryByRole("group", { name: "時間切れのルール" })).toBeNull();
    expect(screen.queryByText("回数を決めて足す")).toBeNull();
  });

  it("Given ルールの欄 / When 型を選ぶ / Then config.set の差分に extension だけを載せる", () => {
    // Given
    const onChange = vi.fn();
    render(<SessionConfigPanel config={config} eligibleSeats={1} onChange={onChange} extensionSupported />);
    // When
    fireEvent.click(screen.getByRole("button", { name: "交代を待つ" }));
    // Then
    expect(onChange).toHaveBeenCalledWith({ extension: { kind: "wait", minutes: 1, perTurn: 1 } });
  });

  it("Given 設定に extension がある / When 描く / Then その型が選ばれている", () => {
    render(
      <SessionConfigPanel
        config={{ ...config, extension: { kind: "limited", minutes: 2, perTurn: 2 } }}
        eligibleSeats={1}
        onChange={vi.fn()}
        extensionSupported
      />,
    );
    expect(screen.getByRole("button", { name: "回数を決めて足す" }).getAttribute("aria-pressed")).toBe("true");
  });
});
