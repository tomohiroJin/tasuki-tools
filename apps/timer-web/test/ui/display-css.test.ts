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

  it("Given 急ぎの札 / When 通常の規則を読む / Then 札の縁の輪（疑似要素）が点滅する（対照: 下の抑止が空振りしない）", () => {
    const body = foundBody(rulesOf(read(CSS_PATH), ".timer-display-body[data-urgent]::after"), ".timer-display-body[data-urgent]::after");
    expect(body).toMatch(/animation-name:\s*pulse;/);
  });

  it("Given 急ぎの残り時間 / When 規則を読む / Then 字（数字・札の中の字）は点滅させない（不透明度が動くと、点滅の途中で字と地のコントラストが 2.3:1 まで落ちる）", () => {
    // 実画面（#768 のレビュー）: 急ぎの数字に pulse（50% で opacity 0.5）を掛けたので、朱の字が象牙の地に 2.25〜2.46:1 になった
    const css = read(CSS_PATH);
    for (const selector of [".timer-display-remaining[data-urgent]", ".timer-display-remaining", ".timer-display-digits", ".timer-display-overlabel"]) {
      const body = foundBody(rulesOf(css, selector), selector);
      expect(body, `${selector} が点滅する`).not.toMatch(/animation/);
    }
  });

  it("Given 動きを減らす設定 / When 規則を読む / Then 急ぎの輪の点滅を none にし、映す画面の中の transition も止める", () => {
    const block = reducedMotionBlocks(read(CSS_PATH));
    expect(block, "prefers-reduced-motion の規則が無い").not.toBe("");
    const urgent = foundBody(rulesOf(block, ".timer-display-body[data-urgent]::after"), "reduced-motion の .timer-display-body[data-urgent]::after");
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

  it("Given 名前の札 / When 規則を読む / Then 名前の箱は 2 行ぶんで固定し、札の行は内容で伸ばさない（名前の長さで札・数字の位置が動かない）", () => {
    // 実画面（#768 のレビュー）: 名前が 8 字で 1280×720 のページの高さが 782px・12 字で 946px・28 字で数字が画面に出なかった
    const css = read(CSS_PATH);
    expect(foundBody(rulesOf(css, ".timer-display-people"), ".timer-display-people")).toMatch(/grid-template-rows:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\);/);
    const name = foundBody(rulesOf(css, ".timer-display-person-name"), ".timer-display-person-name");
    expect(name).toMatch(/(?<![-\w])block-size:\s*calc\(var\(--base\)\s*\*\s*2\.6\);/);
    expect(name).toMatch(/overflow:\s*hidden;/);
    expect(name).toMatch(/font-size:\s*calc\(var\(--base\)\s*\*\s*var\(--fit,\s*1\)\);/);
    expect(foundBody(rulesOf(css, ".timer-display-person"), ".timer-display-person")).toMatch(/container-type:\s*inline-size;/);
  });

  it("Given 名前の字 / When 規則を読む / Then 単語の途中では折らない（anywhere にしない）。行数は箱の中で切る", () => {
    // 実画面（#768 のレビュー）: overflow-wrap: anywhere で、英字が単語の途中で折れた
    const css = read(CSS_PATH);
    const text = foundBody(rulesOf(css, ".timer-display-person-name-text"), ".timer-display-person-name-text");
    expect(text).toMatch(/overflow-wrap:\s*break-word;/);
    expect(text).not.toMatch(/overflow-wrap:\s*anywhere;/);
    expect(text).toMatch(/-webkit-line-clamp:\s*\d+;/);
  });

  it("Given 接続の行 / When 規則を読む / Then 重ねて置かず、画面の下の行（流れの中）に置く", () => {
    // 実画面（#768 のレビュー）: position: absolute で札に重なり、1280×720 で 17px・320×568 で 48px 重なって読めなかった
    const css = read(CSS_PATH);
    const body = foundBody(rulesOf(css, ".timer-display-connection"), ".timer-display-connection");
    expect(body).not.toMatch(/position:\s*(absolute|fixed)/);
    expect(body).toMatch(/grid-area:\s*conn;/);
    expect(body).toMatch(/min-block-size:\s*1\.5em;/);
    // 狭い幅（40rem 未満）だけは文が 2 行に折れるので 2 行ぶんを空けておく（出入りで札が動かない）。
    // 幅のある縦長（正方形に近い窓を含む）は 1 行ぶんで足りる（空の行が画面の下を押し出さない。#768 のレビュー 2）
    expect(read(CSS_PATH)).toMatch(/@media\s*\(\s*width\s*<\s*40rem\s*\)\s*\{\s*\.timer-display-connection\s*\{\s*min-block-size:\s*3em;/);
    expect(foundBody(rulesOf(css, ".timer-display"), ".timer-display")).toMatch(/"conn conn"/);
  });

  it("Given 縦長の画面 / When 規則を読む / Then 幅でなく縦横比（4:5 より縦長）で縦並びに切り替える（640〜1023 の縦長で数字が縮まず、正方形に近い窓は縦に積まない）", () => {
    // 実画面（#768 のレビュー）: 639×900 の数字 176px が 640×900 で 112px に縮み、768×1024 でも画面の高さの 13% だった
    // 実画面（#768 のレビュー 2）: 向き（orientation: portrait）で切り替えたので、1080×1080 など正方形に近い窓まで縦に積まれ、
    // 人の札が画面の下で切れた（1080×1080 でページの高さ 1266）
    const css = read(CSS_PATH);
    expect(css).toMatch(/@media\s*\(\s*width\s*<\s*40rem\s*\)\s*,\s*\(\s*max-aspect-ratio:\s*4\s*\/\s*5\s*\)/);
    expect(css).not.toMatch(/orientation:\s*portrait/);
  });

  it("Given 縦並び / When 規則を読む / Then 大きな札の上下の余白を画面の高さの 7% に詰める（帯の分の 3rem は残す。縦に積んだ札が画面に収まる）", () => {
    // 実画面（#768 のレビュー 2）: 余白が 9vh のままだと、640×800 で空の接続の行の分だけ画面の下へ 30px はみ出した
    expect(read(CSS_PATH)).toMatch(/@media\s*\(\s*width\s*<\s*40rem\s*\)\s*,\s*\(\s*max-aspect-ratio:\s*4\s*\/\s*5\s*\)\s*\{[\s\S]*?\.timer-display-body\s*\{\s*padding-block:\s*clamp\(3rem,\s*7vh,\s*7rem\);/);
  });

  it("Given 低い画面 / When 規則を読む / Then 高さ 40rem 未満・36rem 未満で名前の字と数字を画面の高さに合わせて縮める（人の札・大きな札が切れない）", () => {
    // 実画面（#768 のレビュー 2）: 1280×500〜600 で空の接続の行・人の札が画面の下に出た
    const css = read(CSS_PATH);
    expect(css).toMatch(/@media\s*\(\s*height\s*<\s*40rem\s*\)\s*\{\s*\.timer-display-person-name\s*\{\s*--base:\s*min\(24cqw,\s*7\.5vh\);/);
    expect(css).toMatch(/@media\s*\(\s*height\s*<\s*36rem\s*\)\s*\{[\s\S]*?min\(100cqw\s*\/\s*3\.15,\s*28vh\)/);
  });

  it("Given 持ち時間の軌道 / When 規則を読む / Then 数字の疑似要素が --ratio で描く（数字の字の下に寄る）", () => {
    // 実画面（#768 のレビュー）: 軌道を別の箱にしたので、1920×1080 で数字から 70px 以上離れた
    const css = read(CSS_PATH);
    expect(css).not.toMatch(/\.timer-display-rail/);
    const body = foundBody(rulesOf(css, ".timer-display-remaining::after"), ".timer-display-remaining::after");
    expect(body).toMatch(/var\(--ratio/);
    expect(body).toMatch(/inset-block-end:/);
  });

  it("Given 強制カラー / When 規則を読む / Then 札の輪郭線（outline）を出す（影で描いた縁は消える）", () => {
    // 実画面（#768 のレビュー）: forced-colors: active で、inset の影だけの札の縁が消えた
    const block = /@media\s*\(\s*forced-colors:\s*active\s*\)\s*\{([\s\S]*?)\n\}/.exec(read(CSS_PATH));
    expect(block, "forced-colors の規則が無い").not.toBeNull();
    expect(foundBody(rulesOf(block![1]!, ".timer-display-card"), "forced-colors の .timer-display-card")).toMatch(/outline:\s*\d+px\s+solid/);
  });

  it("Given 数字の上の 1 行 / When 規則を読む / Then 字が無くても 1 行ぶんの高さを持つ（急ぎ・交代待ちで字が出入りしても数字が動かない）", () => {
    expect(foundBody(rulesOf(read(CSS_PATH), ".timer-display-overlabel"), ".timer-display-overlabel")).toMatch(/min-block-size:\s*1\.4em;/);
  });
});
