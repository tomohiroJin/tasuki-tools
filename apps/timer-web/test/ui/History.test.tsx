/**
 * History（端末ローカル記録の履歴ビュー）のテスト
 * 完了記録は IndexedDB に保存されているが閲覧画面が無かった。
 * loadRecords/deleteRecord をモックし、表示・空状態・削除・戻る導線を検証する。
 */

import { afterEach, describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import React from "react";

// indexeddb はモックして実 DB に触れない（既存 web テストの流儀）。
vi.mock("../../src/records/indexeddb.js", () => ({
  loadRecords: vi.fn(),
  deleteRecord: vi.fn(),
  clearRecords: vi.fn(),
}));

import { History } from "../../src/ui/History.js";
import { loadRecords, deleteRecord, clearRecords } from "../../src/records/indexeddb.js";

const mockLoadRecords = vi.mocked(loadRecords);
const mockDeleteRecord = vi.mocked(deleteRecord);
const mockClearRecords = vi.mocked(clearRecords);

const baseRecord = {
  id: "rec-1",
  topicTitle: "FizzBuzz" as string | null,
  elapsedSeconds: 305,
  members: ["Alice", "Bob"],
  totalSwitches: 4,
  completedAt: new Date("2026-06-01T10:30:00").getTime(),
};

/**
 * @requirements v2.3 #5
 */
describe("History（履歴ビュー）", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDeleteRecord.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("選んだ履歴をコピーし、旧記録で未記録の数値は未記録と示す（#408）", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    mockLoadRecords.mockResolvedValue([
      { ...baseRecord, id: "other", topicTitle: "別のお題", completedAt: baseRecord.completedAt + 1 },
      { ...baseRecord, topicTitle: null },
    ]);
    render(<History onBack={vi.fn()} />);

    const record = (await screen.findAllByRole("listitem")).find(
      (item) => within(item).queryByText("お題なし"),
    )!;
    expect(writeText).not.toHaveBeenCalled();
    fireEvent.click(within(record).getByRole("button", { name: /Markdown をコピー.*お題なし/ }));

    expect(await within(record).findByText("コピーしました")).toBeTruthy();
    expect(within(screen.getByText("別のお題").closest("li")!).queryByText("コピーしました")).toBeNull();
    expect(writeText).toHaveBeenCalledExactlyOnceWith([
      "セッションまとめ",
      "",
      "- お題：お題なし",
      "- 所要時間：5分05秒",
      "- 交代回数：4回",
      "- 周回数：未記録",
      "- 参加者（2人）",
      "  - 「Alice」（担当回数は未記録）",
      "  - 「Bob」（担当回数は未記録）",
    ].join("\n"));
  });

  it("保存済み記録のお題タイトル・所要時間・交代回数・日時を表示する", async () => {
    // Given
    mockLoadRecords.mockResolvedValue([baseRecord]);
    // When
    render(<History onBack={vi.fn()} />);
    // Then
    expect(await screen.findByText("FizzBuzz")).toBeTruthy(); // お題タイトル
    expect(screen.getByText(/5分05秒|05:05/)).toBeTruthy(); // 所要時間（305 秒 = 5分05秒 / 05:05 のいずれか）
    expect(screen.getByText(/4回/)).toBeTruthy(); // 交代回数
    expect(screen.getByText(/2026/)).toBeTruthy(); // 日時（年が含まれる）
  });

  it("記録が空のとき空状態の案内を表示する", async () => {
    // Given
    mockLoadRecords.mockResolvedValue([]);
    // When
    render(<History onBack={vi.fn()} />);
    // Then
    expect(await screen.findByText(/記録がありません|まだ記録がありません/)).toBeTruthy();
  });

  it("削除ボタンを押すと該当記録が削除され一覧から消える", async () => {
    // Given
    mockLoadRecords.mockResolvedValue([baseRecord]);
    render(<History onBack={vi.fn()} />);
    expect(await screen.findByText("FizzBuzz")).toBeTruthy();
    // When
    fireEvent.click(screen.getByRole("button", { name: /削除/ }));
    // Then
    expect(mockDeleteRecord).toHaveBeenCalledWith("rec-1");
    await waitFor(() => {
      expect(screen.queryByText("FizzBuzz")).toBeNull();
    });
  });

  it("「戻る」を押すと呼び出し元へ戻る", async () => {
    // Given
    mockLoadRecords.mockResolvedValue([baseRecord]);
    const onBack = vi.fn();
    render(<History onBack={onBack} />);
    expect(await screen.findByText("FizzBuzz")).toBeTruthy();
    // When
    fireEvent.click(screen.getByRole("button", { name: /戻る/ }));
    // Then
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

/**
 * @requirements #91 E23（お題なしの記録は「お題なし」と出し、削除を完了日時で区別できる名前で示す）
 */
describe("History: お題なしの記録と削除ボタンの名前", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDeleteRecord.mockResolvedValue(undefined);
  });

  it("Given お題なしの記録 / When 履歴を描く / Then 見出しに『お題なし』、削除ボタンの名前に完了日時が入る", async () => {
    // Given
    const completedAt = new Date("2026-06-01T10:30:00").getTime();
    mockLoadRecords.mockResolvedValue([{ ...baseRecord, topicTitle: null, completedAt }]);
    // When
    render(<History onBack={vi.fn()} />);
    // Then
    expect(await screen.findByText("お題なし")).toBeTruthy();
    const when = new Date(completedAt).toLocaleString("ja-JP");
    expect(screen.getByRole("button", { name: `${when} に完了した「お題なし」の記録を削除` })).toBeTruthy();
  });

  it("Given 同じタイトルの記録が 2 件 / When 履歴を描く / Then 2 つの削除ボタンの名前が違う", async () => {
    // Given
    mockLoadRecords.mockResolvedValue([
      { ...baseRecord, id: "r1", completedAt: new Date("2026-06-01T10:30:00").getTime() },
      { ...baseRecord, id: "r2", completedAt: new Date("2026-06-02T11:45:00").getTime() },
    ]);
    // When
    render(<History onBack={vi.fn()} />);
    await screen.findAllByText("FizzBuzz");
    // Then
    const names = screen.getAllByRole("button", { name: /の記録を削除/ }).map((b) => b.getAttribute("aria-label"));
    expect(names).toHaveLength(2);
    expect(new Set(names).size).toBe(2);
  });

  it("Given 言語と難易度を持つ旧い記録 / When 履歴を描く / Then 言語と難易度は出さない", async () => {
    // Given: 読み込みで畳まれていても、旧い項目が残った値が渡ってきた場合
    mockLoadRecords.mockResolvedValue([{ ...baseRecord, language: "Go", difficulty: "hard" } as typeof baseRecord]);
    // When
    render(<History onBack={vi.fn()} />);
    await screen.findByText("FizzBuzz");
    // Then
    expect(screen.queryByText(/Go/)).toBeNull();
    expect(screen.queryByText(/hard/)).toBeNull();
  });
});

/**
 * @requirements #671（完了記録がもう持っているドライバー別の担当回数・周回数を出す／すべて消す）
 */
describe("History: 担当回数・周回数・すべて消す", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDeleteRecord.mockResolvedValue(undefined);
    mockClearRecords.mockResolvedValue(undefined);
  });

  it("Given 担当回数と周回数を持つ記録 / When 履歴を描く / Then 人ごとの担当回数と周回数が出る", async () => {
    mockLoadRecords.mockResolvedValue([{ ...baseRecord, driverCounts: [3, 1], rounds: 2 }]);
    render(<History onBack={vi.fn()} />);
    const item = (await screen.findAllByRole("listitem"))[0]!;

    expect(within(item).getByText("ドライバー別の回数").nextElementSibling?.textContent).toBe("Alice 3回・Bob 1回");
    expect(within(item).getByText("周回数").nextElementSibling?.textContent).toBe("2周");
  });

  it("Given 担当回数も周回数も持たない旧い記録 / When 履歴を描く / Then 担当回数と周回数は出さず、メンバーの名前は members の並びで出す", async () => {
    mockLoadRecords.mockResolvedValue([baseRecord]);
    render(<History onBack={vi.fn()} />);
    await screen.findByText("FizzBuzz");

    expect(screen.getByText("メンバー名").nextElementSibling?.textContent).toBe("Alice・Bob");
    expect(screen.queryByText("ドライバー別の回数")).toBeNull();
    expect(screen.queryByText("周回数")).toBeNull();
  });

  it("Given 一巡が 0 回の記録 / When 履歴を描く / Then 0周と出す（無いのとは違う）", async () => {
    mockLoadRecords.mockResolvedValue([{ ...baseRecord, rounds: 0 }]);
    render(<History onBack={vi.fn()} />);
    await screen.findByText("FizzBuzz");

    expect(screen.getByText("周回数").nextElementSibling?.textContent).toBe("0周");
  });

  it("Given 記録がある / When 「すべて消す」を押す / Then 確かめが出て、まだ消さない。やめると何も消えない", async () => {
    mockLoadRecords.mockResolvedValue([baseRecord]);
    render(<History onBack={vi.fn()} />);
    await screen.findByText("FizzBuzz");

    fireEvent.click(screen.getByRole("button", { name: "すべて消す" }));

    expect(mockClearRecords).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "やめる" }));
    expect(mockClearRecords).not.toHaveBeenCalled();
    expect(screen.getByText("FizzBuzz")).toBeTruthy();
    expect(screen.getByRole("button", { name: "すべて消す" })).toBeTruthy();
  });

  it("Given 確かめが出ている / When 「はい、すべて消す」を押す / Then 全件を消して空の案内になる", async () => {
    mockLoadRecords.mockResolvedValue([baseRecord, { ...baseRecord, id: "rec-2", topicTitle: "別のお題" }]);
    render(<History onBack={vi.fn()} />);
    await screen.findByText("FizzBuzz");

    fireEvent.click(screen.getByRole("button", { name: "すべて消す" }));
    fireEvent.click(screen.getByRole("button", { name: "はい、すべて消す" }));

    expect(mockClearRecords).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/まだ記録がありません/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "すべて消す" })).toBeNull();
  });

  it("Given 消すのが失敗した / When 「はい、すべて消す」を押す / Then 一覧は残り、失敗を伝える", async () => {
    mockClearRecords.mockRejectedValue(new Error("boom"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockLoadRecords.mockResolvedValue([baseRecord]);
    render(<History onBack={vi.fn()} />);
    await screen.findByText("FizzBuzz");

    fireEvent.click(screen.getByRole("button", { name: "すべて消す" }));
    fireEvent.click(screen.getByRole("button", { name: "はい、すべて消す" }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByText("FizzBuzz")).toBeTruthy();
  });

  it("Given 記録が無い / When 履歴を描く / Then 「すべて消す」は出ない", async () => {
    mockLoadRecords.mockResolvedValue([]);
    render(<History onBack={vi.fn()} />);
    await screen.findByText(/まだ記録がありません/);

    expect(screen.queryByRole("button", { name: "すべて消す" })).toBeNull();
  });

  it("Given 「すべて消す」を押した / When 確かめが出る / Then ダイアログで、取消にフォーカスがあり、やめると押した元へフォーカスが戻る", async () => {
    mockLoadRecords.mockResolvedValue([baseRecord]);
    render(<History onBack={vi.fn()} />);
    await screen.findByText("FizzBuzz");
    const opener = screen.getByRole("button", { name: "すべて消す" });
    opener.focus();

    fireEvent.click(opener);

    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "やめる" }));
    fireEvent.click(screen.getByRole("button", { name: "やめる" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "すべて消す" }));
  });

  it("Given 確かめが出ている / When Esc を押す / Then 閉じて何も消えない", async () => {
    mockLoadRecords.mockResolvedValue([baseRecord]);
    render(<History onBack={vi.fn()} />);
    await screen.findByText("FizzBuzz");
    fireEvent.click(screen.getByRole("button", { name: "すべて消す" }));

    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mockClearRecords).not.toHaveBeenCalled();
  });

  it("Given 全件を消した / When 一覧が空になる / Then 消したことを status で知らせ、フォーカスは見出しへ移る", async () => {
    mockLoadRecords.mockResolvedValue([baseRecord]);
    render(<History onBack={vi.fn()} />);
    await screen.findByText("FizzBuzz");
    screen.getByRole("button", { name: "すべて消す" }).focus();
    fireEvent.click(screen.getByRole("button", { name: "すべて消す" }));
    fireEvent.click(screen.getByRole("button", { name: "はい、すべて消す" }));

    expect(await screen.findByRole("status")).toHaveTextContent("記録をすべて消しました");
    // フォーカスを移すのは effect。status が DOM に出た時点では、まだ走っていないことがある（消す処理の解決は act の外）。待って見る
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole("heading", { name: "完了記録の履歴" }));
    });
  });

  it("Given 消すのが失敗した / When ダイアログが閉じる / Then 押した元へフォーカスが戻る", async () => {
    mockClearRecords.mockRejectedValue(new Error("boom"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockLoadRecords.mockResolvedValue([baseRecord]);
    render(<History onBack={vi.fn()} />);
    await screen.findByText("FizzBuzz");
    const opener = screen.getByRole("button", { name: "すべて消す" });
    opener.focus();
    fireEvent.click(opener);
    fireEvent.click(screen.getByRole("button", { name: "はい、すべて消す" }));

    await screen.findByRole("alert");
    expect(screen.queryByRole("dialog")).toBeNull();
    // フォーカスを戻すのは useFocusTrap の effect の後始末。alert が DOM に出た時点では、まだ走っていないことがある
    // （失敗の解決は act の外）。待たずに見ると、CI の混んだ回で body のままを見て落ちた（#723 の CI）。待って見る
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "すべて消す" }));
    });
  });

  it("Given 担当回数を持つ記録 / When 名前の行を読む / Then 見出しは「ドライバー別の回数」で、行は全幅の印を持つ", async () => {
    mockLoadRecords.mockResolvedValue([{ ...baseRecord, driverCounts: [3, 1], rounds: 2 }]);
    render(<History onBack={vi.fn()} />);
    const label = await screen.findByText("ドライバー別の回数");
    expect(label.parentElement?.className).toContain("history-fact-wide");
  });

  it("Given 担当回数が members より短い記録 / When 名前の行を読む / Then 「メンバー名」として名前だけを出す", async () => {
    mockLoadRecords.mockResolvedValue([{ ...baseRecord, driverCounts: [3] }]);
    render(<History onBack={vi.fn()} />);
    await screen.findByText("FizzBuzz");

    expect(screen.queryByText("ドライバー別の回数")).toBeNull();
    expect(screen.getByText("メンバー名").nextElementSibling?.textContent).toBe("Alice・Bob");
  });
});
