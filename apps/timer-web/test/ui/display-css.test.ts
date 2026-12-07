/**
 * 映す画面の CSS の契約（#736）。jsdom は CSS を評価しないので、規則の字面を読む。
 *
 * - 動きを減らす設定（`prefers-reduced-motion: reduce`）では、映す画面の点滅・動きを省く
 *   （土台の `base.css` の全体の抑止は「長さを 0.01ms に縮める」だけで、点滅の名前は残る。映す画面は自分で `none` にする）
 * - 縦の間は親の `gap` で持ち、トークン（`--space-*`）で書く（`docs/guides/definition-of-done.md` の作法 1）
 * - 大きな画面で遠くから読めるよう、残り時間は幅に追従する（`clamp()`）
 *
 * @requirements #736
 */
import { describe, expect, it } from "vitest";
import { foundBody, readFromCwd as read, rulesOf } from "@tasuki/test-css/css-rules";

const CSS_PATH = "src/styles/display.css";

/** `@media (prefers-reduced-motion: reduce) { … }` の中身を、括弧を数えて切り出す（複数あればつなぐ）。 */
function reducedMotionBlocks(css: string): string {
  const out: string[] = [];
  const re = /@media\s*\(\s*prefers-reduced-motion:\s*reduce\s*\)\s*\{/g;
  for (let m = re.exec(css); m !== null; m = re.exec(css)) {
    let depth = 1;
    let i = m.index + m[0].length;
    const start = i;
    for (; i < css.length && depth > 0; i++) {
      if (css[i] === "{") depth++;
      else if (css[i] === "}") depth--;
    }
    out.push(css.slice(start, i - 1));
  }
  return out.join("\n");
}

describe("映す画面の CSS", () => {
  it("Given 映す画面の CSS / When 入口を読む / Then 画面の CSS の入口から読み込まれている", () => {
    expect(read("src/index.css")).toMatch(/@import '\.\/styles\/display\.css';/);
  });

  it("Given 急ぎの残り時間 / When 通常の規則を読む / Then 点滅する（対照: 下の抑止が空振りしない）", () => {
    const body = foundBody(rulesOf(read(CSS_PATH), ".timer-display-remaining[data-urgent]"), ".timer-display-remaining[data-urgent]");
    expect(body).toMatch(/animation-name:\s*pulse;/);
  });

  it("Given 動きを減らす設定 / When 規則を読む / Then 急ぎの点滅を none にし、映す画面の中の transition も止める", () => {
    const block = reducedMotionBlocks(read(CSS_PATH));
    expect(block, "prefers-reduced-motion の規則が無い").not.toBe("");
    const urgent = foundBody(rulesOf(block, ".timer-display-remaining[data-urgent]"), "reduced-motion の .timer-display-remaining[data-urgent]");
    expect(urgent).toMatch(/animation:\s*none;/);
    const all = foundBody(rulesOf(block, ".timer-display *"), "reduced-motion の .timer-display *");
    expect(all).toMatch(/animation:\s*none;/);
    expect(all).toMatch(/transition:\s*none;/);
  });

  it("Given 映す画面の容器 / When 規則を読む / Then 縦の間は親の gap がトークンで持つ", () => {
    const css = read(CSS_PATH);
    expect(foundBody(rulesOf(css, ".timer-display"), ".timer-display")).toMatch(/gap:\s*var\(--space-6\);/);
    expect(foundBody(rulesOf(css, ".timer-display-body"), ".timer-display-body")).toMatch(/gap:\s*var\(--space-5\);/);
    // 子へ外側の縦の余白を足さない
    expect(css).not.toMatch(/margin-(block|top|bottom)[^;]*;/);
  });

  it("Given 残り時間 / When 規則を読む / Then 字の大きさは幅に追従する（clamp）", () => {
    const body = foundBody(rulesOf(read(CSS_PATH), ".timer-display-remaining"), ".timer-display-remaining");
    expect(body).toMatch(/font-size:\s*(min\()?clamp\(/);
  });

  it("Given 320px で文字を 200% にした映す画面 / When 残り時間の大きさを読む / Then 下限も幅で抑え、5 字（mm:ss）が横にはみ出さない", () => {
    // 実画面（2026-12-07・#736）: clamp の下限 4rem が文字 200% で 128px になり、320px で数字が左右に 29px はみ出した。
    // 下限を rem だけで持つと文字の拡大で幅を越えるので、全体を幅（vw）の上限で抑える
    const body = foundBody(rulesOf(read(CSS_PATH), ".timer-display-remaining"), ".timer-display-remaining");
    expect(body).toMatch(/font-size:\s*min\(\s*clamp\([^;]*\),\s*\d+(\.\d+)?vw\s*\)/);
  });
});
