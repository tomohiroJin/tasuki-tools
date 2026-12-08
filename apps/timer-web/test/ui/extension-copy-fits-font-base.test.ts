import { describe, it, expect } from "vitest";
import { baseFaces } from "@tasuki/test-css/font-base";
import { EXTENSION_KINDS } from "@tasuki/timer-core";
import {
  EXTENSION_KIND_HINT,
  EXTENSION_KIND_LABEL,
  EXTENSION_TEXT,
  extendButtonAriaLabel,
  extendButtonLabel,
  extendedNotice,
  extendsLeftLabel,
  extensionMinutes,
  extensionTimes,
  overtimeLabel,
} from "../../src/ui/extension-text.js";
import { extensionRuleLine, formatOvertime } from "../../src/ui/extension-view.js";
import { extensionSummary } from "../../src/records/record-extension.js";

/**
 * まとめの画面の行（ルール・足した回数・過ぎた時間）。種類ごとに 1 件ずつ作る。
 * Markdown はクリップボードへ渡す文字列で、書体を通さないので測らない（既存の「担当」も base 層に無い）
 */
function summaryCopy(): string[] {
  const record = (kind: "limited" | "wait") => ({
    id: "r",
    topicTitle: null,
    elapsedSeconds: 300,
    members: ["A", "B"],
    totalSwitches: 2,
    completedAt: 1,
    driverCounts: [1, 1],
    extension: { policy: { kind, minutes: 2, perTurn: 2 }, counts: [1, 0], totalCount: 1, totalSeconds: 90, overtimeSeconds: 250 },
  });
  return (["limited", "wait"] as const).flatMap((kind) => {
    const summary = extensionSummary(record(kind));
    return [summary?.rule ?? "", summary?.extended ?? "", summary?.overtime ?? ""];
  });
}

/** 画面に出る延長のルールの文言のすべて（関数の文言は、数を入れた形で測る） */
function allCopy(): string[] {
  const rules = EXTENSION_KINDS.map((kind) => extensionRuleLine({ kind, minutes: 3, perTurn: 3 }));
  return [
    ...Object.values(EXTENSION_TEXT),
    ...Object.values(EXTENSION_KIND_LABEL),
    ...Object.values(EXTENSION_KIND_HINT),
    ...rules,
    extensionMinutes(3),
    extensionTimes(3),
    extendButtonLabel(3),
    extendButtonAriaLabel(3),
    extendsLeftLabel(3),
    extendedNotice("Alice", 3),
    overtimeLabel(formatOvertime(83)),
    ...summaryCopy(),
  ];
}

/**
 * 延長のルールの文言は、書体の常用の層（base 層）に収める。外れる字を許さない。
 * 「延」「禁」「限」「超」「誰」は 2026-12-08 に base 層へ足した（設計 2026-12-07 §7 の改定。昔は言い換えていた）。
 *
 * @requirements #742
 */
describe("延長のルールの文言は書体の常用の層に収まる", () => {
  it("Given 常用の層の面 / When 読む / Then 3 つの太さが見つかる（0 面だと下が緑に倒れる）", () => {
    expect([...baseFaces().keys()].sort()).toEqual(["zkgn-400-base.woff2", "zkgn-500-base.woff2", "zkgn-700-base.woff2"]);
  });

  it("Given 延長のルールの文言のすべて / When 常用の層の範囲に当てる / Then 外れる字が無い", () => {
    // Given
    const texts = allCopy();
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

  it("Given 文言の一覧 / When 集める / Then 実際に測られている（空振りでない）", () => {
    const texts = allCopy();
    expect(texts.length).toBeGreaterThanOrEqual(20);
    for (const text of texts) expect(text.length).toBeGreaterThan(0);
  });

  it("Given 文言の一覧 / When 数える / Then 4 つの型のどれにも名前と添え書きがある", () => {
    expect(Object.keys(EXTENSION_KIND_LABEL).sort()).toEqual([...EXTENSION_KINDS].sort());
    expect(Object.keys(EXTENSION_KIND_HINT).sort()).toEqual([...EXTENSION_KINDS].sort());
  });
});
