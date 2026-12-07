import { describe, it, expect } from "vitest";
import { baseFaces } from "@tasuki/test-css/font-base";
import { DISPLAY_TEXT } from "../../src/ui/display-text.js";
import { GLANCE_TEXT } from "../../src/ui/glance-view.js";
import { MINI_TEXT } from "../../src/ui/mini-text.js";

/** 映す画面・見せ方の区画・ミニ表示・横目で見る表示の札に出る文言のすべて */
function allCopy(): string[] {
  return [...Object.values(DISPLAY_TEXT), ...Object.values(GLANCE_TEXT), ...Object.values(MINI_TEXT)];
}

/**
 * 映す画面とミニ表示（#736）の文言は、書体の常用の層（base 層）に収める。外れる字を許さない。
 * 会議室の大きな画面で、字だけ別の書体に落ちると目立つ。
 *
 * @requirements #736
 */
describe("映す画面の文言は書体の常用の層に収まる", () => {
  it("Given 常用の層の面 / When 読む / Then 3 つの太さが見つかる（0 面だと下が緑に倒れる）", () => {
    expect([...baseFaces().keys()].sort()).toEqual(["zkgn-400-base.woff2", "zkgn-500-base.woff2", "zkgn-700-base.woff2"]);
  });

  it("Given 映す画面の文言のすべて / When 常用の層の範囲に当てる / Then 外れる字が無い", () => {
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
    expect(texts.length).toBeGreaterThanOrEqual(15);
    for (const text of texts) expect(text.length).toBeGreaterThan(0);
  });
});
