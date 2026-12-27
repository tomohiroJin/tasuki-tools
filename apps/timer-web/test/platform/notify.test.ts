// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { notifyDriverChange, requestPermissionIfEnabling } from "../../src/platform/notify.js";
import type { NotifyPreferences } from "../../src/prefs/local-prefs.js";

/** テスト用のデフォルト NotifyPreferences */
const basePrefs: NotifyPreferences = {
  enabled: false,
  soundId: "chime",
  volume: 0.7,
  osNotify: true,
  countdownEnabled: false,
  countdownSeconds: 15,
  countdownMode: "tone",
  countdownVoiceId: "voice-male",
};

describe("requestPermissionIfEnabling", () => {
  let requestPermission: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    requestPermission = vi.fn().mockResolvedValue("granted");
    vi.stubGlobal("Notification", Object.assign(vi.fn(), { requestPermission }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("enabled が true になり osNotify が ON なら許可を要求して true を返す", async () => {
    // Given
    const patch: Partial<NotifyPreferences> = { enabled: true };
    const next: NotifyPreferences = { ...basePrefs, enabled: true };
    // When
    const result = await requestPermissionIfEnabling(patch, next);
    // Then
    expect(requestPermission).toHaveBeenCalledTimes(1);
    expect(result).toBe(true);
  });

  it("enabled が true だが osNotify が OFF なら許可を要求せず null を返す", async () => {
    // Given
    const patch: Partial<NotifyPreferences> = { enabled: true };
    const next: NotifyPreferences = { ...basePrefs, enabled: true, osNotify: false };
    // When
    const result = await requestPermissionIfEnabling(patch, next);
    // Then
    expect(requestPermission).not.toHaveBeenCalled();
    expect(result).toBeNull();
  });

  it("enabled が変化していない（patch に enabled なし）なら許可を要求せず null を返す", async () => {
    // Given
    const patch: Partial<NotifyPreferences> = { soundId: "bell" };
    const next: NotifyPreferences = { ...basePrefs, soundId: "bell" };
    // When
    const result = await requestPermissionIfEnabling(patch, next);
    // Then
    expect(requestPermission).not.toHaveBeenCalled();
    expect(result).toBeNull();
  });

  it("enabled が false に変わる場合は許可を要求せず null を返す", async () => {
    // Given
    const patch: Partial<NotifyPreferences> = { enabled: false };
    const next: NotifyPreferences = { ...basePrefs, enabled: false };
    // When
    const result = await requestPermissionIfEnabling(patch, next);
    // Then
    expect(requestPermission).not.toHaveBeenCalled();
    expect(result).toBeNull();
  });

  it("許可が denied の場合は false を返す", async () => {
    // Given
    requestPermission.mockResolvedValue("denied");
    const patch: Partial<NotifyPreferences> = { enabled: true };
    const next: NotifyPreferences = { ...basePrefs, enabled: true };
    // When
    const result = await requestPermissionIfEnabling(patch, next);
    // Then
    expect(result).toBe(false);
  });
});

/**
 * `Object.defineProperty` で入れた値は `vi.unstubAllGlobals()` では戻らない。
 * 戻さないと、後から足したテストが前のテストの `hidden` を引き継いで偽の緑になる。
 */
const hiddenBefore = Object.getOwnPropertyDescriptor(document, "hidden");
function restoreHidden(): void {
  if (hiddenBefore) Object.defineProperty(document, "hidden", hiddenBefore);
  else Reflect.deleteProperty(document, "hidden");
}

describe("OS 通知の発火条件", () => {
  let ctor: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    ctor = vi.fn();
    // Notification をモック（permission=granted）。
    vi.stubGlobal("Notification", Object.assign(ctor, { permission: "granted" }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    restoreHidden();
  });

  it("タブが前面（hidden=false）のときは通知を出さない", () => {
    // Given
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    // When
    notifyDriverChange("Alice");
    // Then
    expect(ctor).not.toHaveBeenCalled();
  });

  it("タブが背面（hidden=true）のときだけ通知を出す", () => {
    // Given
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    // When
    notifyDriverChange("Alice");
    // Then
    expect(ctor).toHaveBeenCalledTimes(1);
  });

  it("permission が granted でないときは通知を出さない（回帰テスト）", () => {
    // Given
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    vi.stubGlobal("Notification", Object.assign(ctor, { permission: "denied" }));
    // When
    notifyDriverChange("Bob");
    // Then
    expect(ctor).not.toHaveBeenCalled();
  });
});
