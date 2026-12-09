/**
 * 映す画面の名前の札へ渡す、名前の幅（`name-fit.ts`・#768 のレビュー 4）。
 *
 * 字の大きさを決めるのは CSS（札の幅・高さから。`display.css`）。ここは、名前を字の幅（全角を 1 とする em）で測って
 * 「全体の幅」と「いちばん長い単語の幅」を渡す純粋関数だけを確かめる（字の数だけで縮め率を決めていたのは、
 * 札の幅が広くても縮めすぎた。2560×360 で札の幅 836px のうち 313px しか使わず縮め率 0.4 だった）。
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

  it("Given 英字の名前（Alexander Hamilton-Smith） / When 幅を測る / Then 英字は 0.55 で数え、単語は空白・ハイフンの後ろで分ける", () => {
    const { total, longest } = nameExtent("Alexander Hamilton-Smith");
    expect(total).toBeCloseTo(24 * 0.55, 5);
    expect(longest).toBeCloseTo(9 * 0.55, 5); // Alexander（空白は単語の幅に入れない）
  });

  it("Given 英字の長い 1 語（34 字） / When 幅を測る / Then 全体といちばん長い単語が同じ", () => {
    const { total, longest } = nameExtent("Supercalifragilisticexpialidocious");
    expect(total).toBeCloseTo(34 * 0.55, 5);
    expect(longest).toBeCloseTo(total, 5);
  });

  it("Given 全角と英字が混ざる名前 / When 幅を測る / Then 全角は 1 字ずつ単語になり、英字の塊は 1 語", () => {
    const { total, longest } = nameExtent("山田Taro");
    expect(total).toBeCloseTo(2 + 4 * 0.55, 5);
    expect(longest).toBeCloseTo(4 * 0.55, 5);
  });

  it("Given 空の名前・空白だけ / When 幅を測る / Then 1（CSS が 0 で割らない）", () => {
    expect(nameExtent("")).toEqual({ total: 1, longest: 1 });
    expect(nameExtent("  ")).toEqual({ total: 1, longest: 1 });
  });
});
