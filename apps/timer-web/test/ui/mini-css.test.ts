/**
 * ミニ表示の窓の CSS の契約（#736）。jsdom は CSS を評価しないので、規則の字面を読む。
 *
 * - 窓へは `copyStylesInto` が元のページの見た目を写す。だから窓の CSS は timer の CSS の入口から読む
 * - 描画先のクラス名は `Session` の見せ方の区画が `useMiniWindow` へ渡す `timer-mini-root`
 * - 動きを減らす設定（`prefers-reduced-motion: reduce`）では、窓の中の点滅・動きを省く
 *   （土台の `base.css` の全体の抑止は長さを縮めるだけで、点滅の名前は残る）
 * - 窓は 320×200 なので、はみ出さない（収まらなければ隠さずスクロール・名前は折り返さず省略）。縦の間は親の `gap` がトークンで持つ
 * - 数字は窓の大きさに追従する（container query の `cqh`・`cqw`）。一時停止で字を薄くしない（`opacity` を使わない）。文字 200% は rem の query で縦積み（#768）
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

  it("Given 急ぎの窓 / When 通常の規則を読む / Then 窓の縁の輪（疑似要素）が点滅する（対照: 下の抑止が空振りしない）", () => {
    const body = foundBody(rulesOf(read(CSS_PATH), ".timer-mini[data-urgent]::after"), ".timer-mini[data-urgent]::after");
    expect(body).toMatch(/animation-name:\s*pulse;/);
  });

  it("Given 時計が止まる状態の札 / When 印の規則を読む / Then どれも進行中の緑の丸のままにしない（エージェント待ちを含む・#938）", () => {
    const css = read(CSS_PATH);
    for (const state of ["paused", "break", "stopped", "agent-wait"]) {
      const selector = `.timer-mini[data-state="${state}"] .timer-mini-glyph`;
      expect(foundBody(rulesOf(css, selector), selector), selector).toMatch(/background:(?!\s*var\(--jade\))/);
    }
  });

  it("Given 急ぎの残り時間 / When 規則を読む / Then 字（数字・添え書き）は点滅させない（不透明度が動くと、点滅の途中で字と地のコントラストが落ちる）", () => {
    // 実画面（#768 のレビュー）: 急ぎの数字に pulse（50% で opacity 0.5）を掛けたので、点滅の途中で数字が淡くなった
    const css = read(CSS_PATH);
    for (const selector of [".timer-mini-remaining[data-urgent]", ".timer-mini-remaining", ".timer-mini-since"]) {
      expect(foundBody(rulesOf(css, selector), selector), `${selector} が点滅する`).not.toMatch(/animation/);
    }
  });

  it("Given 交代待ちの添え書きと状態の札・見出し / When 規則を読む / Then 目に見える字で、小さすぎない（--font-size-sm 以上）", () => {
    // 実画面（#768 のレビュー）: 状態・「ドライバー」「次」が --font-size-xs（12px 台）で小さすぎた
    const css = read(CSS_PATH);
    for (const selector of [".timer-mini-state", ".timer-mini-person-label", ".timer-mini-since"]) {
      expect(foundBody(rulesOf(css, selector), selector), selector).toMatch(/font-size:\s*var\(--font-size-(sm|base|lg|xl)\);/);
    }
    const since = foundBody(rulesOf(css, ".timer-mini-since"), ".timer-mini-since");
    expect(since).not.toMatch(/clip|display:\s*none|visibility:\s*hidden/);
    expect(foundBody(rulesOf(css, ".timer-mini-under"), ".timer-mini-under")).toMatch(/min-block-size:\s*1\.2rem;/);
  });

  it("Given 動きを減らす設定 / When 規則を読む / Then 急ぎの輪の点滅を none にし、窓の中の transition も止める", () => {
    const block = reducedMotionBlocks(read(CSS_PATH));
    expect(block, "prefers-reduced-motion の規則が無い").not.toBe("");
    const urgent = foundBody(rulesOf(block, ".timer-mini[data-urgent]::after"), "reduced-motion の .timer-mini[data-urgent]::after");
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

  it("Given 窓の中身 / When 規則を読む / Then 縮むのは残り時間の段だけで、札・名前・操作の段は高さを保つ", () => {
    const css = read(CSS_PATH);
    expect(foundBody(rulesOf(css, ".timer-mini"), ".timer-mini")).toMatch(/grid-template-rows:\s*auto\s+minmax\(0,\s*1fr\)\s+auto\s+auto;/);
    expect(foundBody(rulesOf(css, ".timer-mini-people"), ".timer-mini-people")).toMatch(/overflow:\s*hidden;/);
  });

  it("Given 窓の描画先 / When 規則を読む / Then container query の基準にする（数字が窓の大きさに追従する）", () => {
    const body = foundBody(rulesOf(read(CSS_PATH), ".timer-mini-root"), ".timer-mini-root");
    expect(body).toMatch(/container-type:\s*size;/);
  });

  it("Given 残り時間の数字 / When 規則を読む / Then 窓の高さ・幅（cqh・cqw）から導いた大きさで、固定の段（--font-size-*）にしない", () => {
    // 実画面（2026-12-09・#768）: いまは `--font-size-xl` 固定で、窓を大きくしても 22〜25px から育たなかった
    const css = read(CSS_PATH);
    expect(foundBody(rulesOf(css, ".timer-mini-remaining"), ".timer-mini-remaining")).toMatch(/font-size:\s*var\(--main\);/);
    expect(foundBody(rulesOf(css, ".timer-mini"), ".timer-mini")).toMatch(/--main:\s*max\([^;]*cqh[^;]*cqw[^;]*\);/);
  });

  it("Given いまのドライバーと次の人の 2 人 / When 規則を読む / Then どちらも見出しと名前の数文字ぶんの幅を持つ（長い名前が相手を 0〜9px に潰さない）", () => {
    // 実画面（#768 のレビュー 2）: 窓 320×200 で全角 12 字のドライバーと「佐藤」のとき、次の人の名前の幅が 0〜9px になって消えた
    const css = read(CSS_PATH);
    expect(foundBody(rulesOf(css, ".timer-mini-person"), ".timer-mini-person")).toMatch(/min-width:\s*8\.5rem;/);
    expect(foundBody(rulesOf(css, ".timer-mini-person-next"), ".timer-mini-person-next")).toMatch(/min-width:\s*6\.5rem;/);
  });

  it("Given 低い窓（320×200） / When 規則を読む / Then ドライバーの見出しの字は読み上げだけに残し、名前に幅を回す（名前の幅が数文字ぶん取れる）", () => {
    // 実画面（#768 のレビュー 2）: 見出しを出すと、名前の行（状態の札と同じ行）で次の人の名前が 1 字ぶんまで切れた
    const css = read(CSS_PATH);
    expect(foundBody(rulesOf(css, ".timer-mini-person:not(.timer-mini-person-next)"), "ドライバー（低い窓）")).toMatch(/min-width:\s*4\.5rem;/);
    const label = foundBody(rulesOf(css, ".timer-mini-person:not(.timer-mini-person-next) .timer-mini-person-label"), "ドライバーの見出し（低い窓）");
    expect(label).toMatch(/clip-path:\s*inset\(50%\);/);
    expect(label).toMatch(/position:\s*absolute;/);
    expect(label).not.toMatch(/display:\s*none/);
  });

  it("Given 急ぎ・時間切れの札 / When 規則を読む / Then 縁は枠線でなく影で描く（札の行の高さが変わって数字が動かない）", () => {
    const body = foundBody(rulesOf(read(CSS_PATH), ".timer-mini-urgent"), ".timer-mini-urgent");
    expect(body).toMatch(/box-shadow:\s*inset/);
    expect(body).not.toMatch(/(^|[;\s])border(-width)?:/);
  });

  it("Given 長い数字（+10:24 など 6 字・7 字） / When 規則を読む / Then 字を縮めて窓の幅に収める", () => {
    const css = read(CSS_PATH);
    expect(foundBody(rulesOf(css, '.timer-mini-remaining[data-length="6"]'), "6 字")).toMatch(/font-size:\s*calc\(var\(--main\)\s*\*\s*0\.\d+\);/);
    expect(foundBody(rulesOf(css, '.timer-mini-remaining[data-length="7"]'), "7 字")).toMatch(/font-size:\s*calc\(var\(--main\)\s*\*\s*0\.\d+\);/);
  });

  it("Given 一時停止・交代待ち / When 規則を読む / Then 字を薄くしない（opacity を使わない）。象牙の淡い色と点線の軌道で示す", () => {
    const css = read(CSS_PATH);
    expect(css).not.toMatch(/opacity:\s*0?\.\d+;/);
    expect(foundBody(rulesOf(css, ".timer-mini-remaining[data-paused]"), ".timer-mini-remaining[data-paused]")).toMatch(/color:\s*var\(--bone-muted\);/);
    expect(foundBody(rulesOf(css, '.timer-mini[data-state="paused"] .timer-mini-rail > span'), "一時停止の軌道")).toMatch(/repeating-linear-gradient/);
  });

  it("Given 文字を大きくした窓 / When 規則を読む / Then rem の container query で縦積みにし、窓の中をスクロールさせる（字は縮めない）", () => {
    // 文字 100% の標準の窓（320×200・640×180）では当たらず、200% で当たる（rem は文字の大きさに連れて伸びる）
    expect(read(CSS_PATH)).toMatch(/@container\s*\(\s*width\s*<\s*18rem\s*\)\s*or\s*\(\s*height\s*<\s*9rem\s*\)/);
  });

  it("Given 横長の窓 / When 規則を読む / Then 操作を右の列に置く", () => {
    expect(read(CSS_PATH)).toMatch(/@container\s*\(\s*aspect-ratio\s*>\s*2\.4\s*\)/);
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
  it("Given 持ち時間の軌道 / When 規則を読む / Then 数字の下の行は幅いっぱいに伸び（0 に縮まない）、枠は盤の地から見える色で、満タンでも枠が見える", () => {
    // 実画面（#768 のレビュー 6）: 親の `justify-items: start` で軌道の行の幅が 0 に縮み、軌道が窓に出なかった
    const css = read(CSS_PATH);
    expect(foundBody(rulesOf(css, ".timer-mini-under"), ".timer-mini-under")).toMatch(/justify-self:\s*stretch;/);
    const rail = foundBody(rulesOf(css, ".timer-mini-rail"), ".timer-mini-rail");
    // 枠は残りの塗りの外側（border）。塗りが満タンでも枠が見える。色は象牙（盤の地に 3:1 以上）
    expect(rail).toMatch(/border:\s*2px\s+solid\s+var\(--bone-muted\);/);
    expect(rail).not.toMatch(/background:/);
  });

  it("Given 残り時間の箱 / When 規則を読む / Then 数字は窓の横の真ん中に置く（左に寄せない）", () => {
    // 実画面（#768 のレビュー 7）: 窓 320×200 で数字が左に寄り、右上が空いた。軌道の行は `justify-self: stretch` で幅いっぱいのまま
    expect(foundBody(rulesOf(read(CSS_PATH), ".timer-mini-timebox"), ".timer-mini-timebox")).toMatch(/justify-items:\s*center;/);
  });

  it("Given 役割の字（ドライバー・次） / When 規則を読む / Then 象牙の太字（盤の地に 4.5:1 以上で、弱くない）", () => {
    // 実画面（#768 のレビュー 6）: 小さい字を淡い象牙で出し、暗い地で弱かった
    const label = foundBody(rulesOf(read(CSS_PATH), ".timer-mini-person-label"), ".timer-mini-person-label");
    expect(label).toMatch(/color:\s*var\(--bone\);/);
    expect(label).toMatch(/font-weight:\s*700;/);
  });
});
