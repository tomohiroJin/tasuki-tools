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

  it("Given 映す画面の表 / When 器の style を読む / Then 2 人のうち長い方の名前の幅（--twm・--lwm）を渡し、上限を 2 枚に同じ割合で効かせる", () => {
    const tsx = read("src/ui/Display.tsx");
    // レビュー 10: 上限が長い名前の札だけを縮めて、ドライバーが次の人より小さくなった。長い方の名前で割合を決める
    expect(tsx).toMatch(/className="timer-display-table"\s+style=\{tableStyle\}/);
    expect(tsx).toMatch(/"--twm":\s*Math\.max\(\.\.\.extents\.map\(\(e\) => e\.total\)\)/);
    expect(tsx).toMatch(/"--lwm":\s*Math\.max\(\.\.\.extents\.map\(\(e\) => e\.longest\)\)/);
  });

  it("Given 映す画面の題字 / When 規則を読む / Then 行の高さを文字を大きくした分だけ詰める", () => {
    const css = read(CSS_PATH);
    // レビュー 8: 既定の 1.7 のままだと、320×568・文字 200% で題字が 2 行に折れた分だけ担当が初めの画面から押し出される
    expect(foundBody(rulesOf(css, ".timer-display-title"), ".timer-display-title")).toMatch(/line-height:\s*calc\(1\.7em\s*-\s*0\.9\s*\*\s*var\(--gtx\)\);/);
  });

  it("Given 映す画面の容器 / When 規則を読む / Then 縦の間は親の gap がトークンで持つ", () => {
    const css = read(CSS_PATH);
    // 札の間・画面の余白は、画面（器）に追従する clamp() の中でも、下限はトークン（--space-*）で書く
    expect(foundBody(rulesOf(css, ".timer-display"), ".timer-display")).toMatch(/gap:\s*calc\(clamp\(var\(--space-\d\),[^;]*-\s*0\.5\s*\*\s*var\(--gtx\)\)\s+0;/);
    expect(foundBody(rulesOf(css, ".timer-display-table"), ".timer-display-table")).toMatch(/--g:\s*clamp\(var\(--space-\d\),/);
    // 札の間は 1 つの変数 `--g` から（表・人の札の列の gap が同じ値。札の大きさの計算にも同じ値を引く）
    expect(foundBody(rulesOf(css, ".timer-display-table"), ".timer-display-table")).toMatch(/(?<![-\w])gap:\s*var\(--g\);/);
    expect(foundBody(rulesOf(css, ".timer-display-people"), ".timer-display-people")).toMatch(/(?<![-\w])gap:\s*var\(--g\);/);
    // 子へ外側の縦の余白を足さない
    expect(css).not.toMatch(/margin-(block|top|bottom)[^;]*;/);
  });

  it("Given 残り時間 / When 規則を読む / Then 字の大きさは札を並べる器の幅・高さ（cqw・cqh）から決める（画面の幅 vw・高さ vh・メディアクエリで決めない）", () => {
    // 大きな画面で遠くから読めるよう、残り時間は画面に合わせて大きくする。実画面（2026-12-09・#768）:
    // 旧の clamp は上限 16rem で止まり、1920×1080 で画面の高さの 24%・390×844 で 8% しか使わなかった。
    // さらにレビュー 1〜3 で、縦横比・幅・高さの境目（メディアクエリ）ごとに式を替えたので、境目で数字が最大 36% 縮んだ
    const css = read(CSS_PATH);
    expect(foundBody(rulesOf(css, ".timer-display-remaining"), ".timer-display-remaining")).toMatch(/(?<![-\w])font-size:\s*calc\(var\(--n\)\s*\*\s*var\(--fit\)\);/);
    // 縦並び（既定）の `--n`: 札の幅から 5 字ぶん（100cqw / 3.45）と器の高さの 30% の小さい方
    expect(css).toMatch(/\.timer-display-table \{[^}]*--n:\s*min\(\s*100cqw\s*\/\s*3\.45,\s*30cqh\s*\);/);
    // 横並び（器の縦横比 8:5 以上）の `--n`: 札の幅（器の 65%）から 5 字ぶんと器の高さの 40% の小さい方
    expect(css).toMatch(/@container timer-stage \(min-aspect-ratio:\s*8\/5\)\s*\{[^}]*\.timer-display-table \{[^}]*--n:\s*min\(\s*18\.75cqw,\s*40cqh\s*\);/);
  });

  it("Given 320px で文字を 200% にした映す画面 / When 残り時間の大きさを読む / Then 札の幅（cqw）で抑え、5 字（mm:ss）が横にはみ出さない", () => {
    // 実画面（2026-12-07・#736）: clamp の下限 4rem が文字 200% で 128px になり、320px で数字が左右に 29px はみ出した。
    // 下限を rem だけで持つと文字の拡大で幅を越えるので、大きさを器の幅（cqw）から導き、器を container の基準にする（#768）
    const css = read(CSS_PATH);
    expect(foundBody(rulesOf(css, ".timer-display-table"), ".timer-display-table")).toMatch(/--n:\s*min\(\s*100cqw\s*\/\s*\d+(\.\d+)?\s*,/);
    expect(foundBody(rulesOf(css, ".timer-display-stage"), ".timer-display-stage")).toMatch(/container-type:\s*size;/);
    // 札・人の札は container にしない（札の中で `cqw` が札でなく器を指す。数字・名前が器の同じ基準から決まる）
    expect(foundBody(rulesOf(css, ".timer-display-body"), ".timer-display-body")).not.toMatch(/container-type/);
    expect(foundBody(rulesOf(css, ".timer-display-person"), ".timer-display-person")).not.toMatch(/container-type/);
  });

  it("Given 映す画面の字の大きさ / When 規則を読む / Then 境目（メディアクエリ）は接続の行・強制カラー・動きを減らす設定の 3 つだけで、数字・名前の大きさは境目で替えない", () => {
    // #768 のレビュー 3: 境目を足して塞ぐ直しを 3 回重ねても、別の大きさで同じ型の穴（札が画面の外へ切れる・数字が境目で跳ぶ）が出た。
    // 作り替えで、境目は残さない（接続の行の空きと、強制カラー・動きを減らす設定の見た目だけ）
    const css = read(CSS_PATH);
    const media = [...css.matchAll(/@media\s*([^{]+)\{/g)].map((m) => m[1]!.trim());
    expect(media.sort()).toEqual(["(forced-colors: active)", "(prefers-reduced-motion: reduce)", "(width < 40rem)"]);
    // 字の大きさ（--n・--base・名前・数字）は、器の幅・高さ（cq 単位）で決める。画面の幅・高さ（vw・vh）の式を持たない
    for (const selector of [".timer-display-table", ".timer-display-person", ".timer-display-person-next", ".timer-display-remaining", ".timer-display-person-name"]) {
      const body = foundBody(rulesOf(css, selector), selector);
      expect(body, `${selector} が画面の幅・高さ（vw・vh）で字の大きさを決めている`).not.toMatch(/(?<![-\w])\d*\.?\d+(vw|vh|vmin|vmax)\b/);
    }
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
    expect(foundBody(rulesOf(css, ".timer-display-body"), ".timer-display-body")).toMatch(/padding-block:\s*var\(--s\);/);
  });

  it("Given 名前の札 / When 規則を読む / Then 札の大きさは行・列の割り当てで決まり（内容で伸ばさない）、名前の箱は札の残りの高さで、字は縮めて収める（名前の長さで札・数字の位置が動かない）", () => {
    // 実画面（#768 のレビュー）: 名前が 8 字で 1280×720 のページの高さが 782px・12 字で 946px・28 字で数字が画面に出なかった
    const css = read(CSS_PATH);
    expect(foundBody(rulesOf(css, ".timer-display-people"), ".timer-display-people")).toMatch(/grid-template-rows:\s*(minmax\(0,\s*1fr\)|minmax\(0,\s*56fr\)\s+minmax\(0,\s*44fr\));/);
    // 人の札の列の数は 2 で固定（画面の幅で `auto-fit` に任せない。狭い幅で 1 列に落ちて縦に溢れた。#768 のレビュー 3）
    expect(foundBody(rulesOf(css, ".timer-display-people"), ".timer-display-people")).toMatch(/grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\);/);
    expect(css).not.toMatch(/auto-fit|auto-fill/);
    const person = foundBody(rulesOf(css, ".timer-display-person"), ".timer-display-person");
    expect(person).toMatch(/min-height:\s*0;/);
    const name = foundBody(rulesOf(css, ".timer-display-person-name"), ".timer-display-person-name");
    expect(name).toMatch(/(?<![-\w])min-height:\s*0;/);
    expect(name).toMatch(/(?<![-\w])max-height:\s*var\(--hn\);/);
    expect(name).toMatch(/overflow:\s*hidden;/);
    // 名前の基準は、札の中身の幅（4 字ぶん）と札の高さ（2 行ぶんの箱が収まる）の小さい方
    // レビュー 5: 縦並びの人の札は低く、名前の上限を札の高さの 22% にすると 8:5 の境目で名前の字が 68〜80% 跳んだ。上限を 36% に上げ、
    // 見出し・余白を決める大きさ（`--bl`）は元の 22% のまま持つ（見出しが大きくなって名前の箱を食わない）
    // レビュー 6: ドライバーは幅の 28%・高さの 44%、次の人は 22%・33% で一段小さい。人の札の高さは `--pht`（縦並びは `--ph`・横並びは 56%・44%）
    expect(person).toMatch(/--pht:\s*var\(--ph\);/);
    expect(person).toMatch(/--base:\s*min\(0\.28\s*\*\s*var\(--cw\),\s*0\.44\s*\*\s*var\(--pht\)\);/);
    expect(person).toMatch(/--bl:\s*min\(var\(--base\),\s*0\.22\s*\*\s*var\(--pht\)\);/);
    const next = foundBody(rulesOf(css, ".timer-display-person-next"), ".timer-display-person-next");
    expect(next).toMatch(/--base:\s*min\(0\.22\s*\*\s*var\(--cw\),\s*0\.33\s*\*\s*var\(--pht\)\);/);
    // 見出しの行数（幅が狭いと 2 行）を数えて、名前の箱の高さから引く。型つきの算術が使えない環境では 2 行に見積もる（名前の箱を低めに取る）
    expect(person).toMatch(/--ll:\s*2;/);
    expect(css).toMatch(/@supports\s*\(width:\s*calc\(10px\s*\/\s*1px\s*\*\s*1px\)\)\s*\{[^@]*\.timer-display-person\s*\{\s*--ll:\s*round\(up,\s*calc\(var\(--lem\)\s*\*\s*var\(--lf\)\s*\/\s*var\(--cw\)\),\s*1\);/);
  });

  it("Given 縦並びの人の札 / When 規則を読む / Then 次の人の名前の箱は、ドライバーの見出しの高さを引く（同じ札の大きさなら、ドライバーの名前が次の人より小さくならない）", () => {
    // 実画面（#768 のレビュー 7）: 縦並び・文字 200% で「ドライバー」が 2 行になり、ドライバーの名前の箱だけが低く、名前が次の人より小さくなった（0.92）
    const css = read(CSS_PATH);
    const person = foundBody(rulesOf(css, ".timer-display-person"), ".timer-display-person");
    expect(person).toMatch(/--bld:\s*var\(--bl\);/);
    expect(person).toMatch(/--lfd:\s*var\(--lf\);/);
    expect(person).toMatch(/--lld:\s*var\(--ll\);/);
    const next = foundBody(rulesOf(css, ".timer-display-person-next"), ".timer-display-person-next");
    expect(next).toMatch(/--bld:\s*min\(0\.28\s*\*\s*var\(--cw\),\s*0\.44\s*\*\s*var\(--pht\),\s*0\.22\s*\*\s*var\(--pht\)\);/);
    expect(next).toMatch(/--lfd:\s*max\(0\.75rem,\s*0\.33\s*\*\s*var\(--bld\)\);/);
    expect(css).toMatch(/\.timer-display-person-next\s*\{\s*--lld:\s*round\(up,\s*calc\(6\.7\s*\*\s*var\(--lfd\)\s*\/\s*var\(--cw\)\),\s*1\);/);
  });

  it("Given 並びの境目（器の縦横比 8:5） / When 規則を読む / Then 名前の字は、縦並びの札で組んだ大きさ（--fss）と横並びの札で組んだ大きさ（--fsl）の小さい方に、境目から離れるほど大きくなる重み（--wa）をかけた値を上限にする", () => {
    // 実画面（#768 のレビュー 7）: 56:44 に割ってから、8:5 の境目で 8 字の名前が +39.5%・大文字の英字が −27.9% 跳んだ。
    // 札の形（縦並びは横長で低く・横並びは縦長）が境目で変わるので、自分の札だけから決めると跳ぶ。境目（重み 1）では上限が小さい方の札の字になり、前後で同じ字になる
    // レビュー 8: 幅・高さの小さい方どうしを混ぜて 1 つの札を作ると、実際のどちらの札より小さくなり、4:3 の画面で名前が r6 の 0.65〜0.8 倍に縮んだ。
    // 縦並び（s）・横並び（l）を、それぞれ自分の札の大きさから一式組み直し、字の大きさの小さい方を上限にする。重みは境目から幅方向に何 px 離れたかで決める
    const css = read(CSS_PATH);
    const table = foundBody(rulesOf(css, ".timer-display-table"), ".timer-display-table");
    expect(table).toMatch(/--pws:\s*calc\(\(100cqw\s*-\s*var\(--g\)\)\s*\/\s*2\);/);
    expect(table).toMatch(/--pwl:\s*calc\(\(100cqw\s*-\s*var\(--g\)\)\s*\*\s*0\.345\);/);
    expect(table).toMatch(/--phs:\s*max\(min\(calc\(100cqh\s*-\s*var\(--g\)\s*-\s*var\(--mh0s\)\),\s*calc\(0\.8\s*\*\s*var\(--pws\)\)\),\s*var\(--phmin\)\);/);
    // 重み: 1 ＋ 0.14 × 境目（幅 ＝ 1.6 × 高さ）からの垂直の距離（px）。縦横比の判定と同じく、器の幅・高さを整数に切り捨てて測る
    expect(css).toMatch(/\.timer-display-table\s*\{\s*--cwq:\s*round\(down,\s*100cqw,\s*1px\);\s*--chq:\s*round\(down,\s*100cqh,\s*1px\);\s*--wa:\s*calc\(1\s*\+\s*0\.2\s*\*\s*max\(var\(--cwq\)\s*-\s*1\.6\s*\*\s*var\(--chq\),\s*1\.6\s*\*\s*var\(--chq\)\s*-\s*var\(--cwq\)\)\s*\/\s*1\.887\s*\/\s*1px\);/);
    // 縦並びの札（s）: 幅 pws・高さ phs。横並びの札（l）: 幅 pwl・高さ phtl（ドライバー 56%・次の人 44%）
    expect(css).toMatch(/--cws:\s*calc\(0\.86\s*\*\s*var\(--pws\)\);/);
    expect(css).toMatch(/--cwl:\s*calc\(0\.86\s*\*\s*var\(--pwl\)\);/);
    expect(css).toMatch(/--bases:\s*min\(0\.28\s*\*\s*var\(--cws\),\s*0\.44\s*\*\s*var\(--phs\)\);/);
    expect(css).toMatch(/--basel:\s*min\(0\.28\s*\*\s*var\(--cwl\),\s*0\.44\s*\*\s*var\(--phtl\)\);/);
    expect(css).toMatch(/--phtl:\s*calc\(\(100cqh\s*-\s*var\(--g\)\)\s*\*\s*0\.56\);/);
    expect(css).toMatch(/--phtl:\s*calc\(\(100cqh\s*-\s*var\(--g\)\)\s*\*\s*0\.44\);/);
    expect(css).toMatch(/--fss:\s*min\(var\(--bases\),\s*calc\(var\(--cws\)\s*\/\s*var\(--lw\)\),\s*max\(var\(--f1s\),\s*var\(--f2s\),\s*var\(--f3s\),\s*var\(--f4s\)\)\);/);
    expect(css).toMatch(/--fsl:\s*min\(var\(--basel\),\s*calc\(var\(--cwl\)\s*\/\s*var\(--lw\)\),\s*max\(var\(--f1l\),\s*var\(--f2l\),\s*var\(--f3l\),\s*var\(--f4l\)\)\);/);
    expect(css).toMatch(/--fssm:\s*min\(var\(--bases\),\s*calc\(var\(--cws\)\s*\/\s*var\(--lwm\)\),\s*max\(var\(--f1sm\),\s*var\(--f2sm\),\s*var\(--f3sm\),\s*var\(--f4sm\)\)\);/);
    // レビュー 10: 上限は、2 人のうち長い方の名前（--twm・--lwm）で組んだ割合（--rcap。縦並び・横並びの大きい方に対する割合）にして、2 枚に同じ割合で効かせる
    expect(css).toMatch(/--rcap:\s*min\(1,\s*calc\(min\(var\(--fssm\),\s*var\(--fslm\)\)\s*\*\s*var\(--wa\)\s*\/\s*max\(var\(--fssm\),\s*var\(--fslm\),\s*1px\)\)\);/);
    expect(css).toMatch(/--fs:\s*max\(0\.75rem,\s*calc\(min\(var\(--base\),\s*calc\(var\(--cw\)\s*\/\s*var\(--lw\)\),\s*max\(var\(--f1\),\s*var\(--f2\),\s*var\(--f3\),\s*var\(--f4\)\)\)\s*\*\s*var\(--rcap\)\)\);/);
    // 混ぜた札（旧 `-v` の変数）を持たない
    expect(css).not.toMatch(/--cwv|--phtv|--fv:/);
  });

  it("Given 型つきの算術が使えない環境 / When 規則を読む / Then 器が 26rem 以上の高さなら 3 行までを使う（1 行に縮めて 12.75px にしない）。低い器は 1 行のまま", () => {
    // 実画面（#768 のレビュー 7）: 1920×1080 の 40 字の名前が 1 行で 12.75px（使える環境は 46px）。`--f1`〜`--f3` は長さ ÷ 数だけで書ける（型つきの算術は要らない）
    const css = read(CSS_PATH);
    const blocks = [...css.matchAll(/@container timer-stage \(min-height:\s*26rem\)\s*\{([^@]*?)\n\}/g)].map((x) => x[1]!);
    expect(blocks, "使えない環境の 3 行の規則が 2 つ（字の大きさ・行数）無い").toHaveLength(2);
    const tallName = foundBody(rulesOf(blocks[0]!, ".timer-display-person-name"), "3 行の名前");
    // レビュー 8: 使える環境と同じ `--f2`・`--f3`（全体 ＋ 1 行あたり 1.5 字）では、語が長い名前で 3 行目が生まれ、箱が行数より低くて最後の語が「…」なしで消えた。
    // 貪欲な折り返しでも K 行に収まる大きさ（全体 ＋ (K − 1) × いちばん長い語 ＋ 1.5 × K）で組む
    expect(tallName).toMatch(/--e2:\s*min\(calc\(2\s*\*\s*var\(--cw\)\s*\/\s*\(var\(--tw\)\s*\+\s*var\(--lw\)\s*\+\s*3\)\),\s*calc\(var\(--hn\)\s*\/\s*2\.65\)\);/);
    expect(tallName).toMatch(/--e3:\s*min\(calc\(3\s*\*\s*var\(--cw\)\s*\/\s*\(var\(--tw\)\s*\+\s*2\s*\*\s*var\(--lw\)\s*\+\s*4\.5\)\),\s*calc\(var\(--hn\)\s*\/\s*3\.85\)\);/);
    expect(tallName).toMatch(/--fs:\s*max\(0\.75rem,\s*min\(var\(--base\),\s*calc\(var\(--cw\)\s*\/\s*var\(--lw\)\),\s*max\(var\(--f1\),\s*var\(--e2\),\s*var\(--e3\)\)\)\);/);
    const text = foundBody(rulesOf(blocks[1]!, ".timer-display-person-name-text"), "3 行の行数");
    expect(text).toMatch(/-webkit-line-clamp:\s*3;/);
    expect(text).toMatch(/(?<![-\w])line-clamp:\s*3;/);
    // 行数の規則は、基本の 1 行より後（同じ強さなので、後のものが勝つ）
    expect(css.indexOf("@container timer-stage (min-height: 26rem)", css.indexOf("@container timer-stage (min-height: 26rem)") + 1)).toBeGreaterThan(css.indexOf("-webkit-line-clamp: 1;"));
    // 使える環境の規則（行数・字の大きさ）が、この規則より後にあって上書きする
    expect(css.indexOf("@container timer-stage (min-height: 26rem)")).toBeLessThan(css.indexOf("--fss:"));
    expect(css.lastIndexOf("@container timer-stage (min-height: 26rem)")).toBeLessThan(css.indexOf("-webkit-line-clamp: max(1,"));
  });

  it("Given 縦長の映す画面 / When 規則を読む / Then 題字の行と器を 1 つのまとまりにし、余る高さはまとまりの上下へ等しく空ける（題字が画面の上端に残らない）", () => {
    // 実画面（#768 のレビュー 7）: 390×844 で題字が画面の上端に残り、数字・担当から離れた
    const css = read(CSS_PATH);
    const group = foundBody(rulesOf(css, ".timer-display-group"), ".timer-display-group");
    expect(group).toMatch(/grid-row:\s*1\s*\/\s*span\s*2;/);
    expect(group).toMatch(/display:\s*flex;/);
    expect(group).toMatch(/flex-direction:\s*column;/);
    expect(group).toMatch(/justify-content:\s*center;/);
    expect(group).toMatch(/(?<![-\w])gap:\s*inherit;/);
    // 器は、余る高さを使う（`flex-grow`）。下限（`--floor`）と、縦並びの札の合計の高さの見積もり（`--need`）で止まる（それ以上は伸びない）
    const stage = foundBody(rulesOf(css, ".timer-display-stage"), ".timer-display-stage");
    expect(stage).toMatch(/flex:\s*1\s+1\s+var\(--floor\);/);
    expect(stage).toMatch(/min-height:\s*var\(--floor\);/);
    expect(stage).toMatch(/max-height:\s*max\(var\(--need\),\s*var\(--floor\)\);/);
    // 縦並びの札の合計の高さの見積もりは、上の `.timer-display` が持つ（下限の高さ `--floor` もこれを使う）。伸びしろ 1.08 倍は、文字を大きくした分だけ詰める
    const root = foundBody(rulesOf(css, ".timer-display"), ".timer-display");
    expect(root).toMatch(/--need:\s*calc\(max\(var\(--gmh0\),\s*calc\(1\.08\s*\*\s*var\(--gmh0\)\s*-\s*5\s*\*\s*var\(--gtx\)\)\)\s*\+\s*var\(--gg\)\s*\+\s*max\(0\.4\s*\*\s*\(var\(--gw\)\s*-\s*var\(--gg\)\),\s*4rem\)\);/);
    expect(group).not.toMatch(/--need|--gw/);
  });

  it("Given 文字を大きくした縦長の映す画面 / When 器の下限の規則を読む / Then 下限は `14rem + 6 × (rem − 16px)` と、縦並びの札の合計の高さの見積もり（--need）の 1.05 倍の小さい方（札の上下が空かない）", () => {
    // 実画面（#768 のレビュー 8）: 320×568・文字 200% で器の下限が 544px、札の合計は 420px で、札の上下に 60px ずつ空き、担当が初めの画面から押し出された。
    // 器の高さが数字の大きさを決める横に広い窓（640×360・文字 200% など）は、--need が大きいので下限のまま（数字を縮めない）
    const css = read(CSS_PATH);
    const root = foundBody(rulesOf(css, ".timer-display"), ".timer-display");
    expect(root).toMatch(/--floor0:\s*calc\(14rem\s*\+\s*6\s*\*\s*\(1rem\s*-\s*16px\)\);/);
    expect(root).toMatch(/--floor:\s*min\(var\(--floor0\),\s*calc\(1\.05\s*\*\s*var\(--need\)\)\);/);
    expect(root).toMatch(/grid-template-rows:\s*auto\s+minmax\(var\(--floor\),\s*1fr\)\s+auto;/);
    expect(foundBody(rulesOf(css, ".timer-display-stage"), ".timer-display-stage")).not.toMatch(/--floor:/);
  });

  it("Given 文字を大きくした映す画面 / When 大きな札の規則を読む / Then 上下の帯・前置きと数字の間・伸びしろを、文字を大きくした分（rem − 16px）だけ詰める（数字の字は縮めない）", () => {
    // 実画面（#768 のレビュー 7）: 320×568・文字 200% で札の空白が大きく、担当が初めの画面から押し出された
    // レビュー 8: それでも 320×568・文字 200% で大きな札が数字の箱の 2.9 倍（295px）。帯 0.75 → 1.5 倍・前置きと数字の間 −0.5 倍・伸びしろ −5 倍（1.08 倍は 1.0 倍まで）
    const css = read(CSS_PATH);
    const table = foundBody(rulesOf(css, ".timer-display-table"), ".timer-display-table");
    expect(table).toMatch(/--tx:\s*max\(0px,\s*calc\(1rem\s*-\s*16px\)\);/);
    expect(table).toMatch(/--s:\s*calc\(2\s*\*\s*var\(--sfont\)\s*-\s*1\.5\s*\*\s*var\(--tx\)\);/);
    expect(foundBody(rulesOf(css, ".timer-display-body"), ".timer-display-body")).toMatch(/(?<![-\w])gap:\s*calc\(var\(--space-2\)\s*-\s*0\.5\s*\*\s*var\(--tx\)\);/);
  });

  it("Given 名前の字の大きさ / When 規則を読む / Then 札の幅・高さと名前の幅（--tw・--lw）から、入る限り大きく決める（字の数だけで縮めない）。下限は 12px", () => {
    // 実画面（#768 のレビュー 4）: 縮め率が字の数だけで決まり、2560×360 で札の幅 836px のうち 313px しか使わず縮め率 0.4・320×360 で 7.2px／5.9px だった
    const name = foundBody(rulesOf(read(CSS_PATH), ".timer-display-person-name"), ".timer-display-person-name");
    expect(name).not.toMatch(/--fit/);
    // K 行（1〜4）に収まる大きさ: 幅（K × 札の幅 ÷ (全体の幅 + 折り返しの余り)）と高さ（名前に使える高さ ÷ (1.2 × K)）の小さい方
    expect(name).toMatch(/--f1:\s*min\(calc\(var\(--cw\)\s*\/\s*\(var\(--tw\)\s*\+\s*1\.5\)\),\s*calc\(var\(--hn\)\s*\/\s*1\.45\)\);/);
    expect(name).toMatch(/--f2:\s*min\(calc\(2\s*\*\s*var\(--cw\)\s*\/\s*\(var\(--tw\)\s*\+\s*3\)\),\s*calc\(var\(--hn\)\s*\/\s*2\.65\)\);/);
    expect(name).toMatch(/--f4:\s*min\(calc\(4\s*\*\s*var\(--cw\)\s*\/\s*\(var\(--tw\)\s*\+\s*6\)\),\s*calc\(var\(--hn\)\s*\/\s*5\.05\)\);/);
    // 基準・いちばん長い単語・下限 0.75rem（12px）
    // 型つきの算術が使えない環境では、1 行に収まる大きさ（`--f1`）だけで決める（レビュー 6）。使える環境では、1〜4 行の最大
    expect(name).toMatch(/--fs:\s*max\(0\.75rem,\s*min\(var\(--base\),\s*calc\(var\(--cw\)\s*\/\s*var\(--lw\)\),\s*var\(--f1\)\)\);/);
    expect(read(CSS_PATH)).toMatch(/@supports\s*\(width:\s*calc\(10px\s*\/\s*1px\s*\*\s*1px\)\)\s*\{\s*\.timer-display-person-name\s*\{[^}]*--fs:\s*max\(0\.75rem,\s*calc\(min\(var\(--base\),[^;]*var\(--rcap\)\)\);/);
    expect(name).toMatch(/(?<![-\w])font-size:\s*var\(--fs\);/);
    // 見出しの行数（`--ll`）を、名前の箱の高さから引く
    // レビュー 7: 引く見出しの高さは、ドライバーの見出しの分にそろえる（`--lfd`・`--lld`・`--bld`。ドライバーの札では自分の値と同じ）
    expect(name).toMatch(/--hn:\s*max\(0px,\s*calc\(0\.86\s*\*\s*var\(--pht\)\s*-\s*max\(1\.3\s*\*\s*var\(--lf\)\s*\*\s*var\(--ll\),\s*1\.3\s*\*\s*var\(--lfd\)\s*\*\s*var\(--lld\)\)\s*-\s*0\.3\s*\*\s*max\(var\(--bl\),\s*var\(--bld\)\)\)\);/);
  });

  it("Given 名前の行数 / When 規則を読む / Then `line-clamp` の行数は名前の箱に全部入る行の数（最低 1）に合わせ、最後の行に「…」が出る（字の途中で横に切れる行を作らない）", () => {
    // 実画面（#768 のレビュー 5）: 6 行で固定すると、箱（`max-height`）が先に最後の行を字の途中で切り、「…」が出なかった
    const css = read(CSS_PATH);
    const text = foundBody(rulesOf(css, ".timer-display-person-name-text"), ".timer-display-person-name-text");
    // 型つきの算術が使えない環境では 1 行（名前の字も 1 行に収まる大きさ）。行の数を数えないまま複数行にすると、箱が行の途中で切って「…」が出ない（レビュー 6）
    expect(text).toMatch(/-webkit-line-clamp:\s*1;/);
    // 3 行になるのは、器が 26rem 以上の高さのときだけ（下の別の試験。レビュー 7）。それ以外の既定は 1 行
    expect([...text.matchAll(/-webkit-line-clamp:\s*(\d+);/g)].map((m) => m[1]).sort()).toEqual(["1", "3"]);
    expect(css).toMatch(/@supports\s*\(width:\s*calc\(10px\s*\/\s*1px\s*\*\s*1px\)\)\s*\{\s*\.timer-display-person-name-text\s*\{[^}]*-webkit-line-clamp:\s*max\(1,\s*round\(down,\s*calc\(\(var\(--hn\)\s*-\s*0\.25\s*\*\s*var\(--fs\)\)\s*\/\s*\(1\.2\s*\*\s*var\(--fs\)\)\s*\+\s*0\.005\),\s*1\)\);/);
    // 英字の語は単語の途中で折らない（入らない長すぎる 1 語だけ折る）。全角は字の間で折れる必要があるので `keep-all` は使わない
    expect(text).toMatch(/overflow-wrap:\s*break-word;/);
    expect(text).not.toMatch(/word-break:\s*(break-all|keep-all)/);
  });

  it("Given 人の札の見出しと名前 / When 規則を読む / Then 1 つのまとまりで札の縦の真ん中に置く（離して両端へ散らさない）", () => {
    // 実画面（#768 のレビュー 4）: 見出しが上・名前が残りの高さの真ん中で、1920 で約 130px・390×844 で約 200px 離れた
    const css = read(CSS_PATH);
    const person = foundBody(rulesOf(css, ".timer-display-person"), ".timer-display-person");
    expect(person).toMatch(/display:\s*flex;/);
    expect(person).toMatch(/flex-direction:\s*column;/);
    expect(person).toMatch(/justify-content:\s*center;/);
    expect(person).not.toMatch(/grid-template-rows/);
    // 見出しと名前の間は名前の字の 0.25 倍（0.5 倍以内）
    expect(foundBody(rulesOf(css, ".timer-display-person-name"), ".timer-display-person-name")).toMatch(/padding-block-start:\s*0\.25em;/);
  });

  it("Given 見出しと名前 / When 規則を読む / Then 長音が行頭に来ない（line-break: strict。「ドライバ／ー」と折れない）", () => {
    // 実画面（#768 のレビュー 4）: 文字 200%・320×568 で、見出しが「ドライバ／ー」と折れた
    const css = read(CSS_PATH);
    expect(foundBody(rulesOf(css, ".timer-display-person-label"), ".timer-display-person-label")).toMatch(/line-break:\s*strict;/);
    expect(foundBody(rulesOf(css, ".timer-display-person-name"), ".timer-display-person-name")).toMatch(/line-break:\s*strict;/);
  });

  it("Given 人の札の見出し / When 規則を読む / Then 折り返しを許す（nowrap にしない。文字 200% で横にはみ出さない）", () => {
    // 実画面（#768 のレビュー 3）: 見出しの nowrap で、640×360・文字 200% の横が 33px はみ出した
    const body = foundBody(rulesOf(read(CSS_PATH), ".timer-display-person-label"), ".timer-display-person-label");
    expect(body).not.toMatch(/white-space:\s*nowrap/);
    // 王冠と字は 1 つの流れ（flex の箱にしない。王冠だけが 1 行を取って札からはみ出さない）
    expect(body).not.toMatch(/display:\s*flex/);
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
    expect(body).toMatch(/grid-row:\s*3;/);
    expect(body).toMatch(/min-block-size:\s*1\.5em;/);
    // 狭い幅（40rem 未満）だけは文が 2 行に折れるので 2 行ぶんを空けておく（出入りで札が動かない）。
    // 幅のある縦長（正方形に近い窓を含む）は 1 行ぶんで足りる（空の行が画面の下を押し出さない。#768 のレビュー 2）
    expect(read(CSS_PATH)).toMatch(/@media\s*\(\s*width\s*<\s*40rem\s*\)\s*\{\s*\.timer-display-connection\s*\{\s*min-block-size:\s*3em;/);
    // 札を並べる器は、上の行と接続の行の間（行 2）に置く（器の高さが、画面の高さから両方の行を引いた残りになる）
    expect(foundBody(rulesOf(css, ".timer-display"), ".timer-display")).toMatch(/grid-template-rows:\s*auto\s+minmax\(var\(--floor\),\s*1fr\)\s+auto;/);
    // 器は、題字の行と同じまとまり（`.timer-display-group`。行 1〜2 をまたぐ）の中に置く（レビュー 7）
    expect(foundBody(rulesOf(css, ".timer-display-group"), ".timer-display-group")).toMatch(/grid-row:\s*1\s*\/\s*span\s*2;/);
  });

  it("Given 並びの切り替え / When 規則を読む / Then 器の縦横比（8:5）で並びだけを替え（横並び・縦並び）、画面の幅・縦横比のメディアクエリを使わない", () => {
    // 実画面（#768 のレビュー）: 639×900 の数字 176px が 640×900 で 112px に縮み、768×1024 でも画面の高さの 13% だった
    // 実画面（#768 のレビュー 2）: 向き（orientation: portrait）で切り替えたので、1080×1080 など正方形に近い窓まで縦に積まれ、
    // 人の札が画面の下で切れた（1080×1080 でページの高さ 1266）
    // 実画面（#768 のレビュー 3）: 画面の縦横比 4:5 で切り替えたので、800×1000 と 801×1000 で数字が 223px → 143px に 36% 縮んだ
    const css = read(CSS_PATH);
    expect(css).not.toMatch(/orientation:\s*portrait/);
    expect(css).not.toMatch(/@media[^{]*aspect-ratio/);
    // 切り替えは器（`timer-stage`）の縦横比。並びを決める 2 つの規則（表・人の札の列）が同じ境目を使う
    const queries = [...css.matchAll(/@container\s+timer-stage\s*\(\s*min-aspect-ratio:\s*8\/5\s*\)/g)];
    expect(queries).toHaveLength(2);
    expect(css).toMatch(/@container timer-stage \(min-aspect-ratio:\s*8\/5\)\s*\{[^}]*\.timer-display-table \{[^}]*grid-template-columns:\s*minmax\(0,\s*1\.9fr\)\s+minmax\(0,\s*1fr\);/);
    expect(css).toMatch(/@container timer-stage \(min-aspect-ratio:\s*8\/5\)\s*\{[^}]*\.timer-display-people \{[^}]*grid-template-rows:\s*minmax\(0,\s*56fr\)\s+minmax\(0,\s*44fr\);/);
    // 横並びでは、いまのドライバーの札が次の人の札より高い（56:44。レビュー 6）
    expect(css).toMatch(/\.timer-display-people \.timer-display-person \{\s*--pht:\s*calc\(\(100cqh\s*-\s*var\(--g\)\)\s*\*\s*0\.56\);/);
    expect(css).toMatch(/\.timer-display-people \.timer-display-person-next \{\s*--pht:\s*calc\(\(100cqh\s*-\s*var\(--g\)\)\s*\*\s*0\.44\);/);
  });

  it("Given 縦並びの大きな札 / When 規則を読む / Then 札の最低の高さは中身（上下の帯・前置き 2 行ぶん・数字）の合計で、人の札は幅の 0.8 倍までで止め、残りの高さを大きな札へ返す", () => {
    // 実画面（#768 のレビュー 2）: 余白が 9vh のままだと、640×800 で空の接続の行の分だけ画面の下へ 30px はみ出した。
    // レビュー 3: 札の高さを割り当てで決める作りに替えた（足りない分を、あとから数字・名前の縮め方で合わせない）。
    // レビュー 4: 390×844 で人の札が画面の 54%（縦に長い札）になった。人の札の高さを幅の 0.8 倍で止め、残りは大きな札へ返す
    const table = foundBody(rulesOf(read(CSS_PATH), ".timer-display-table"), ".timer-display-table");
    expect(table).toMatch(/--mh0:\s*min\(80cqh,\s*calc\(2\s*\*\s*var\(--s\)\s*\+\s*2\.6\s*\*\s*var\(--ofont\)\s*\+\s*1\.3\s*\*\s*var\(--n\)\s*\+\s*2\s*\*\s*var\(--space-2\)\s*-\s*var\(--tx\)\)\);/);
    // 札の中の前置きと数字の間は、トークンの間（`--space-2`。文字を大きくしたときは 0.5 × `--tx` だけ詰める）。ブロックの間の検査（4px 以上）を満たし、札の高さの割り当て `--mh0` に入っている
    expect(foundBody(rulesOf(read(CSS_PATH), ".timer-display-body"), ".timer-display-body")).toMatch(/(?<![-\w])gap:\s*calc\(var\(--space-2\)\s*-\s*0\.5\s*\*\s*var\(--tx\)\);/);
    // 人の札は、見出し＋名前 1 行が入る最低の高さ（`--phmin`）を下回らない（レビュー 5: 文字 200% で札が 102px に縮み、2 字の名前が上半分しか見えなかった）
    expect(table).toMatch(/--ph:\s*max\(min\(calc\(100cqh\s*-\s*var\(--g\)\s*-\s*var\(--mh0\)\),\s*calc\(0\.8\s*\*\s*var\(--pw\)\)\),\s*var\(--phmin\)\);/);
    expect(table).toMatch(/--phmin:\s*4rem;/);
    expect(read(CSS_PATH)).toMatch(/@supports\s*\(width:\s*calc\(10px\s*\/\s*1px\s*\*\s*1px\)\)\s*\{\s*\.timer-display-table\s*\{\s*--phmin:\s*calc\(\(1\.3\s*\*\s*0\.75rem\s*\*\s*round\(up,/);
    // レビュー 6: 大きな札は中身に要る高さ（`--mh0`）の 1.08 倍までで止め、余った高さはまとまりの上下へ等しく空ける（中ほどに置く）
    // 伸びしろ 1.08 倍は、文字を大きくした分だけ詰める（レビュー 8: `1.08 × --mh0 − 5 × --tx`。ただし `--mh0` を下回らない）
    expect(table).toMatch(/--mh:\s*min\(calc\(100cqh\s*-\s*var\(--g\)\s*-\s*var\(--ph\)\),\s*max\(var\(--mh0\),\s*calc\(1\.08\s*\*\s*var\(--mh0\)\s*-\s*5\s*\*\s*var\(--tx\)\)\)\);/);
    expect(table).toMatch(/grid-template-rows:\s*var\(--mh\)\s+var\(--ph\);/);
    expect(table).toMatch(/align-content:\s*center;/);
  });

  it("Given 大きな札の中身 / When 規則を読む / Then 前置き・数字・同じ高さの空きの 3 行で、上下の余白が同じ（数字が札の真ん中に来る）", () => {
    // 実画面（#768 のレビュー 4）: 上だけ帯の分を空けていたので、1920×1080 で数字の中心が札の中心より 77px（札の高さの 8.9%）下にずれた
    const body = foundBody(rulesOf(read(CSS_PATH), ".timer-display-body"), ".timer-display-body");
    expect(body).toMatch(/grid-template-rows:\s*1fr\s+auto\s+1fr;/);
    expect(body).toMatch(/padding-block:\s*var\(--s\);/);
    expect(body).not.toMatch(/align-content/);
    expect(foundBody(rulesOf(read(CSS_PATH), ".timer-display-overlabel"), ".timer-display-overlabel")).toMatch(/align-self:\s*end;/);
  });

  it("Given 文字を大きくした映す画面 / When 規則を読む / Then 器には下限の高さがあり（文字 200% で札が潰れない）、字の下限は rem で書く", () => {
    // 実画面（#768 のレビュー 3 の作り替え中）: 320×568・文字 200% で、器が 210px になり、数字が札の外へ出て人の札が 60px に潰れた
    const css = read(CSS_PATH);
    // 下限は器でなく、行の割り当て（`minmax(14rem + …, 1fr)`）で持つ。器に `min-block-size` を掛けると、Chrome で器の `cqh` が 0 になり、数字の大きさが 0px になる。
    // 文字を大きくすると（1rem が 16px を超えた分の 6 倍）、下限も伸びる（レビュー 5: 文字 200% で人の札の最低の高さ＋数字の札が両方入る）
    expect(foundBody(rulesOf(css, ".timer-display"), ".timer-display")).toMatch(/grid-template-rows:\s*auto\s+minmax\(var\(--floor\),\s*1fr\)\s+auto;/);
    expect(foundBody(rulesOf(css, ".timer-display-stage"), ".timer-display-stage")).not.toMatch(/min-block-size/);
    const table = foundBody(rulesOf(css, ".timer-display-table"), ".timer-display-table");
    expect(table).toMatch(/--sfont:\s*max\(0\.75rem,/);
    expect(table).toMatch(/--ofont:\s*max\(0\.8rem,/);
  });

  it("Given 持ち時間の軌道 / When 規則を読む / Then 数字の疑似要素が --ratio で描く（数字の字の下に寄る）", () => {
    // 実画面（#768 のレビュー）: 軌道を別の箱にしたので、1920×1080 で数字から 70px 以上離れた
    const css = read(CSS_PATH);
    expect(css).not.toMatch(/\.timer-display-rail/);
    const body = foundBody(rulesOf(css, ".timer-display-remaining::after"), ".timer-display-remaining::after");
    expect(body).toMatch(/var\(--ratio/);
    expect(body).toMatch(/inset-block-end:/);
  });

  it("Given 持ち時間の軌道 / When 規則を読む / Then 枠（残りの部分）は墨に近い線で、札の地に 3:1 以上。厚みは 8px 以上", () => {
    // 実画面（#768 のレビュー 6）: 未消化の部分が `--card-inline`（18% の淡い線）で、札の地と区別できず、4〜9px の細い線は投影で埋もれた
    const css = read(CSS_PATH);
    const track = foundBody(rulesOf(css, ".timer-display-remaining::before"), ".timer-display-remaining::before");
    expect(track).toMatch(/box-shadow:\s*inset 0 0 0 2px var\(--coal-soft\);/);
    expect(foundBody(rulesOf(css, ".timer-display-remaining::after"), ".timer-display-remaining::after")).not.toMatch(/--card-inline/);
    expect(foundBody(rulesOf(css, ".timer-display-remaining::before"), ".timer-display-remaining::before")).toMatch(/block-size:\s*clamp\(8px,/);
  });

  it("Given 王冠と役割の字 / When 規則を読む / Then 王冠は深い真鍮の塗りで札の地に 3:1 以上・役割の字は名前の 33%（名前より目立たない）", () => {
    // 実画面（#768 のレビュー 6）: 王冠が明るい真鍮（札の地に 1.8:1）で薄く、役割の字が名前の 45%（1920×1080 で 42px）で名前より強かった
    const css = read(CSS_PATH);
    expect(foundBody(rulesOf(css, ".timer-display-crown"), ".timer-display-crown")).toMatch(/fill:\s*var\(--gold-deep\);/);
    expect(foundBody(rulesOf(css, ".timer-display-person"), ".timer-display-person")).toMatch(/--lf:\s*max\(0\.75rem,\s*0\.33\s*\*\s*var\(--bl\)\);/);
  });

  it("Given 強制カラー / When 規則を読む / Then 札の輪郭線（outline）を出す（影で描いた縁は消える）", () => {
    // 実画面（#768 のレビュー）: forced-colors: active で、inset の影だけの札の縁が消えた
    const block = /@media\s*\(\s*forced-colors:\s*active\s*\)\s*\{([\s\S]*?)\n\}/.exec(read(CSS_PATH));
    expect(block, "forced-colors の規則が無い").not.toBeNull();
    expect(foundBody(rulesOf(block![1]!, ".timer-display-card"), "forced-colors の .timer-display-card")).toMatch(/outline:\s*\d+px\s+solid/);
  });

  it("Given 数字の上の 1 行 / When 規則を読む / Then 字が無くても 1 行ぶんの高さを持つ（急ぎ・交代待ちで字が出入りしても数字が動かない）", () => {
    expect(foundBody(rulesOf(read(CSS_PATH), ".timer-display-overlabel"), ".timer-display-overlabel")).toMatch(/min-block-size:\s*1\.3em;/);
  });
});
