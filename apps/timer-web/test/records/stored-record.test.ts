/**
 * 端末（IndexedDB）に保存された完成記録を、いまの形へ畳む（#91・spec §5.5）。
 *
 * IndexedDB の記録は端末に残り続けるので、#91 PR 3 より前の形（`problemTitle`・
 * `language`・`difficulty`）と新しい形（`topicTitle`・null 可）が混ざって並ぶ。
 */
import { describe, it, expect } from "vitest";
import { normalizeStoredRecord, recordsFromStore } from "../../src/records/stored-record.js";

/** 新しい形の最小の記録。 */
function aStored(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { id: "a", topicTitle: "FizzBuzz", elapsedSeconds: 1, members: [], totalSwitches: 0, completedAt: 1, ...overrides };
}

/**
 * @requirements #91 E18（旧い形の記録は、お題名を記録のお題のタイトルとして出す）
 */
describe("端末に保存された記録を読む", () => {
  it("Given 旧い形（problemTitle・language・difficulty） / When 読む / Then topicTitle に畳まれる", () => {
    // Given
    const raw = { id: "a", problemTitle: "FizzBuzz", language: "Go", difficulty: "easy", elapsedSeconds: 1, members: [], totalSwitches: 0, completedAt: 1 };
    // When
    const record = normalizeStoredRecord(raw);
    // Then
    expect(record?.topicTitle).toBe("FizzBuzz");
    expect(record).not.toHaveProperty("problemTitle");
    expect(record).not.toHaveProperty("language");
    expect(record).not.toHaveProperty("difficulty");
  });

  it("Given 新しい形で topicTitle が null / When 読む / Then null のまま（旧い形と取り違えない）", () => {
    // Given: 旧い項目も混ざっている（null を「無い」と取り違えると problemTitle を拾ってしまう）
    const raw = aStored({ topicTitle: null, problemTitle: "旧いお題" });
    // When
    const record = normalizeStoredRecord(raw);
    // Then
    expect(record).not.toBeNull();
    expect(record?.topicTitle).toBeNull();
  });

  it("Given 新しい形でタイトルあり / When 読む / Then 項目がそのまま写る", () => {
    // Given
    const raw = aStored({ roomId: "R1", driverCounts: [1, 2], rounds: 1, members: ["あや", "ボブ"] });
    // When
    const record = normalizeStoredRecord(raw);
    // Then
    expect(record).toEqual({
      id: "a", roomId: "R1", topicTitle: "FizzBuzz", elapsedSeconds: 1, members: ["あや", "ボブ"],
      totalSwitches: 0, completedAt: 1, driverCounts: [1, 2], rounds: 1,
    });
  });

  it.each([
    ["id", { id: undefined }],
    ["completedAt", { completedAt: "昨日" }],
    ["elapsedSeconds", { elapsedSeconds: undefined }],
    ["totalSwitches", { totalSwitches: null }],
    ["members", { members: "あや" }],
  ])("Given 必須の項目（%s）が欠けた値 / When 読む / Then null（一覧から外す）", (_name, broken) => {
    // Given
    const raw = aStored(broken);
    // When
    const record = normalizeStoredRecord(raw);
    // Then
    expect(record).toBeNull();
  });

  it.each([
    ["members に文字列でない要素", { members: ["あや", 3], driverCounts: [1, 2] }],
    ["driverCounts に数でない要素", { members: ["あや", "ボブ"], driverCounts: [1, "2"] }],
  ])("Given %s / When 読む / Then 記録ごと null（要素だけ落とすと添字がずれる）", (_name, broken) => {
    // Given
    const raw = aStored(broken);
    // When
    const record = normalizeStoredRecord(raw);
    // Then
    expect(record).toBeNull();
  });

  it.each([[null], [undefined], ["文字列"], [42]])("Given オブジェクトでない値（%s） / When 読む / Then null", (raw) => {
    expect(normalizeStoredRecord(raw)).toBeNull();
  });
});

/**
 * @requirements #91 E18
 */
describe("IndexedDB から読んだ値の列を畳む", () => {
  it("Given 旧い形・新しい形・壊れた値が混ざった列 / When 畳む / Then 旧い形は topicTitle へ畳まれ、壊れた値は外れる", () => {
    // Given
    const raw = [
      { id: "old", problemTitle: "FizzBuzz", language: "Go", difficulty: "easy", elapsedSeconds: 1, members: [], totalSwitches: 0, completedAt: 1 },
      aStored({ id: "new", topicTitle: null }),
      { id: "broken" },
    ];
    // When
    const records = recordsFromStore(raw);
    // Then
    expect(records.map((r) => [r.id, r.topicTitle])).toEqual([["old", "FizzBuzz"], ["new", null]]);
  });
});

/** @requirements #742（保存した記録の時間切れのルール。項目の無い古い記録は今までどおり読める） */
describe("端末に保存された記録の時間切れのルール（#742）", () => {
  const validExtension = () => ({
    policy: { kind: "limited", minutes: 2, perTurn: 3 },
    counts: [2, 0],
    totalCount: 2,
    totalSeconds: 240,
    overtimeSeconds: 12.5,
  });

  it("Given extension を持つ記録 / When 読む / Then 方針・席ごとの回数・合計・過ぎた時間を保つ", () => {
    const record = normalizeStoredRecord(aStored({ members: ["あや", "ボブ"], extension: validExtension() }));
    expect(record?.extension).toEqual(validExtension());
  });

  it("Given extension の無い古い記録 / When 読む / Then extension の項目を持たない", () => {
    const record = normalizeStoredRecord(aStored({ members: ["あや", "ボブ"] }));
    expect(record).not.toBeNull();
    expect(record).not.toHaveProperty("extension");
  });

  it("Given counts の長さが members と違う / When 読む / Then extension だけを落とし、記録は残す", () => {
    const record = normalizeStoredRecord(aStored({ members: ["あや"], extension: validExtension() }));
    expect(record).not.toBeNull();
    expect(record?.members).toEqual(["あや"]);
    expect(record).not.toHaveProperty("extension");
  });

  it.each([
    ["方針の型が未知", { policy: { kind: "unknown", minutes: 1, perTurn: 1 } }],
    ["方針の長さが範囲外", { policy: { kind: "free", minutes: 9, perTurn: 1 } }],
    ["回数が負", { counts: [-1, 0] }],
    ["合計が文字列", { totalCount: "2" }],
    ["過ぎた時間が負", { overtimeSeconds: -1 }],
  ])("Given %s / When 読む / Then extension だけを落とし、記録は残す", (_name, broken) => {
    const record = normalizeStoredRecord(aStored({ members: ["あや", "ボブ"], extension: { ...validExtension(), ...broken } }));
    expect(record).not.toBeNull();
    expect(record).not.toHaveProperty("extension");
  });

  it("Given extension に知らない項目が混ざる / When 読む / Then 知っている項目だけを保つ", () => {
    const record = normalizeStoredRecord(aStored({ members: ["あや", "ボブ"], extension: { ...validExtension(), future: "x" } }));
    expect(record?.extension).toEqual(validExtension());
  });
});
