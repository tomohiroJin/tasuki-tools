/**
 * 映す画面の名前の札へ渡す、名前の幅（`name-fit.ts`・#768 のレビュー 4・5）。
 *
 * 字の大きさを決めるのは CSS（札の幅・高さから。`display.css`）。ここは、名前を字の幅（全角を 1 とする em）で測って
 * 「全体の幅」と「いちばん長い単語の幅」を渡す純粋関数だけを確かめる（字の数だけで縮め率を決めていたのは、
 * 札の幅が広くても縮めすぎた。2560×360 で札の幅 836px のうち 313px しか使わず縮め率 0.4 だった）。
 * レビュー 5: 大文字の英字・幅の広い字（M・W）を 0.55 で数えると、「WILLIAM WORTHINGTON」が単語の途中で折れて最後の字が切れた。
 * 大文字・広い字は実際の幅に合わせて広く数える。
 *
 * @requirements #768
 */
import { describe, expect, it } from "vitest";
import { nameExtent } from "../../src/ui/name-fit.js";

describe("nameExtent: 名前の幅", () => {
  it("Given 全角の名前 / When 幅を測る / Then 全体は字数（全角 1 字 = 1）・いちばん長い単語は 1 字（全角は字の間で折れる）", () => {
    expect(nameExtent("山田")).toEqual({ total: 2, longest: 1 });
    expect(nameExtent("あ".repeat(40))).toEqual({ total: 40, longest: 1 });
  });

  it("Given 小文字の英字の名前（alexander hamilton-smith） / When 幅を測る / Then 小文字・ハイフン・空白は 0.55 で数え、単語は空白・ハイフンの後ろで分ける", () => {
    const { total, longest } = nameExtent("alexander hamilton-smith");
    // m・w 以外の小文字は 0.55。m（hamilton・smith の 2 字）だけが 0.95
    expect(total).toBeCloseTo(22 * 0.55 + 2 * 0.95, 5);
    expect(longest).toBeCloseTo(8 * 0.55 + 0.95, 5); // hamilton-（ハイフンまで。末尾の空白は含めない）
  });

  it("Given 大文字の英字の名前（WILLIAM WORTHINGTON） / When 幅を測る / Then 大文字は 0.75・M と W は 0.95 で数える（0.55 だと単語の途中で折れて最後の字が切れる）", () => {
    const { total, longest } = nameExtent("WILLIAM WORTHINGTON");
    // WILLIAM: W(0.95)・I L L I A（0.75 × 5）・M(0.95) ／ WORTHINGTON: W(0.95)・残り 10 字（0.75）
    const william = 0.95 + 0.75 * 5 + 0.95;
    const worthington = 0.95 + 0.75 * 10;
    expect(longest).toBeCloseTo(Math.max(william, worthington), 5);
    expect(total).toBeCloseTo(william + 0.55 + worthington, 5);
    expect(longest).toBeGreaterThan(0.7 * 11); // 11 字の大文字の語を、1 字 0.55 の見積もり（6.05）より十分広く数える
  });

  it("Given いちばん広い字だけの名前（MMMMMMMM WWWWWWWW） / When 幅を測る / Then 1 字 0.95 で数える（安全側）", () => {
    const { total, longest } = nameExtent("MMMMMMMM WWWWWWWW");
    expect(longest).toBeCloseTo(8 * 0.95, 5);
    expect(total).toBeCloseTo(16 * 0.95 + 0.55, 5);
  });

  it("Given 英字の長い 1 語（34 字・小文字） / When 幅を測る / Then 全体といちばん長い単語が同じ", () => {
    const { total, longest } = nameExtent("supercalifragilisticexpialidocious");
    expect(total).toBeCloseTo(longest, 5);
    expect(total).toBeGreaterThanOrEqual(34 * 0.55);
  });

  it("Given 全角と英字が混ざる名前 / When 幅を測る / Then 全角は 1 字ずつ単語になり、英字の塊は 1 語", () => {
    const { total, longest } = nameExtent("山田taro");
    expect(total).toBeCloseTo(2 + 4 * 0.55, 5);
    expect(longest).toBeCloseTo(4 * 0.55, 5);
  });

  it("Given 空の名前・空白だけ / When 幅を測る / Then 1（CSS が 0 で割らない）", () => {
    expect(nameExtent("")).toEqual({ total: 1, longest: 1 });
    expect(nameExtent("  ")).toEqual({ total: 1, longest: 1 });
  });

  it("Given 全角の範囲の境の字 / When 幅を測る / Then 互換漢字 U+F900〜U+FAFF は全角（1）・私用領域 U+E000〜U+F8FF と U+FB00 は全角に数えない（0.55）", () => {
    expect(nameExtent("豈").total).toBe(1);
    expect(nameExtent("﫿").total).toBe(1);
    expect(nameExtent("").total).toBeCloseTo(0.55, 5); // 私用領域の最後
    expect(nameExtent("").total).toBeCloseTo(0.55, 5); // 私用領域の最初
    expect(nameExtent("ﬀ").total).toBeCloseTo(0.55, 5); // 互換漢字のすぐ後（合字）
    expect(nameExtent("豈").total).toBe(1); // CJK 統合漢字（元から全角）
  });
});
