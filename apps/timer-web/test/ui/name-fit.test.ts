/**
 * 映す画面の名前の札の、字の縮め率（`name-fit.ts`・#768 のレビュー）。
 *
 * 実画面（レビュー）: 名前が 8 字で 1280×720 のページの高さが 782px・12 字で 946px・28 字で数字が画面に出なかった。
 * 長い名前は行が増えて札を押し出す。縮め率で 2 行に収め、札の高さを名前の長さに依らず一定にする。
 *
 * @requirements #768
 */
import { describe, expect, it } from "vitest";
import { NAME_FIT_FLOOR, nameFit } from "../../src/ui/name-fit.js";

describe("nameFit: 名前の字の縮め率", () => {
  it("Given 短い名前（全角 2 字・4 字） / When 縮め率を求める / Then 縮めない（1）", () => {
    expect(nameFit("山田")).toBe(1);
    expect(nameFit("山田太郎")).toBe(1);
  });

  it("Given 全角 8 字（わたなべけんいち） / When 縮め率を求める / Then 基準の 9 割（2 行に収まる大きさ）", () => {
    expect(nameFit("わたなべけんいち")).toBe(0.9);
  });

  it("Given 全角 12 字 / When 縮め率を求める / Then 6 割（基準の 6 割の字で 1 行に 6 字・2 行で 12 字）", () => {
    expect(nameFit("たかはしけんいちろうさん")).toBe(0.6);
  });

  it("Given 全角 28 字・40 字 / When 縮め率を求める / Then 下限（これより小さくしない。行を増やして収める）", () => {
    expect(nameFit("あ".repeat(28))).toBe(NAME_FIT_FLOOR);
    expect(nameFit("あ".repeat(40))).toBe(NAME_FIT_FLOOR);
  });

  it("Given 長くなる名前 / When 縮め率を求める / Then 長いほど小さくなる（逆転しない）", () => {
    const fits = [1, 4, 6, 8, 9, 10, 12, 16, 20, 28, 40].map((n) => nameFit("あ".repeat(n)));
    for (let i = 1; i < fits.length; i += 1) expect(fits[i]!, `${String(i)} 番目`).toBeLessThanOrEqual(fits[i - 1]!);
  });

  it("Given 英字の名前（Alexander Hamilton-Smith） / When 縮め率を求める / Then 全角より字幅が狭い分だけ大きく残る（全角 24 字なら下限）", () => {
    const latin = nameFit("Alexander Hamilton-Smith");
    expect(latin).toBe(0.55);
    expect(latin).toBeGreaterThan(nameFit("あ".repeat(24)));
  });

  it("Given 英字の長い 1 語（34 字） / When 縮め率を求める / Then いちばん長い単語が 1 行に収まるよう縮め、下限で止まる", () => {
    expect(nameFit("Supercalifragilisticexpialidocious")).toBe(NAME_FIT_FLOOR);
  });

  it("Given 全体は短いが 1 語が長い名前 / When 縮め率を求める / Then 単語が折れないよう、全体の長さだけで決めた値より小さくする", () => {
    // 全体 16 字（8.8）は 2 行に収まる（7.2/8.8 = 0.82）が、1 語 13 字（7.15）は 4/7.15 = 0.56 でないと 1 行に入らない
    expect(nameFit("Al Wolfeschlegel")).toBeLessThan(0.82);
    expect(nameFit("Al Wolfeschlegel")).toBe(0.56);
  });

  it("Given 空の名前 / When 縮め率を求める / Then 1（0 で割らない）", () => {
    expect(nameFit("")).toBe(1);
    expect(nameFit("  ")).toBe(1);
  });
});
