/**
 * ミニ表示の窓の CSS の契約（#736）。jsdom は CSS を評価しないので、規則の字面を読む。
 *
 * - 窓へは `copyStylesInto` が元のページの見た目を写す。だから窓の CSS は timer の CSS の入口から読む
 * - 描画先のクラス名は `Session` の見せ方の区画が `useMiniWindow` へ渡す `timer-mini-root`
 * - 動きを減らす設定（`prefers-reduced-motion: reduce`）では、窓の中の点滅・動きを省く
 *   （土台の `base.css` の全体の抑止は長さを縮めるだけで、点滅の名前は残る）
 * - 窓は 320×200 なので、はみ出さない（`overflow: hidden`・名前は折り返さず省略）。縦の間は親の `gap` がトークンで持つ
 *
 * @requirements #736
 */
import { describe, expect, it } from "vitest";
import { foundBody, readFromCwd as read, rulesOf } from "@tasuki/test-css/css-rules";

const CSS_PATH = "src/styles/mini.css";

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

describe("ミニ表示の窓の CSS", () => {
  it("Given 窓の CSS / When 入口を読む / Then 画面の CSS の入口から読み込まれている（窓へ写る）", () => {
    expect(read("src/index.css")).toMatch(/@import '\.\/styles\/mini\.css';/);
  });

  it("Given 急ぎの残り時間 / When 通常の規則を読む / Then 点滅する（対照: 下の抑止が空振りしない）", () => {
    const body = foundBody(rulesOf(read(CSS_PATH), ".timer-mini-remaining[data-urgent]"), ".timer-mini-remaining[data-urgent]");
    expect(body).toMatch(/animation-name:\s*pulse;/);
  });

  it("Given 動きを減らす設定 / When 規則を読む / Then 急ぎの点滅を none にし、窓の中の transition も止める", () => {
    const block = reducedMotionBlocks(read(CSS_PATH));
    expect(block, "prefers-reduced-motion の規則が無い").not.toBe("");
    const urgent = foundBody(rulesOf(block, ".timer-mini-remaining[data-urgent]"), "reduced-motion の .timer-mini-remaining[data-urgent]");
    expect(urgent).toMatch(/animation:\s*none;/);
    const all = foundBody(rulesOf(block, ".timer-mini-root *"), "reduced-motion の .timer-mini-root *");
    expect(all).toMatch(/animation:\s*none;/);
    expect(all).toMatch(/transition:\s*none;/);
  });

  it("Given 窓の描画先 / When 規則を読む / Then 窓の大きさに収め、収まらないときは隠さずにスクロールさせる（操作を窓の外へ失わない）", () => {
    // 実画面（2026-12-07・#736）: 320×200 で文字を 200% にすると、`overflow: hidden` の根が［一時停止］を窓の外で切り、押せる部品が消えた
    const body = foundBody(rulesOf(read(CSS_PATH), ".timer-mini-root"), ".timer-mini-root");
    expect(body).toMatch(/overflow:\s*auto;/);
    expect(body).not.toMatch(/overflow:\s*hidden;/);
    expect(body).toMatch(/padding:\s*var\(--space-\d\);/);
  });

  it("Given 窓の中身 / When 規則を読む / Then 縮むのは名前の段だけで、残り時間の段と操作の段は高さを保つ", () => {
    const css = read(CSS_PATH);
    expect(foundBody(rulesOf(css, ".timer-mini"), ".timer-mini")).toMatch(/grid-template-rows:\s*auto\s+minmax\(0,\s*1fr\)\s+auto;/);
    expect(foundBody(rulesOf(css, ".timer-mini-people"), ".timer-mini-people")).toMatch(/overflow:\s*hidden;/);
  });

  it("Given 窓の中身 / When 規則を読む / Then 縦の間は親の gap がトークンで持ち、子へ外側の縦の余白を足さない", () => {
    const css = read(CSS_PATH);
    expect(foundBody(rulesOf(css, ".timer-mini"), ".timer-mini")).toMatch(/gap:\s*var\(--space-\d\);/);
    expect(css).not.toMatch(/margin-(block|top|bottom)[^;]*;/);
  });

  it("Given 名前 / When 規則を読む / Then 長い名前は 1 行で省略する（窓の高さを押し広げない）", () => {
    const body = foundBody(rulesOf(read(CSS_PATH), ".timer-mini-person-name"), ".timer-mini-person-name");
    expect(body).toMatch(/text-overflow:\s*ellipsis;/);
    expect(body).toMatch(/white-space:\s*nowrap;/);
  });
});
