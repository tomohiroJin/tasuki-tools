// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";

vi.mock("../../src/platform/sound.js", () => ({ playChime: vi.fn(), vibrateSwitch: vi.fn() }));
vi.mock("../../src/platform/notify.js", () => ({ notifyTimeUp: vi.fn() }));

import { playChime, vibrateSwitch } from "../../src/platform/sound.js";
import { notifyTimeUp } from "../../src/platform/notify.js";
import { useExtensionAlert, type ExtensionAlertInput } from "../../src/ui/use-extension-alert.js";
import { secondsLeft } from "@tasuki/timer-core/aggregate";
import { overtimeSeconds, type ServerClock } from "@tasuki/timer-core";
import { displayRemainingSeconds } from "../../src/ui/session-view.js";
import { overtimeBand } from "../../src/ui/extension-view.js";
import { useNowTick } from "../../src/ui/use-now-tick.js";

const on = { enabled: true, soundId: "bell", osNotify: true, volume: 0.4, countdownEnabled: false, countdownSeconds: 15, countdownMode: "tone" as const, countdownVoiceId: "voice-male" as const };
const off = { ...on, enabled: false };

const base: ExtensionAlertInput = {
  supported: true,
  totalCount: 0,
  totalSeconds: 0,
  driverIndex: 0,
  driverName: "Alice",
  bandVisible: false,
  tier: "none",
  running: true,
  clockHasTime: true,
  notify: on,
};

/** 文字列の末尾のゼロ幅スペースを外す（同じ文言でも読み上げ直されるよう、交互に付く） */
const plain = (text: string | null | undefined) => (text ?? "").replace(/\u200b/g, "");

function setup(initial: Partial<ExtensionAlertInput> = {}) {
  return renderHook((props: ExtensionAlertInput) => useExtensionAlert(props), { initialProps: { ...base, ...initial } });
}

/** @requirements #742 */
describe("useExtensionAlert（足した知らせ）", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.useRealTimers());

  it("Given 最初の描画 / When 足した回数が 0 以外でも / Then 知らせない（入り直した直後は出さない）", () => {
    const { result } = setup({ totalCount: 3, totalSeconds: 180 });
    expect(result.current.notice).toBeNull();
    expect(playChime).not.toHaveBeenCalled();
  });

  it("Given 同じ運転者 / When 足した回数が増える / Then 運転者の名前つきで知らせ、音を鳴らす", () => {
    // Given
    const { result, rerender } = setup();
    // When
    rerender({ ...base, totalCount: 1, totalSeconds: 120 });
    // Then
    expect(plain(result.current.notice)).toBe("Aliceの番を2分延長しました");
    expect(playChime).toHaveBeenCalledWith("bell", 0.4);
  });

  it("Given 知らせた / When 同じ値で再描画 / Then 二度出さない・二度鳴らさない", () => {
    // Given
    const { rerender } = setup();
    rerender({ ...base, totalCount: 1, totalSeconds: 60 });
    // When
    rerender({ ...base, totalCount: 1, totalSeconds: 60 });
    rerender({ ...base, totalCount: 1, totalSeconds: 60, tier: "none" });
    // Then
    expect(playChime).toHaveBeenCalledTimes(1);
  });

  it("Given 通知の設定が切 / When 足される / Then 知らせは出すが音は鳴らさない", () => {
    // Given
    const { result, rerender } = setup({ notify: off });
    // When
    rerender({ ...base, notify: off, totalCount: 1, totalSeconds: 60 });
    // Then
    expect(plain(result.current.notice)).toBe("Aliceの番を1分延長しました");
    expect(playChime).not.toHaveBeenCalled();
  });

  it("Given 足す回数が増えたが運転者が替わった / When 描く / Then 知らせない（別の番の分）", () => {
    // Given
    const { result, rerender } = setup();
    // When
    rerender({ ...base, driverIndex: 1, driverName: "Bob", totalCount: 1, totalSeconds: 60 });
    // Then
    expect(result.current.notice).toBeNull();
  });

  it("Given サーバーが配らない（旧サーバー） / When 値が増える / Then 知らせない", () => {
    const { result, rerender } = setup({ supported: false });
    rerender({ ...base, supported: false, totalCount: 1, totalSeconds: 60 });
    expect(result.current.notice).toBeNull();
  });

  it("Given 同じ文言を続けて足す / When 2 回目 / Then 文字列が変わる（読み上げが繰り返される）", () => {
    // Given
    const { result, rerender } = setup();
    rerender({ ...base, totalCount: 1, totalSeconds: 60 });
    const first = result.current.notice;
    // When
    rerender({ ...base, totalCount: 2, totalSeconds: 120 });
    // Then
    expect(plain(result.current.notice)).toBe(plain(first));
    expect(result.current.notice).not.toBe(first);
  });

  it("Given 知らせた / When 5 秒たつ / Then 表示を消す", () => {
    // Given
    vi.useFakeTimers();
    const { result, rerender } = setup();
    rerender({ ...base, totalCount: 1, totalSeconds: 60 });
    expect(result.current.notice).not.toBeNull();
    // When
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    // Then
    expect(result.current.notice).toBeNull();
  });
});

/** @requirements #742 */
describe("useExtensionAlert（過ぎた時間の読み上げ）", () => {
  beforeEach(() => vi.clearAllMocks());

  it("Given 帯が出ていない / When 帯が出る / Then 過ぎていることと交代を待っていることを読み上げる", () => {
    // Given
    const { result, rerender } = setup();
    // When
    rerender({ ...base, bandVisible: true });
    // Then
    expect(plain(result.current.announcement)).toBe("超過しています。交代を待っています");
  });

  it("Given 最初から帯が出ている（入り直した） / When 描く / Then 読み上げない", () => {
    const { result } = setup({ bandVisible: true, tier: "over" });
    expect(result.current.announcement).toBe("");
  });

  it("Given 過ぎている / When 2 分を越える / Then 「2分を超過しました」を読み上げる", () => {
    // Given
    const { result, rerender } = setup({ bandVisible: true, tier: "over" });
    // When
    rerender({ ...base, bandVisible: true, tier: "alert" });
    // Then
    expect(plain(result.current.announcement)).toBe("2分を超過しました");
  });

  it("Given 2 分を越えている / When 同じ段で再描画 / Then 読み直さない", () => {
    // Given
    const { result, rerender } = setup({ bandVisible: true, tier: "over" });
    rerender({ ...base, bandVisible: true, tier: "alert" });
    const first = result.current.announcement;
    // When
    rerender({ ...base, bandVisible: true, tier: "alert" });
    // Then
    expect(result.current.announcement).toBe(first);
  });
});

/** @requirements #742 */
describe("useExtensionAlert（交代を待つ・時間切れの知らせ）", () => {
  beforeEach(() => vi.clearAllMocks());

  it("Given 走っている / When 帯が出る（時間切れを跨ぐ） / Then 音・振動・OS 通知で 1 回だけ知らせる", () => {
    // Given
    const { rerender } = setup();
    // When
    rerender({ ...base, bandVisible: true });
    rerender({ ...base, bandVisible: true, tier: "over" });
    // Then
    expect(playChime).toHaveBeenCalledTimes(1);
    expect(playChime).toHaveBeenCalledWith("bell", 0.4);
    expect(vibrateSwitch).toHaveBeenCalledTimes(1);
    expect(notifyTimeUp).toHaveBeenCalledTimes(1);
    expect(notifyTimeUp).toHaveBeenCalledWith("時間を超過しました。交代を待っています");
  });

  it("Given 最初から帯が出ている（入り直した・すでに過ぎている） / When 描く / Then 鳴らさない", () => {
    setup({ bandVisible: true, tier: "over" });

    expect(playChime).not.toHaveBeenCalled();
    expect(notifyTimeUp).not.toHaveBeenCalled();
  });

  it("Given 一時停止中（時計が止まっている） / When 帯が出る / Then 鳴らさない", () => {
    const { rerender } = setup({ running: false });

    rerender({ ...base, running: false, bandVisible: true });

    expect(playChime).not.toHaveBeenCalled();
    expect(vibrateSwitch).not.toHaveBeenCalled();
    expect(notifyTimeUp).not.toHaveBeenCalled();
  });

  it("Given 通知の設定が切 / When 帯が出る / Then 鳴らさない（読み上げは出る）", () => {
    const { result, rerender } = setup({ notify: off });

    rerender({ ...base, notify: off, bandVisible: true });

    expect(playChime).not.toHaveBeenCalled();
    expect(notifyTimeUp).not.toHaveBeenCalled();
    expect(plain(result.current.announcement)).toBe("超過しています。交代を待っています");
  });

  it("Given OS 通知が切 / When 帯が出る / Then 音と振動だけ", () => {
    const quiet = { ...on, osNotify: false };
    const { rerender } = setup({ notify: quiet });

    rerender({ ...base, notify: quiet, bandVisible: true });

    expect(playChime).toHaveBeenCalledTimes(1);
    expect(notifyTimeUp).not.toHaveBeenCalled();
  });

  it("Given 知らせた / When 2 分を越える / Then 時間切れの知らせは重ねない（読み上げだけ）", () => {
    const { rerender } = setup();
    rerender({ ...base, bandVisible: true, tier: "over" });

    rerender({ ...base, bandVisible: true, tier: "alert" });

    expect(playChime).toHaveBeenCalledTimes(1);
    expect(notifyTimeUp).toHaveBeenCalledTimes(1);
  });

  it("Given サーバーが配らない（旧サーバー） / When 帯が出る / Then 鳴らさない", () => {
    const { rerender } = setup({ supported: false });

    rerender({ ...base, supported: false, bandVisible: true });

    expect(playChime).not.toHaveBeenCalled();
  });

  it("Given 知らせた / When 時間リセットや交代で残りが戻り（時計に残りがある）もう一度時間切れ / Then もう一度鳴らす", () => {
    const { rerender } = setup({ clockHasTime: true });
    rerender({ ...base, clockHasTime: false, bandVisible: true });
    expect(playChime).toHaveBeenCalledTimes(1);

    rerender({ ...base, clockHasTime: true, bandVisible: false });
    rerender({ ...base, clockHasTime: true, bandVisible: true });

    expect(playChime).toHaveBeenCalledTimes(2);
  });
});

/** 再開の最初の描画では画面の時計（now）がまだ古く、帯が 1 描画だけ消える。Session と同じ組み合わせで通す */
describe("useExtensionAlert（一時停止から再開しても時間切れを知らせ直さない・#742）", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.useRealTimers());

  const policy = { kind: "wait" } as unknown as Parameters<typeof overtimeBand>[0]["policy"];

  function useScreen(clock: ServerClock) {
    const now = useNowTick(clock.running, clock.anchorServerTime);
    const remaining = displayRemainingSeconds(300, secondsLeft(clock, now, 0), 0);
    const band = overtimeBand({
      supported: true,
      policy,
      secondsLeft: remaining,
      overtime: overtimeSeconds(clock, now, 0),
      running: clock.running,
    });
    useExtensionAlert({
      ...base,
      bandVisible: band.visible,
      tier: band.tier,
      running: clock.running,
      clockHasTime: clock.secondsLeftAtAnchor > 0,
    });
    return band.visible;
  }

  const clockOf = (over: Partial<ServerClock>): ServerClock =>
    ({ running: true, anchorServerTime: 0, secondsLeftAtAnchor: 0, intervalSeconds: 300, overtimeSecondsAtAnchor: 0, ...over }) as ServerClock;

  it("Given 時間切れを知らせた / When 一時停止して 60 秒後に再開 / Then 知らせは合計 1 回", () => {
    // Given: 時間切れのあと 30 秒走った
    vi.useFakeTimers();
    vi.setSystemTime(100_000);
    const { rerender } = renderHook((c: ServerClock) => useScreen(c), {
      initialProps: clockOf({ running: true, anchorServerTime: 100_000, secondsLeftAtAnchor: 1 }),
    });
    act(() => {
      vi.setSystemTime(101_000);
      vi.advanceTimersByTime(1000);
    });
    expect(playChime).toHaveBeenCalledTimes(1);
    act(() => {
      vi.setSystemTime(130_000);
      vi.advanceTimersByTime(200);
    });
    // When: T で一時停止（帯は出たまま）
    rerender(clockOf({ running: false, anchorServerTime: 130_000, secondsLeftAtAnchor: 0, overtimeSecondsAtAnchor: 29 }));
    // T+60 秒に再開
    act(() => {
      vi.setSystemTime(190_000);
    });
    rerender(clockOf({ running: true, anchorServerTime: 190_000, secondsLeftAtAnchor: 0, overtimeSecondsAtAnchor: 29 }));
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    // Then
    expect(playChime).toHaveBeenCalledTimes(1);
    expect(notifyTimeUp).toHaveBeenCalledTimes(1);
  });
});
