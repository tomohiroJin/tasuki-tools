/**
 * `loadRecords` が、IndexedDB から読んだ値を**いまの形へ畳んでから**返すことを見る（#91・E18）。
 *
 * 履歴や App のテストは `loadRecords` そのものを差し替えるので、畳む処理を呼ぶことは
 * そこでは守られない。依存（fake-indexeddb）は足さず、`indexedDB.open` を
 * `loadRecords` が触る分だけの最小のスタブに差し替えて、実物の `loadRecords` を通す。
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { clearRecords, loadRecords } from "../../src/records/indexeddb.js";

/** 成功の通知を次の tick で起こすだけの、IDBRequest の最小の代役。 */
function succeedLater<T>(result: T): { result: T; onsuccess: (() => void) | null; onerror: (() => void) | null } {
  const request = { result, onsuccess: null as (() => void) | null, onerror: null as (() => void) | null };
  setTimeout(() => request.onsuccess?.(), 0);
  return request;
}

/** `getAll` が `stored` を返す DB を開く `indexedDB` のスタブ。 */
function stubIndexedDb(stored: unknown[]): void {
  const db = {
    close: () => {},
    transaction: () => ({
      oncomplete: null,
      objectStore: () => ({ index: () => ({ getAll: () => succeedLater(stored) }) }),
    }),
  };
  vi.stubGlobal("indexedDB", { open: () => succeedLater(db) });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

/**
 * @requirements #91 E18
 */
describe("loadRecords: 端末の記録を読む", () => {
  it("Given 旧い形の記録と壊れた値 / When 読む / Then 旧い形は topicTitle へ畳まれ、壊れた値は外れる", async () => {
    // Given
    stubIndexedDb([
      { id: "old", problemTitle: "FizzBuzz", language: "Go", difficulty: "easy", elapsedSeconds: 1, members: [], totalSwitches: 0, completedAt: 1 },
      { id: "broken" },
    ]);
    // When
    const records = await loadRecords();
    // Then
    expect(records).toEqual([
      { id: "old", topicTitle: "FizzBuzz", elapsedSeconds: 1, members: [], totalSwitches: 0, completedAt: 1 },
    ]);
  });
});

/**
 * `clearRecords` 用の最小の DB。`clear` の成功の後、`finish` が "complete" か "abort" なら tx の通知を起こす。
 * **resolve は transaction の確定（oncomplete）を待つ**ことを見るため、request の成功と tx の確定を別に起こす。
 */
function stubClearDb(finish: "complete" | "abort" | "none"): { modes: string[]; clear: ReturnType<typeof vi.fn> } {
  const modes: string[] = [];
  const tx: { oncomplete: (() => void) | null; onerror: (() => void) | null; onabort: (() => void) | null; error?: unknown } = {
    oncomplete: null,
    onerror: null,
    onabort: null,
  };
  const clear = vi.fn(() => {
    const request = succeedLater(undefined);
    setTimeout(() => {
      if (finish === "complete") tx.oncomplete?.();
      if (finish === "abort") tx.onabort?.();
    }, 5);
    return request;
  });
  const db = {
    close: () => {},
    transaction: (_name: string, mode: string) => {
      modes.push(mode);
      return Object.assign(tx, { objectStore: () => ({ clear }) });
    },
  };
  vi.stubGlobal("indexedDB", { open: () => succeedLater(db) });
  return { modes, clear };
}

/**
 * @requirements #671（端末の記録をすべて消す）
 */
describe("clearRecords: 端末の記録をすべて消す", () => {
  it("Given 記録のあるストア / When すべて消す / Then ストアの clear を 1 回呼び、書き込みの transaction で開く", async () => {
    const { modes, clear } = stubClearDb("complete");
    await clearRecords();
    expect(clear).toHaveBeenCalledTimes(1);
    expect(modes).toEqual(["readwrite"]);
  });

  it("Given request は成功したが transaction が確定していない / When 待つ / Then まだ終わらない（確定を待つ）", async () => {
    stubClearDb("none");
    let settled = false;
    void clearRecords().then(
      () => { settled = true; },
      () => { settled = true; },
    );
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(settled).toBe(false);
  });

  it("Given transaction が abort した / When すべて消す / Then 失敗として返す", async () => {
    stubClearDb("abort");
    await expect(clearRecords()).rejects.toBeDefined();
  });
});
