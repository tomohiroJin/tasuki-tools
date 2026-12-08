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
    // 札の間は画面に追従する clamp() の中でも、下限はトークン（--space-*）で書く
    expect(foundBody(rulesOf(css, ".timer-display"), ".timer-display")).toMatch(/gap:\s*clamp\(var\(--space-\d\),/);
    expect(foundBody(rulesOf(css, ".timer-display-body"), ".timer-display-body")).toMatch(/gap:\s*var\(--space-\d\);/);
    // 子へ外側の縦の余白を足さない
    expect(css).not.toMatch(/margin-(block|top|bottom)[^;]*;/);
  });

  it("Given 残り時間 / When 規則を読む / Then 字の大きさは画面（札の幅 cqw・画面の高さ vh）に追従する", () => {
    // 大きな画面で遠くから読めるよう、残り時間は画面に合わせて大きくする。実画面（2026-12-09・#768）:
    // 旧の clamp は上限 16rem で止まり、1920×1080 で画面の高さの 24%・390×844 で 8% しか使わなかった
    const body = foundBody(rulesOf(read(CSS_PATH), ".timer-display-remaining"), ".timer-display-remaining");
    expect(body).toMatch(/font-size:\s*calc\(min\([^;]*cqw[^;]*vh[^;]*\)\s*\*\s*var\(--fit\)\);/);
    // 幅の狭い画面の規則（@media の中）にも同じ式があるので、**入れ子でない最上位の規則**が札の幅で抑えることを別に見る
    expect(read(CSS_PATH)).toMatch(/\n\.timer-display-remaining \{[^}]*font-size:\s*calc\(min\(\s*100cqw\s*\//);
  });

  it("Given 320px で文字を 200% にした映す画面 / When 残り時間の大きさを読む / Then 札の幅（cqw）で抑え、5 字（mm:ss）が横にはみ出さない", () => {
    // 実画面（2026-12-07・#736）: clamp の下限 4rem が文字 200% で 128px になり、320px で数字が左右に 29px はみ出した。
    // 下限を rem だけで持つと文字の拡大で幅を越えるので、大きさを札の幅（cqw）から導き、札を container の基準にする（#768）
    const css = read(CSS_PATH);
    expect(foundBody(rulesOf(css, ".timer-display-remaining"), ".timer-display-remaining")).toMatch(/min\(\s*100cqw\s*\/\s*\d+(\.\d+)?\s*,/);
    expect(foundBody(rulesOf(css, ".timer-display-body"), ".timer-display-body")).toMatch(/container-type:\s*inline-size;/);
  });

  it("Given 残り時間の行 / When 規則を読む / Then 行の高さは字の箱より高い（前置き・軌道の行へ食い込まない）", () => {
    // 実画面（2026-12-09・#768）: line-height 0.9 だと、字の箱が上の「交代の時刻から」の行に 29px 重なった（ブロックの間の E2E が見つけた）
    const body = foundBody(rulesOf(read(CSS_PATH), ".timer-display-remaining"), ".timer-display-remaining");
    const m = /line-height:\s*(\d+(\.\d+)?)/.exec(body);
    expect(m, "line-height が無い").not.toBeNull();
    expect(Number(m![1])).toBeGreaterThanOrEqual(1.25);
  });

  it("Given 長い数字（+10:24 など 6 字・7 字） / When 規則を読む / Then 字を縮めて札の幅に収める", () => {
    const css = read(CSS_PATH);
    expect(foundBody(rulesOf(css, '.timer-display-remaining[data-length="6"]'), "6 字")).toMatch(/--fit:\s*0\.\d+;/);
    expect(foundBody(rulesOf(css, '.timer-display-remaining[data-length="7"]'), "7 字")).toMatch(/--fit:\s*0\.\d+;/);
  });

  it("Given 桁の箱 / When 規則を読む / Then 数字・コロン・符号は固定幅（em）で、桁が変わっても位置が動かない", () => {
    const css = read(CSS_PATH);
    for (const kind of ["digit", "colon", "sign"]) {
      expect(foundBody(rulesOf(css, `.timer-display-glyph[data-kind="${kind}"]`), kind), kind).toMatch(/inline-size:\s*\d+(\.\d+)?em;/);
    }
  });

  it("Given 一時停止・交代待ち / When 規則を読む / Then 字を薄くしない（opacity を使わない）。札の帯と縁の線で示す", () => {
    const css = read(CSS_PATH);
    expect(css).not.toMatch(/opacity:\s*0?\.\d+;/);
    expect(foundBody(rulesOf(css, ".timer-display-strip"), "伏せ札の帯")).toMatch(/background:/);
  });

  it("Given 状態が変わる大きな札 / When 規則を読む / Then 札の上下の余白は状態に依らず同じ（一時停止で数字が動かない）", () => {
    const css = read(CSS_PATH);
    expect(css).not.toMatch(/\[data-state=["']paused["']\][^{]*\.timer-display-body\s*\{[^}]*padding/);
    expect(foundBody(rulesOf(css, ".timer-display-body"), ".timer-display-body")).toMatch(/padding:\s*clamp\(/);
  });
});
