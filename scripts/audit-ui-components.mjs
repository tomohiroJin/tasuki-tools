#!/usr/bin/env node
/**
 * 部品層の写しと規則を見る検査（#320・設計正本 §5・`docs/adr/0022` 決定 6）。
 *
 * ## 何を見るか
 *
 *   0. **走査対象の健全性**（`docs/adr/0014` 決定 1・8）: web アプリの宣言（{@link WEB_APPS}）と
 *      `vite.config.ts` の実在から導いた実体を照合する。スタイルのファイルは `apps/*` と `packages/*` の
 *      追跡下から導出し、`.css` 以外の拡張子があれば落とす。アプリごと・部品層の件数が 0 なら落とす
 *   1. **画面の CSS**（トークン層と部品層を除く全部。要素層を含む）:
 *      - 入力欄の型（`select` / `input` / `textarea` / `option`）か `::picker(` を含むセレクタの規則は落とす
 *      - 部品の入力欄（`.ui-input` / `.ui-select`）に字の大きさを書いたら落とす（16px の下限）
 *      - 生の色（`#…`・`rgb()` などの関数・名前の色）を値に書いた宣言は落とす。`@keyframes` の段も見る（設計正本 D10 の 3）
 *      - `@media` の幅の境目は `40rem` / `64rem` / `90rem` だけ。演算子は `width >=`（下限）と `width <`（上限）だけ
 *        （左に置く下限 `40rem <= width` は許す）。`.page` のセレクタ（#316 D2 で消した要素層の器）は落とす
 *      - いずれも直前の `/* ui-exempt: 理由 *\/` で外せる。理由が空・何も免除していない申告は落とす
 *   2. **部品の CSS**（`packages/ui/src/components/`）: セレクタは `.ui-` のクラスから始める・入れ子と
 *      `@scope` / `@layer` を使わない・`::picker(` を一覧に同居させない・`outline` は選択肢だけ・
 *      つまみ（`--*`）を宣言しない・生の色を書かない・`@import` は同じディレクトリの部品ファイルだけ許す
 *      （`../elements/index.css` のような他層への `@import` は落とす）・`@media` の幅の境目は段だけ。**申告では外せない**
 *   3. **死んだ部品**: 部品の CSS に定義した `.ui-*` を、2 つ以上のアプリの `src` 配下の `.tsx` が使う
 *   4. **要素層の `.page`**: 各アプリの TSX の `className` に裸の `page` を書いたら落とす
 *   5. **見本の網羅**（#558）: `packages/ui/gallery.html` の class 属性に、部品の CSS に定義した `.ui-*`
 *      （修飾 `--x` を含む全部）が現れるか。トークン層に宣言した `--*` の名前が本文に現れるか。見本の style 属性に
 *      生の色が無いか。名前の列挙は持たず、CSS から導く（足した部品・トークンを見本に載せ忘れたら落ちる）。
 *      見本に載せないものの除外は {@link GALLERY_EXEMPT} に理由つきで置く（今は空）
 *
 * ## 何を見ていないか —— 「足りる」とは言わない
 *
 * - **クラス名で書いた写し**（`.hub-input` の形・帯・一言・パネルなど）。CSS だけからは、そのクラスを
 *   どの要素に当てるか分からない。レビューと `packages/ui/README.md` が担う（ADR 0022 決定 6）
 * - `index.html` の `<style>` と `style` 属性、TSX の `style={{}}`（設計正本 D8 の残る穴）
 * - 属性だけのセレクタ（`[type='text']`）。型を名指ししない書き方は、画面の CSS では見逃す
 * - **属性セレクタで部品を名指しする書き方**（`[class~=ui-input] { font-size: … }`）は D10 の 2 を素通りする
 *   （{@link screenRuleViolations} の `onPart` はクラス選択子だけを見る）
 * - **部品を名指ししないセレクタでの字の大きさの上書き**（画面のクラス `.hub-invite { … }`・
 *   `.hub-field > * { … }`・`@scope (.ui-input) { :scope { … } }` など）は D10 の 2 を素通りする
 *   （`onPart` は解決済みセレクタに `.ui-input` / `.ui-select` のクラスが現れる規則しか見ず、
 *   {@link scopeTouchOf} も `@scope` の引数を入力欄の「型」でしか照合しない）。計算後の値を
 *   E2E（`expectFieldsAtLeast16px`）が測る
 * - `url()` の中の色（SVG のデータ URI に埋め込んだ生の色）は {@link findRawColors} が `url(...)` を丸ごと消すので見ない
 * - 旧来のシステムの色（`ActiveBorder` 等）は {@link findRawColors} の辞書（{@link NAMED_COLORS}）に無い
 * - 規則の外にある宣言（`@font-face` / `@page` の記述子）の生の色は見ない（画面の CSS にはいま無い）
 * - `@property` の記述子（`syntax` の `<color>` など）・`@import … layer(…)` は見ていない
 * - `clsx("page")` のような関数の引数に書いた `page`。{@link legacyPageClassUses} は三項演算子
 *   （`className={a ? "page" : "x"}`）と入れ子のテンプレート文字列（`` {`${`page`}`} ``）も見ない
 * - 属性セレクタで書いた `.page`（`[class~=page]`）。逆に疑似クラスの引数の `.page`（`.a:not(.page)`）は
 *   当てる要素が `.page` でなくても落とす（安全側 —— 見逃すより過検出を選ぶ）
 * - **JS の幅判定**（TSX の `matchMedia(…)`・`innerWidth >= N` など）。README は同じ境目（40rem / 64rem / 90rem）を
 *   求めているが、機械では見ない。レビューが担う
 * - CSS の規則の外のメディアクエリ（`index.html` の `<link media="…">`・`@import "x.css" (max-width: …)`）。
 *   見るのは `@media` の at 規則だけ
 * - `@container` の境目（部品の内側の並び替えは器の幅で決まるので、段の約束の外）
 * - {@link uiTokensIn} は TSX のコメントやテンプレート文字列の前半に書いた `ui-` も使用として数える（字面だけを見る）
 * - {@link findDeadParts} は `.ts`（`.tsx` ではない）の定数に書いた部品名を使用として数えない。
 *   実際は使われていても死んでいると誤報しうる（安全側 —— 見逃すより過検出を選ぶ）
 *
 * 設計方針: 判定は純粋関数、実 I/O と `process.exitCode` は `main()` の薄い配線だけに置く。
 * **依存は postcss と postcss-selector-parser だけ**（ADR 0022 決定 7。scripts の「追加依存は禁止」の例外）。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postcss from "postcss";
import selectorParser from "postcss-selector-parser";
import { diffTargets, findEmptyScanDimensions, listRepoFiles } from "./lib/scan-targets.mjs";
import { isDirectRun } from "./lib/direct-run.mjs";
import { readToolIds, webPackageOf } from "./lib/tools.mjs";
import { listWebAppDirs } from "./audit-web-sync-boundary.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** web アプリの宣言。道具の画面は道具の一覧（同期サーバーの `tool-id.ts`）から導く。実体（`vite.config.ts` の実在）と全単射で照合する。 */
export const WEB_APPS = ["apps/landing", ...readToolIds(REPO_ROOT).map(webPackageOf)];

/** 部品層。ここは「画面の CSS」から外し、部品の規則で見る。 */
export const COMPONENTS_DIR = "packages/ui/src/components/";
/** トークン層。変数と `@font-face` だけなので、どちらの規則でも見ない（stylelint が要素・クラスを禁じている）。 */
const TOKENS_DIR = "packages/ui/src/tokens/";

/** 共有部品のある要素の型。`label` は入れない（要素層の `label` があり、画面ごとの配置で触る）。 */
const FIELD_TYPES = new Set(["select", "input", "textarea", "option"]);
/** 字の大きさを画面に上書きさせない部品のクラス（16px の下限）。 */
const FIELD_PART_CLASSES = new Set(["ui-input", "ui-select"]);

/** `.css` 以外のスタイルの拡張子。Vite はこれらもそのまま扱うので、見えないまま写しが入る。 */
const FOREIGN_STYLE = /\.(pcss|postcss|scss|sass|less|styl|stylus|sss)$/i;

/**
 * 識別子の CSS エスケープを解く。`s\65lect` は `select` と同じ型を選ぶ。
 * postcss-selector-parser が解いた値を返す版もあるので、2 度通しても変わらない形にしてある。
 */
export function unescapeIdent(s) {
  return s.replace(/\\([0-9a-fA-F]{1,6})\s?|\\([^\n])/g, (_, hex, ch) =>
    hex ? String.fromCodePoint(parseInt(hex, 16)) : ch,
  );
}

function parseSelector(selector) {
  return selectorParser().astSync(selector);
}

/**
 * セレクタのどこかに入力欄の型か `::picker(` があるか。
 *
 * **`walk` は擬似クラスの引数の中まで降りる**ので、`:is(select)`・`:where()`・`:not()`・`:has()`・
 * `:global()` を 1 つの仕組みで拾える。型は大文字小文字を区別せず、エスケープを解いて比べる
 * （HTML の型名は大文字小文字を区別しない）。
 */
export function touchesFieldElement(selector) {
  let hit = false;
  parseSelector(selector).walk((node) => {
    if (node.type === "tag" && FIELD_TYPES.has(unescapeIdent(node.value).toLowerCase())) hit = true;
    if (node.type === "pseudo" && node.value.toLowerCase().startsWith("::picker")) hit = true;
  });
  return hit;
}

/** セレクタに現れるクラス名（エスケープを解いたもの）。 */
export function classesOf(selector) {
  const out = new Set();
  parseSelector(selector).walkClasses((c) => out.add(unescapeIdent(c.value)));
  return out;
}

/**
 * 直近の祖先 rule。`@media` 等のアットルールは飾りなので飛ばして辿る（設計正本 D10 の 1）。
 * 祖先が rule を挟まずに root へ着けば `null`（`&` を解決する相手が無い＝トップレベル）。
 */
function parentRuleOf(node) {
  const p = node.parent;
  if (!p || p.type === "root") return null;
  if (p.type === "rule") return p;
  return parentRuleOf(p);
}

/**
 * rule の解決済みセレクタ一覧。
 *
 * **`&` を祖先の解決済みセレクタへ置換してから判定する**（設計正本 D10 の 1）。`&` を持たない子は
 * 子孫結合（`親 子`）として繋ぐ。祖先が無ければ自分のセレクタそのまま。**親のセレクタが一覧
 * （`a, b { … }`）なら、組み合わせを全部作る**（`.a, .b { & x {} }` は `.a x` と `.b x` の両方）。
 */
function resolvedSelectorsOf(rule) {
  const parent = parentRuleOf(rule);
  if (!parent) return rule.selectors;
  const parentResolved = resolvedSelectorsOf(parent);
  const out = [];
  for (const own of rule.selectors) {
    for (const p of parentResolved) {
      out.push(own.includes("&") ? own.split("&").join(p) : `${p} ${own}`);
    }
  }
  return out;
}

/**
 * 祖先に `@scope` があり、その引数（`(…)` の中身。`to (…)` を含む全部）のどれかが入力欄の型に
 * 当たるか（設計正本 D10 の 1・レビュー指摘）。当たった引数を返す（無ければ `undefined`）。
 *
 * `@scope (select) { :scope { … } }` は `:scope` 自身が `select` を指す。`@scope (.x) to (input) { … }`
 * のような終端の引数も同じ仕組みで見る（終端は範囲を狭める側だが、過小検出より過剰検出を選ぶ）。
 */
function scopeTouchOf(node) {
  let p = node.parent;
  while (p) {
    if (p.type === "atrule" && /^scope$/i.test(p.name)) {
      const args = [...p.params.matchAll(/\(([^()]*)\)/g)].map((m) => m[1]);
      for (const arg of args) {
        try {
          if (touchesFieldElement(arg)) return arg.trim();
        } catch {
          // 解析できない引数（構文が読めない）は無視する。落とすのは検出できた側だけ。
        }
      }
    }
    p = p.parent;
  }
  return undefined;
}

/** 追跡下のスタイルのファイルを、画面の CSS・部品の CSS・`.css` 以外に仕分ける。 */
export function classifyStyleFiles(rels) {
  const screen = [];
  const components = [];
  const foreign = [];
  for (const rel of [...rels].sort()) {
    if (FOREIGN_STYLE.test(rel)) foreign.push(rel);
    else if (!/\.css$/i.test(rel)) continue;
    else if (rel.startsWith(COMPONENTS_DIR)) components.push(rel);
    else if (!rel.startsWith(TOKENS_DIR)) screen.push(rel);
  }
  return { screen, components, foreign };
}

const EXEMPT_RE = /^ui-exempt:([\s\S]*)$/;

/** 規則か `@media` の直前の申告の理由。申告が無ければ `undefined`、理由が空なら `""`。 */
function exemptReasonOf(node) {
  const prev = node.prev();
  if (!prev || prev.type !== "comment") return undefined;
  const m = EXEMPT_RE.exec(prev.text.trim());
  return m ? m[1].trim() : undefined;
}

function where(file, node) {
  return { file, line: node.source?.start?.line ?? 0 };
}

/** `@keyframes` の中の規則か。`from` / `50%` はセレクタではないので、セレクタの解析器へ渡さない。 */
function inKeyframes(rule) {
  return rule.parent?.type === "atrule" && /keyframes$/i.test(rule.parent.name);
}

/**
 * rule 自身の宣言。**別の規則を挟まずにアットルール（`@media` / `@supports` 等）の中にある宣言も、
 * その規則自身の宣言として数える**（fix round 2・重要 1）。子の規則（`rule` 型）は自分自身で
 * 判定するので、そこへは降りない（二重に数えない）。
 */
function ownDeclarationsOf(node) {
  const out = [];
  for (const child of node.nodes ?? []) {
    if (child.type === "decl") out.push(child);
    else if (child.type === "atrule") out.push(...ownDeclarationsOf(child));
  }
  return out;
}

/**
 * 画面の CSS の 1 つの規則が破っている事柄（申告を見る前）。
 *
 * **判定は解決済みセレクタ（{@link resolvedSelectorsOf}）で行う**（設計正本 D10 の 1）。
 * `rule.selectors`（自分自身の綴りだけ）で見ると、`.ui-input { &:focus { font-size: … } }` や
 * `select { &:hover { … } }` のような入れ子が、`&` の中身を子自身が持たないという理由だけで
 * 素通りする（レビュー指摘・重要 1・2）。
 */
function screenRuleViolations(rule) {
  const found = [];
  const resolved = resolvedSelectorsOf(rule);
  const touched = resolved.find(touchesFieldElement);
  const scopeTouch = touched === undefined ? scopeTouchOf(rule) : undefined;
  if (touched !== undefined) {
    found.push(`入力欄の型か ::picker( を含むセレクタで見た目を書いています: ${touched}    ← 部品（.ui-input / .ui-select）を当てるか、直前に /* ui-exempt: 理由 */ を書く`);
  } else if (scopeTouch !== undefined) {
    found.push(`祖先の @scope (${scopeTouch}) が入力欄の型に当たるので、この中の規則も見た目を書いています: ${rule.selector}    ← 部品を当てるか、直前に /* ui-exempt: 理由 */ を書く`);
  }
  const onPart = resolved.some((s) => [...classesOf(s)].some((c) => FIELD_PART_CLASSES.has(c)));
  const setsSize = ownDeclarationsOf(rule).some((n) => /^font(-size)?$/i.test(n.prop));
  if (onPart && setsSize) {
    found.push(`部品の入力欄の字の大きさを上書きしています（16px の下限を崩す）: ${rule.selector}`);
  }
  if (resolved.some((s) => classesOf(s).has("page"))) {
    found.push(`要素層の .page は消しました（#316 D2）: ${rule.selector}    ← 器は .ui-page / .ui-page--prose / .ui-page--wide を使う`);
  }
  return found;
}

/**
 * 画面の CSS の規則が書いた生の色（設計正本 D10 の 3）。宣言ごとに 1 件。
 * **`@keyframes` の段にも当てる** —— セレクタの判定は `from` / `50%` に当てはまらないが、色は破れる。
 */
function rawColorViolations(rule) {
  return ownDeclarationsOf(rule)
    .filter((d) => findRawColors(d.value).length > 0)
    .map((d) => `生の色を書いています: ${d.prop}: ${d.value.replace(/\s+/g, " ")}    ← packages/ui/src/tokens/ のトークンにするか、直前に /* ui-exempt: 理由 */ を書く`);
}

/**
 * トークンと同じ単位・同じ値の直書き（#372）。性質ごとに尺度が違う（余白の `1rem` は `--space-4` だが、角丸に `1rem` の
 * トークンは無い）。**尺度の値はトークン層（`packages/ui/src/tokens/shape.css`）から読む**（写しを持つと、トークンを
 * 変えたときに検査だけが古い値を勧める）。**刻みに無い値・単位の違う値（px ↔ rem）・負の値は対象外** —— 置き換えると
 * 見た目が変わるか（文字の大きさの設定で rem と px は離れる）、書き方が変わる。札の形の `--card-radius` は役割の名前
 * なので尺度に入れない（札でない `10px` の角丸を札の形に縛らない）。
 */
const SHAPE_TOKENS_FILE = "packages/ui/src/tokens/shape.css";

/** `0.5rem`・`.5rem`・`0.50rem`・`0.5REM` を同じ書き方（`0.5rem`）に揃える。長さの単体でなければ null。 */
function canonicalLength(text) {
  const m = /^(\d*\.?\d+)(rem|px)$/i.exec(text.trim());
  return m === null ? null : `${Number(m[1])}${m[2].toLowerCase()}`;
}

/** トークン層の CSS から、性質ごとの尺度（揃えた値 → トークンの名前）を作る。 */
export function tokenScalesFrom(css) {
  const tokens = [];
  postcss.parse(css).walkDecls(/^--/, (d) => tokens.push([d.prop, canonicalLength(d.value)]));
  const pick = (name) => Object.fromEntries(tokens.filter(([n, v]) => name.test(n) && v !== null).map(([n, v]) => [v, n]));
  return [
    { props: /^(?:scroll-)?(?:padding|margin)(?:-[a-z]+)*$|^(?:row-|column-)?gap$/i, values: pick(/^--space-\d+$/) },
    { props: /^border(?:-[a-z]+)*-radius$/i, values: pick(/^--radius-[a-z]+$/) },
    { props: /^(?:(?:min-|max-)?(?:width|height|inline-size|block-size)|inset(?:-[a-z]+)*)$/i, values: pick(/^--tap-target$/) },
  ];
}

const TOKEN_SCALES = tokenScalesFrom(fs.readFileSync(path.join(REPO_ROOT, SHAPE_TOKENS_FILE), "utf8"));

/** 宣言の値に現れる、トークンと同じ値の直書き（負の値・数の途中は拾わない）。 */
function tokenLiteralsIn(prop, value) {
  const scale = TOKEN_SCALES.find((s) => s.props.test(prop));
  if (scale === undefined) return [];
  return [...value.matchAll(/(?<![\w.-])(\d*\.?\d+(?:rem|px))(?![\w.])/gi)]
    .map((m) => [m[1], canonicalLength(m[1])])
    .filter(([, v]) => Object.hasOwn(scale.values, v))
    .map(([raw, v]) => `${raw} → var(${scale.values[v]})`);
}

function tokenLiteralViolations(rule, hint = "トークンにするか、直前に /* ui-exempt: 理由 */ を書く") {
  return ownDeclarationsOf(rule).flatMap((d) => {
    const found = tokenLiteralsIn(d.prop, d.value);
    return found.length === 0
      ? []
      : [`トークンと同じ値を直書きしています: ${d.prop}: ${d.value.replace(/\s+/g, " ")}（${found.join("・")}）    ← ${hint}（#372）`];
  });
}

export function checkScreenCss(file, css) {
  const root = postcss.parse(css, { from: file });
  const problems = [];
  const usedExempts = new Set();
  // 規則にも @media にも同じ申告の作法を当てる（直前の /* ui-exempt: 理由 */ が 1 つだけを免除する）。
  const reportWithExempt = (node, violations) => {
    if (violations.length === 0) return;
    const reason = exemptReasonOf(node);
    if (reason === undefined || reason === "") {
      for (const message of violations) problems.push({ ...where(file, node), message });
    }
    if (reason !== undefined) usedExempts.add(node.prev());
    if (reason === "") problems.push({ ...where(file, node), message: "ui-exempt: の理由が空です" });
  };
  root.walkRules((rule) => {
    reportWithExempt(rule, inKeyframes(rule)
      ? [...rawColorViolations(rule), ...tokenLiteralViolations(rule)]
      : [...screenRuleViolations(rule), ...rawColorViolations(rule), ...tokenLiteralViolations(rule)]);
  });
  root.walkAtRules(/^media$/i, (at) => reportWithExempt(at, mediaWidthViolations(at.params)));
  root.walkComments((comment) => {
    if (!EXEMPT_RE.test(comment.text.trim()) || usedExempts.has(comment)) return;
    problems.push({ ...where(file, comment), message: "何も免除していない ui-exempt: です    ← 直したなら消す" });
  });
  return problems;
}

/**
 * CSS の名前の色（CSS Color 4 の 148 語）とシステムの色。**生の色を列挙で禁じるのではなく、
 * 色の直書きの綴りを全部拾うための辞書**である。仕様が固定しているので腐らない。
 */
const NAMED_COLORS = new Set(
  `aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood
  cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray
  darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen
  darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue
  firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew
  hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan
  lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray
  lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue
  mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred
  midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid
  palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple
  rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue
  slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white
  whitesmoke yellow yellowgreen
  canvas canvastext linktext visitedtext activetext buttonface buttontext buttonborder field fieldtext highlight
  highlighttext selecteditem selecteditemtext mark marktext graytext accentcolor accentcolortext`
    .split(/\s+/)
    .filter(Boolean),
);

/**
 * 値に含まれる色の直書き。**書いてよいのは `var(--…)`・`transparent`・`currentColor`・`inherit` などと、
 * それらを引数にした `color-mix()` だけ**（設計正本 D10 の 3）。
 *
 * カスタムプロパティの名前（`--gold` など）は色の名前と綴りが重なるので先に消す。**`var()` ごと消しては
 * ならない** —— 第 2 引数に書いた生の色（`var(--a, #fff)`）まで消えてしまう。
 */
export function findRawColors(value) {
  // 先にエスケープを解く（`wh\69te` → `white`・`r\67 b(…)` → `rgb(…)`）。エスケープの綴りのまま
  // 文字列やカスタムプロパティ名を取り除くと、解けば現れる生の色を見落とす。
  const v = unescapeIdent(value)
    .replace(/"[^"]*"|'[^']*'/g, " ")
    .replace(/url\([^)]*\)/gi, " ")
    .replace(/--[A-Za-z0-9_-]+/g, " ");
  const found = [];
  for (const m of v.matchAll(/#[0-9a-f]{3,8}(?![0-9a-z_-])/gi)) found.push(m[0]);
  for (const m of v.matchAll(/(?<![\w-])(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\s*\(/gi)) found.push(`${m[1]}(`);
  // 直後が `(` の語は関数呼び出し（`tan(45deg)` の `tan` など）なので、名前の色として誤認しない。
  for (const m of v.matchAll(/(?<![\w-])[a-z]+(?![\w-])(?!\s*\()/gi)) {
    if (NAMED_COLORS.has(m[0].toLowerCase())) found.push(m[0]);
  }
  return found;
}

/** 画面の幅の段の境目（rem）。#316・ADR 0025 決定 1。CSS のカスタムプロパティはメディアクエリに使えないので、値を直書きして検査で守る。 */
export const BREAKPOINTS_REM = new Set([40, 64, 90]);

/** 幅の旧構文（`min-width` / `max-width` / `device-width` 系）。高さ（`min-height`）は見ない。 */
const LEGACY_WIDTH = /(?:^|[^\w-])(?:min-|max-|(?:min-|max-)?device-)width\b/;
/** 幅の条件（範囲構文の `width` を含む）。 */
const ANY_WIDTH = /(?:^|[^\w-])(?:min-|max-)?(?:device-)?width\b/;

/** 括弧の深さを数え、深さ 0 から開いた最外の括弧の中身を順に返す。 */
function topLevelGroups(text) {
  const out = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "(") {
      if (depth === 0) start = i + 1;
      depth++;
    } else if (text[i] === ")" && depth > 0) {
      depth--;
      if (depth === 0) out.push(text.slice(start, i));
    }
  }
  return out;
}

/**
 * `@media` の条件のうち、幅の段の約束を破っている箇所（#316 D1）。空なら守っている。
 *
 * **括弧ごとに見る。** `(width >= 40rem) and (width < 48rem)` は後ろ側だけが外れている。
 * 括弧は 1 文字ずつ深さを数えて最外のものを取り出す（正規表現は入れ子の段数に限りがあり、
 * `calc((40rem))` のような二重括弧を素通りさせた）。中身がさらに括弧で始まる条件の入れ子
 * （`not ((width < 48rem))`・`((a) or (b))`）は、その中身へ再帰する。
 * 旧構文は**値が段でも落とす**（書き方を 1 つにして、目で突き合わせられるようにする）。
 */
export function mediaWidthViolations(params) {
  const out = [];
  for (const feature of topLevelGroups(params)) {
    if (feature.trim().startsWith("(")) {
      out.push(...mediaWidthViolations(feature));
      continue;
    }
    const f = feature.toLowerCase();
    if (!ANY_WIDTH.test(f)) continue;
    if (LEGACY_WIDTH.test(f)) {
      out.push(`幅の旧構文です: (${feature.trim()})    ← (width >= 40rem) の形で書く`);
      continue;
    }
    if (/(?:calc|var|env|min|max|clamp)\(/.test(f)) {
      out.push(`境目を計算しています: (${feature.trim()})    ← 40rem / 64rem / 90rem を直書きする`);
      continue;
    }
    for (const [len, num, unit] of f.matchAll(/(-?\d*\.?\d+)([a-z%]*)/g)) {
      if (unit !== "rem" || !BREAKPOINTS_REM.has(Number(num))) {
        out.push(`幅の段の境目ではありません: ${len}    ← 40rem / 64rem / 90rem のどれか（ADR 0025 決定 1）`);
      }
    }
    if (!widthOperatorsAllowed(f)) {
      out.push(
        `範囲構文は width >= と width < だけです: (${feature.trim()})    ← 境目ちょうどの扱いを 1 つにする（左に置く下限は 40rem <= width）`,
      );
    }
  }
  return out;
}

/**
 * 幅の条件の演算子が「下限は `>=`・上限は `<`」だけか（最終レビュー F4）。
 * `width` の右に置けるのは `>=`（下限）と `<`（上限）、左に置けるのは `<=`（`40rem <= width` は下限）だけ。
 * `(width: 40rem)` は 1 点にしか効かず、`<=` / `>` を混ぜると境目ちょうどで両方の段が効くか、どちらも効かない。
 * 演算子の無い `(width)` は真偽の形で、境目を持たないので通す。
 */
function widthOperatorsAllowed(f) {
  const right = f.match(/\bwidth\s*(>=|<=|>|<|=|:)/);
  const left = f.match(/(>=|<=|>|<|=)\s*width\b/);
  if (right && right[1] !== ">=" && right[1] !== "<") return false;
  if (left && left[1] !== "<=") return false;
  return true;
}

/**
 * TSX の `className` に書いた裸の `page`（#316 D2 で消した要素層の器）。
 * 返すのは `{ value, line }` の一覧（`line` は 1 始まり。`file:line` で報告するため）。
 * 見るのは文字列・波括弧の文字列・テンプレート文字列の 3 形。`clsx("page")` のような関数の引数は見ない。
 */
export function legacyPageClassUses(text) {
  const out = [];
  const re = /className\s*=\s*(?:"([^"]*)"|'([^']*)'|\{\s*"([^"]*)"\s*\}|\{\s*`([^`]*)`\s*\})/g;
  for (const m of text.matchAll(re)) {
    const value = m[1] ?? m[2] ?? m[3] ?? m[4];
    if (value.split(/\s+/).includes("page")) {
      const line = text.slice(0, m.index).split("\n").length;
      out.push({ value, line });
    }
  }
  return out;
}

/** セレクタの先頭の複合セレクタ（最初の結合子の手前まで）に `.ui-` のクラスがあるか。 */
function firstCompoundHasPart(selector) {
  const [sel] = parseSelector(selector).nodes;
  for (const node of sel.nodes) {
    if (node.type === "combinator") return false;
    if (node.type === "class" && unescapeIdent(node.value).startsWith("ui-")) return true;
  }
  return false;
}

/** セレクタの最後の複合セレクタに `option` の型があるか。 */
function lastCompoundIsOption(selector) {
  const [sel] = parseSelector(selector).nodes;
  let isOption = false;
  for (const node of sel.nodes) {
    if (node.type === "combinator") isOption = false;
    if (node.type === "tag" && unescapeIdent(node.value).toLowerCase() === "option") isOption = true;
  }
  return isOption;
}

/**
 * セレクタの `::picker(` が、結合子を挟まず同じ複合セレクタに `.ui-select` のクラスを持たずに
 * 現れているか（fix round 1 Important 2・D11-1 後段）。`.ui-input::picker(select)` や
 * `.ui-a ::picker(select)` は他の部品・祖先セレクタへ化けるので落とす。`.ui-select::picker(select)`
 * だけを許す。
 */
function pickerWithoutUiSelectHost(selector) {
  const [sel] = parseSelector(selector).nodes;
  let compoundHasUiSelect = false;
  for (const node of sel.nodes) {
    if (node.type === "combinator") {
      compoundHasUiSelect = false;
      continue;
    }
    if (node.type === "class" && unescapeIdent(node.value) === "ui-select") compoundHasUiSelect = true;
    if (node.type === "pseudo" && node.value.toLowerCase().startsWith("::picker") && !compoundHasUiSelect) return true;
  }
  return false;
}

/**
 * `outline` / `all` の宣言を、選択肢の `outline: none` だけ許す例外（fix round 1 Important 3）。
 * **性質が `outline` に完全一致・値が `none`・規則の全セレクタが `.ui-select` を含み最後の複合が
 * `option`** のときだけ例外にする。`outline-offset` や `all` はこの例外に入らない
 * （`all: unset` は outline のリセットを迂回できるので、外側の呼び出し側で対象にする）。
 */
function isOptionOutlineNoneException(prop, value, rule) {
  if (prop.toLowerCase() !== "outline") return false;
  if (value.trim().toLowerCase() !== "none") return false;
  return rule.selectors.every((s) => classesOf(s).has("ui-select") && lastCompoundIsOption(s));
}

/**
 * rule 自身の宣言（{@link ownDeclarationsOf}）を見る。**`@keyframes` の中でも呼ぶ**
 * （fix round 1 Important 1）——セレクタの判定（先頭のクラス・::picker の宿主）はキーフレームの
 * セレクタ（`from` / `50%`）には当てはまらないが、宣言（つまみ・outline・生の色）はここでも破れる。
 */
function checkDeclarations(rule, report) {
  for (const d of ownDeclarationsOf(rule)) {
    if (d.prop.startsWith("--")) report(d, `部品の中でつまみを宣言しない（画面の上書きが継承に負ける）: ${d.prop}`);
    const isOutlineOrAll = /^outline/i.test(d.prop) || d.prop.toLowerCase() === "all";
    if (isOutlineOrAll && !isOptionOutlineNoneException(d.prop, d.value, rule)) {
      report(d, `部品に outline / all を書かない（要素層のリングを打ち消す・迂回する。選択肢の outline: none だけ許す）: ${rule.selector} ${d.prop}: ${d.value}`);
    }
    const raw = findRawColors(d.value);
    if (raw.length > 0) report(d, `生の色を書かない（トークンを使う）: ${d.prop}: ${d.value}`);
  }
}

/** `@import` の引数から相対パスを取り出す。`url(...)` に包んだ形・生の文字列のどちらも見る。 */
function importTargetOf(params) {
  const m = /^\s*(?:url\(\s*)?['"]([^'"]+)['"]\s*\)?/i.exec(params);
  return m ? m[1] : undefined;
}

/**
 * 部品の CSS の `@import` が同じディレクトリのファイルだけを指しているか（fix round 3・重要 8）。
 * `./field.css` のような同じ階層の相対パスだけを許す。`../elements/index.css`（上の階層）・
 * `./sub/x.css`（下の階層）・`@tasuki/ui/…`（裸の指定子）は、部品層のつもりの読み込みへ
 * 要素層などの見た目が紛れ込む経路になるので落とす。
 */
export function isSameDirComponentImport(target) {
  if (typeof target !== "string" || !target.startsWith("./")) return false;
  const rest = target.slice(2);
  return rest.length > 0 && !rest.includes("/") && !rest.startsWith(".");
}

/** 部品の CSS を見る。返り値が空なら違反なし。**申告（ui-exempt）は部品の CSS では効かない。** */
export function checkComponentCss(file, css) {
  const root = postcss.parse(css, { from: file });
  const problems = [];
  const report = (node, message) => problems.push({ ...where(file, node), message });
  root.walkAtRules((at) => {
    if (/^(scope|layer)$/i.test(at.name)) report(at, `@${at.name} を使わない（設計正本 D5・D11）`);
    if (/^media$/i.test(at.name)) {
      for (const message of mediaWidthViolations(at.params)) report(at, message);
    }
    if (/^import$/i.test(at.name)) {
      const target = importTargetOf(at.params);
      if (!isSameDirComponentImport(target)) {
        report(at, `部品の CSS の @import は同じディレクトリの部品ファイルだけを許します（それ以外は要素層などが紛れ込む経路になる）: ${at.params}`);
      }
    }
  });
  const reportTokenLiterals = (rule) => {
    for (const message of tokenLiteralViolations(rule, "トークンにする（部品の CSS は申告で外せない）")) report(rule, message);
  };
  root.walkRules((rule) => {
    if (inKeyframes(rule)) {
      checkDeclarations(rule, report);
      reportTokenLiterals(rule);
      return;
    }
    if (rule.parent?.type === "rule") {
      report(rule, `入れ子にしない（セレクタの先頭を検査できない）: ${rule.selector}`);
      return;
    }
    for (const s of rule.selectors) {
      if (!firstCompoundHasPart(s)) report(rule, `セレクタの先頭が .ui- のクラスではありません（全アプリへ漏れる）: ${s}`);
      if (pickerWithoutUiSelectHost(s)) report(rule, `::picker( は同じ複合セレクタで .ui-select に続く形でだけ許す（他の部品や祖先へ化ける）: ${s}`);
    }
    if (rule.selectors.length > 1 && rule.selectors.some((s) => /::picker\(/i.test(s))) {
      report(rule, `::picker( を含むセレクタを一覧に同居させない（知らないブラウザが規則ごと捨てる）: ${rule.selector}`);
    }
    checkDeclarations(rule, report);
    reportTokenLiterals(rule);
  });
  return problems;
}

/** 部品の CSS に定義した `.ui-` のクラス。 */
export function definedPartClasses(css) {
  const out = new Set();
  postcss.parse(css).walkRules((rule) => {
    if (inKeyframes(rule)) return;
    for (const s of rule.selectors) for (const c of classesOf(s)) if (c.startsWith("ui-")) out.add(c);
  });
  return out;
}

/**
 * TSX の本文に現れる `ui-` で始まる語。`x-ui-input` のような語の途中は拾わない。
 * **末尾にも境界を付ける**（fix round 1 Minor 6）——`ui-inputX`・`ui-banner__title`・`ui-a_b` は、
 * 境界が無いと先頭部分（`ui-input`・`ui-banner`・`ui-a`）だけを部品の使用として誤って数える。
 * 境界は「英数・`_`・`-` 以外、または終端」。
 */
export function uiTokensIn(text) {
  return new Set(
    [...text.matchAll(/(?<![\w-])ui-[a-z0-9]+(?:-{1,2}[a-z0-9]+)*(?![A-Za-z0-9_-])/g)].map((m) => m[0]),
  );
}

/**
 * 部品を描く React の共有の入口と、そこから出す部品（#371）。描画をここへ寄せると、部品のクラスの字面は
 * アプリから消えてパッケージにしか無くなる。**その部品を値として取り込むアプリ**の使用として数える
 * （{@link withSharedEntryUsage}）。入口に依存しているだけのアプリ・同じ入口の別のもの（引き出しのフック）だけを
 * 取り込むアプリ・型だけを取り込むアプリには数えない —— 数えると、1 つのアプリしか描いていない部品を
 * 「2 つ以上が使う」と取り違える。部品の名前は入口をまたいで一意にする。
 *
 * 見るのはアプリの `.tsx` の取り込みだけ（アプリの部品の使用を `.tsx` の字面で数えるのと同じ範囲）。
 */
export const SHARED_UI_ENTRIES = [
  {
    specifier: "@tasuki/web-kit/reader",
    parts: [{ name: "Markdown", file: "packages/web-kit/src/reader/markdown.tsx" }],
  },
  {
    specifier: "@tasuki/web-kit/room",
    parts: [
      { name: "CutIn", file: "packages/web-kit/src/room/cut-in.tsx" },
      { name: "ConnectionBanner", file: "packages/web-kit/src/room/connection-banner.tsx" },
      { name: "LoadingView", file: "packages/web-kit/src/room/loading-view.tsx" },
      { name: "RoomCallNotice", file: "packages/web-kit/src/room/room-call-notice.tsx" },
      { name: "RoomGoneView", file: "packages/web-kit/src/room/room-gone-view.tsx" },
      { name: "RoomJoiningView", file: "packages/web-kit/src/room/room-joining-view.tsx" },
      { name: "TakeawayPutButton", file: "packages/web-kit/src/room/takeaway-put-button.tsx" },
      { name: "SiteFooter", file: "packages/web-kit/src/room/site-footer.tsx" },
      { name: "useRoomNotePanel", file: "packages/web-kit/src/room/room-note-panel.tsx" },
    ],
  },
  {
    specifier: "@tasuki/invite-ui",
    parts: [{ name: "RoomHeader", file: "packages/invite-ui/src/RoomHeader.tsx" }],
  },
];

/**
 * 本文がその入口から**値として**取り込んでいる名前（`import { A, B as C, type T } from '<specifier>'` なら A・B）。
 * 行の頭の import だけを見る。`import type { … }` と `type` を付けた名前は数えない。
 */
export function importedNames(text, specifier) {
  const escaped = specifier.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  const names = new Set();
  const re = new RegExp(`^[ \\t]*import\\s+(type\\s+)?\\{([^}]*)\\}\\s*from\\s*['"]${escaped}['"]`, "gm");
  for (const m of text.matchAll(re)) {
    if (m[1] !== undefined) continue;
    for (const raw of m[2].split(",")) {
      const item = raw.trim();
      if (item === "" || /^type\s/.test(item)) continue;
      names.add(item.split(/\s+as\s+/)[0].trim());
    }
  }
  return names;
}

/**
 * アプリごとの部品の使用に、取り込んでいる共有の部品の使用を足した表を返す（元の表は書き換えない）。
 *
 * @param usageByApp アプリ → そのアプリの `.tsx` に現れる部品のクラス
 * @param importedByApp アプリ → そのアプリが共有の入口から値として取り込んでいる部品の名前
 * @param usageByPart 共有の部品の名前 → その部品のファイルに現れる部品のクラス
 */
export function withSharedEntryUsage(usageByApp, importedByApp, usageByPart) {
  const merged = new Map();
  for (const [app, used] of usageByApp) {
    const all = new Set(used);
    for (const name of importedByApp.get(app) ?? []) {
      for (const c of usageByPart.get(name) ?? []) all.add(c);
    }
    merged.set(app, all);
  }
  return merged;
}

/** 見本の HTML（#558）。ビルド無しで開く静的な HTML。 */
export const GALLERY_FILE = "packages/ui/gallery.html";
/** 見本の枠の CSS。 */
export const GALLERY_CSS_FILE = "packages/ui/gallery.css";

/**
 * 見本に載せなくてよいものの除外（名前 → 理由）。**最小に保つ**（足すときは、載せられない理由を書く）。
 * 今は 0 件: 部品もトークンも、静的な HTML で見せられている。
 */
export const GALLERY_EXEMPT = new Map();

/**
 * 見本（`gallery.html`）で使ってよい書き方は、この検査が決める（許可リスト）。**外れたら `[見本]` の違反**にする。
 * 走査は「小さな言語」だけを相手にする。取り除くものを足していく作りにはしない（同じ型の穴が 3 回出たため）。
 *
 * 禁じるもの（`<textarea>` は複数行の欄（`.ui-input`）を見せるために許すが、**中身は空**に限る）:
 * - 画面に描かれない中身を持つ要素（{@link GALLERY_FORBIDDEN_ELEMENTS}）。`<title>` は `<head>` の中の 1 つだけ許す
 * - 同じタグの中で同じ属性を 2 回書くこと（ブラウザは先の 1 つしか取らない）
 * - コメント（`<!-- … -->`）と `<!doctype html>` 以外の `<!` と `<?`
 * - 属性値の中の `<`、タグを閉じていない `<`、`<` の直後が英字・`/`・`!`・`?` のどれでもない書き方
 */
/** 閉じタグを持たない要素（開きタグだけで、積みに載せない）。 */
const GALLERY_VOID_ELEMENTS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
export const GALLERY_FORBIDDEN_ELEMENTS = new Set(["template", "noscript", "xmp", "iframe", "script", "style", "object", "embed", "title"]);
/** 中身を読み飛ばす禁止の要素（中身は別の言語で、タグとして数えない）。 */
const GALLERY_RAW_ELEMENTS = new Set(["template", "textarea", "noscript", "xmp", "iframe", "script", "style", "title"]);

/**
 * 見本を 1 回だけ走査して、属性（名前と値）・`<code>` の本文（タグの外の文字列だけ）・違反を返す。
 * 禁止の要素の中身は数えない（違反として落ちるが、数えもしない）。
 */
export function scanGallery(html) {
  const attrs = [];
  const codeTexts = [];
  const violations = [];
  let codeDepth = 0;
  let inHead = false;
  let titles = 0;
  let text = "";
  /** 開いているタグの積み（描かれない状態かどうかを子孫へ伝える）。 */
  const stack = [];
  const hiddenNow = () => stack.length > 0 && stack[stack.length - 1].hidden;
  const flushText = () => {
    if (codeDepth > 0 && text !== "" && !hiddenNow()) codeTexts.push(text);
    text = "";
  };
  let i = 0;
  const n = html.length;
  while (i < n) {
    const lt = html.indexOf("<", i);
    if (lt === -1) {
      text += html.slice(i);
      break;
    }
    text += html.slice(i, lt);
    flushText();
    const rest = html.slice(lt);
    if (rest.startsWith("<!--")) {
      const end = html.indexOf("-->", lt + 4);
      if (end === -1) {
        violations.push("閉じていないコメントです（`<!--` に `-->` が無い）");
        break;
      }
      i = end + 3;
      continue;
    }
    if (/^<!doctype html>/i.test(rest)) {
      i = lt + "<!doctype html>".length;
      continue;
    }
    if (/^<[!?]/.test(rest)) {
      violations.push(`コメントと <!doctype html> 以外の <! と <? は使えません: ${rest.slice(0, 20).replace(/\s+/g, " ")}`);
      const end = html.indexOf(">", lt);
      i = end === -1 ? n : end + 1;
      continue;
    }
    const close = /^<\/([a-zA-Z][^\t\n\f\r />]*)[\t\n\f\r ]*>/.exec(rest);
    if (close) {
      const name = close[1].toLowerCase();
      if (name === "code" && codeDepth > 0) codeDepth--;
      if (name === "head") inHead = false;
      // 閉じタグは、積みの一番上と合っていなければ違反（終了タグの省略も違反。ブラウザの組み直しは真似しない）。
      if (GALLERY_VOID_ELEMENTS.has(name)) violations.push(`</${name}> は閉じタグを持たない要素です`);
      else if (stack.length === 0 || stack[stack.length - 1].name !== name) {
        violations.push(`</${name}> が、開いている要素（${stack.length === 0 ? "なし" : `<${stack[stack.length - 1].name}>`}）と合っていません（終了タグを省かず、入れ子を揃える）`);
      } else stack.pop();
      i = lt + close[0].length;
      continue;
    }
    const open = /^<([a-zA-Z][^\t\n\f\r />]*)/.exec(rest);
    if (!open) {
      violations.push(`<code>&lt;</code> でない < が書かれています（直後が英字・/・!・? のどれでもない）: ${rest.slice(0, 12).replace(/\s+/g, " ")}`);
      i = lt + 1;
      continue;
    }
    const name = open[1].toLowerCase();
    let j = lt + open[0].length;
    const seen = new Set();
    const tagAttrs = [];
    let closed = false;
    let selfClosing = false;
    while (j < n) {
      while (j < n && /[\t\n\f\r /]/.test(html[j])) j++;
      if (html[j] === ">") {
        closed = true;
        selfClosing = html[j - 1] === "/";
        j++;
        break;
      }
      const nm = /^[^\t\n\f\r "'=<>/]+/.exec(html.slice(j));
      if (!nm) {
        violations.push(`<${name}> の属性の書き方が不正です: ${html.slice(j, j + 12).replace(/\s+/g, " ")}`);
        j++;
        continue;
      }
      j += nm[0].length;
      const attrName = nm[0].toLowerCase();
      let value = "";
      let k = j;
      while (k < n && /[\t\n\f\r ]/.test(html[k])) k++;
      if (html[k] === "=") {
        k++;
        while (k < n && /[\t\n\f\r ]/.test(html[k])) k++;
        const q = html[k];
        if (q === '"' || q === "'") {
          const end = html.indexOf(q, k + 1);
          if (end === -1) {
            violations.push(`<${name}> の属性値の引用符が閉じていません`);
            j = n;
            break;
          }
          value = html.slice(k + 1, end);
          j = end + 1;
        } else {
          const um = /^[^\t\n\f\r >]*/.exec(html.slice(k));
          value = um[0];
          j = k + value.length;
        }
        if (value.includes("<")) violations.push(`<${name} ${attrName}> の属性値に < があります`);
      }
      if (seen.has(attrName)) violations.push(`<${name}> で同じ属性 ${attrName} を 2 回書いています（ブラウザは先の 1 つしか取りません）`);
      else {
        seen.add(attrName);
        tagAttrs.push({ name: attrName, value });
      }
    }
    if (!closed) violations.push(`<${name} が閉じていません`);
    // ブラウザが区切りとして扱うのは ASCII の空白だけ。全角スペース・NBSP などはタグの中に置かせない。
    if (/[^\S\t\n\f\r ]/.test(html.slice(lt, j))) violations.push(`<${name}> の中に ASCII 以外の空白があります（ブラウザは区切りとして扱わない）`);
    i = j;
    if (GALLERY_FORBIDDEN_ELEMENTS.has(name)) {
      let ok = false;
      if (name === "title") {
        titles++;
        ok = inHead && titles === 1;
      }
      if (!ok) violations.push(`<${name}> は見本で使えません（画面に描かれない中身を持つ。見本は小さな書き方だけにする）`);
    } else {
      const parent = stack[stack.length - 1];
      const has = (a) => tagAttrs.some((t) => t.name === a);
      const style = tagAttrs.find((t) => t.name === "style")?.value ?? "";
      const hidden =
        (parent?.hidden ?? false) ||
        (parent?.closedDetails === true && name !== "summary") ||
        has("hidden") ||
        (name === "dialog" && !has("open")) ||
        /(?:^|;)[\t\n\f\r ]*display[\t\n\f\r ]*:[\t\n\f\r ]*none\b/i.test(style);
      for (const a of tagAttrs) attrs.push({ ...a, rendered: !hidden });
      // 生の要素（textarea）は、閉じタグごと読み飛ばして消費するので、積まない
      // 外来要素（svg とその子孫）の自己閉じ `/>` は、HTML でも閉じたものとして扱われる（積まない）。HTML の要素の `/>` は無視される
      const foreignSelfClosed = selfClosing && (name === "svg" || stack.some((e) => e.name === "svg"));
      if (!foreignSelfClosed && !GALLERY_VOID_ELEMENTS.has(name) && !GALLERY_RAW_ELEMENTS.has(name)) stack.push({ name, hidden, closedDetails: name === "details" && !has("open") });
      if (name === "head") inHead = true;
      if (name === "code") codeDepth++;
    }
    if (GALLERY_RAW_ELEMENTS.has(name)) {
      const m = new RegExp(`</${name}[\\t\\n\\f\\r ]*>`, "i").exec(html.slice(i));
      if (!m) {
        violations.push(`<${name}> の閉じタグがありません`);
        break;
      }
      if (name === "textarea" && m.index !== 0) violations.push("<textarea> の中身は空にします（中身は画面の文字で、別の言語）");
      i += m.index + m[0].length;
    }
  }
  flushText();
  if (stack.length > 0) violations.push(`閉じていない要素があります: ${stack.map((e) => `<${e.name}>`).join(" ")}`);
  return { attrs, codeTexts, violations };
}

/** 見本の違反（使ってよい書き方の外れ）。 */
export function galleryViolations(html) {
  return scanGallery(html).violations;
}

/** 見本の class 属性に現れるクラス名（属性名がちょうど `class` のものだけ。`data-class` は数えない）。 */
export function galleryClassNames(html) {
  const out = new Set();
  for (const a of scanGallery(html).attrs) {
    // 描かれない状態（hidden・open の無い dialog / details・display:none）の要素とその子孫は、載っているとは数えない。
    if (a.rendered && a.name === "class") for (const c of a.value.split(/[\t\n\f\r ]+/)) if (c !== "") out.add(c);
  }
  return out;
}

const TOKEN_NAME = /(?<![\w-])--[a-z0-9]+(?:-[a-z0-9]+)*(?![\w-])/gi;

/**
 * 見本に並べたトークンの名前。**数える場所は 2 つだけ**: `<code>` の本文（名前の札）と、style 属性の `var(--…)`（実際に使った所）。
 * コメント・`title` 属性・説明文・部品の修飾（`ui-button--danger` の `--danger`）は数えない。
 */
export function galleryTokenNames(html) {
  const { codeTexts } = scanGallery(html);
  const out = new Set();
  for (const t of codeTexts) for (const m of t.matchAll(TOKEN_NAME)) out.add(m[0]);
  for (const v of scanGallery(html).attrs.filter((a) => a.rendered && a.name === "style").map((a) => a.value)) for (const m of v.matchAll(/var\(\s*(--[a-z0-9-]+)/gi)) out.add(m[1]);
  return out;
}

/** 見本の枠の CSS（`gallery.css`）に書いた `.ui-` のクラスのセレクタ。枠は `g-` のクラスだけで書く約束。 */
export function galleryCssUiSelectors(css) {
  const out = [];
  postcss.parse(css).walkRules((rule) => {
    if (inKeyframes(rule)) return;
    for (const sel of rule.selectors) if ([...classesOf(sel)].some((c) => c.startsWith("ui-"))) out.push(sel);
  });
  return out;
}

/** トークン層の CSS が宣言したカスタムプロパティ（`--` で始まる名前）。 */
export function declaredTokens(css) {
  const out = new Set();
  postcss.parse(css).walkDecls(/^--/, (d) => out.add(d.prop));
  return out;
}

/** 見本の style 属性の値（生の色の検査に使う）。 */
export function galleryStyleValues(html) {
  return scanGallery(html).attrs.filter((a) => a.name === "style").map((a) => a.value);
}

/** 見本に載っていない部品のクラスとトークン、見本の生の色（#558）。 */
export function findGalleryGaps({ html, parts, tokens, exempt = GALLERY_EXEMPT }) {
  const classes = galleryClassNames(html);
  const missingParts = [...parts].filter((c) => !classes.has(c) && !exempt.has(c)).sort();
  const placed = galleryTokenNames(html);
  const missingTokens = [...tokens].filter((t) => !placed.has(t) && !exempt.has(t)).sort();
  const rawColors = galleryStyleValues(html).flatMap((v) => findRawColors(v));
  return { missingParts, missingTokens, rawColors, violations: galleryViolations(html) };
}

/** 2 つ以上のアプリが使っていない部品のクラス（ADR 0022 決定 2・#280 の死んだ CSS の経緯）。 */
export function findDeadParts(defined, usageByApp) {
  const users = (c) => [...usageByApp.values()].filter((s) => s.has(c)).length;
  return [...defined].filter((c) => users(c) < 2).sort();
}

/**
 * 追跡下（と未追跡かつ gitignore 対象外）のスタイルのファイル。`**` は使わない（`*` が `/` を跨ぐ）。
 *
 * pathspec に `:(icase)` を付け、大文字の拡張子（`c.SCSS` など）も列挙に乗せる
 * （`listRepoFiles` は pathspec をそのまま `git ls-files` へ渡すので、ここで付けるだけで効く）。
 */
function listStyleFiles() {
  const exts = ["css", "pcss", "postcss", "scss", "sass", "less", "styl", "stylus", "sss"];
  return listRepoFiles(
    REPO_ROOT,
    ["apps", "packages"].flatMap((dir) => exts.map((ext) => `:(icase)${dir}/*.${ext}`)),
  );
}

function readExisting(rels, problems) {
  const out = [];
  for (const rel of rels) {
    const abs = path.join(REPO_ROOT, rel);
    if (!fs.existsSync(abs)) {
      problems.push(`[走査対象の実体] ${rel} が見つかりません（git の追跡下だが作業ツリーに無い）    ← 復元するか git rm する`);
      continue;
    }
    out.push({ rel, text: fs.readFileSync(abs, "utf8") });
  }
  return out;
}

function parseOrReport(fn, file, text, problems) {
  try {
    return fn(file, text);
  } catch (e) {
    // 読めないファイルを飛ばすと、そこに書いた写しは永久に見えない。落とす。
    problems.push(`[構文] ${file} を解析できません: ${e.message}`);
    return [];
  }
}

function main() {
  const problems = [];
  const volume = [];

  const drift = diffTargets(WEB_APPS, listWebAppDirs());
  for (const m of drift.missing) problems.push(`[宣言と実体のずれ] 宣言した web アプリが見つかりません: ${m}`);
  for (const u of drift.unexpected) problems.push(`[宣言と実体のずれ] 実在する web アプリが WEB_APPS に宣言されていません: ${u}`);

  const { screen, components, foreign } = classifyStyleFiles(listStyleFiles());
  for (const f of foreign) problems.push(`[拡張子] ${f} は .css ではありません。この検査が読めないので .css にする`);

  const screenFiles = readExisting(screen, problems);
  for (const app of WEB_APPS) {
    volume.push({ label: `${app} の CSS`, count: screenFiles.filter((f) => f.rel.startsWith(`${app}/`)).length });
  }
  volume.push({ label: "packages の画面の CSS", count: screenFiles.filter((f) => f.rel.startsWith("packages/")).length });

  for (const f of screenFiles) {
    for (const p of parseOrReport(checkScreenCss, f.rel, f.text, problems)) {
      problems.push(`[画面の CSS] ${p.file}:${p.line} ${p.message}`);
    }
  }

  // 部品の CSS。index.css（まとめ読み）も走査するので、0 件なら部品層が消えている。
  const componentFiles = readExisting(components, problems);
  volume.push({ label: "部品の CSS", count: componentFiles.length });
  const defined = new Set();
  for (const f of componentFiles) {
    for (const p of parseOrReport(checkComponentCss, f.rel, f.text, problems)) {
      problems.push(`[部品の CSS] ${p.file}:${p.line} ${p.message}`);
    }
    for (const c of parseOrReport((_, t) => [...definedPartClasses(t)], f.rel, f.text, problems)) defined.add(c);
  }

  // 死んだ部品。各アプリの src 配下の .tsx に現れる ui- の語を数える。
  // 部品を描く共有の部品（#371）は、そのファイルに現れる語を、その部品を取り込むアプリの使用として足す。
  const usageByPart = new Map();
  for (const { specifier, parts } of SHARED_UI_ENTRIES) {
    const files = readExisting(listRepoFiles(REPO_ROOT, parts.map((p) => p.file)), problems);
    volume.push({ label: `${specifier} の部品`, count: files.length });
    for (const { name, file } of parts) {
      const f = files.find((x) => x.rel === file);
      if (f === undefined) problems.push(`[共有の部品] ${file} が見つかりません    ← SHARED_UI_ENTRIES を直す`);
      usageByPart.set(name, new Set(f === undefined ? [] : uiTokensIn(f.text)));
    }
  }
  const importedByApp = new Map();
  const usageByApp = new Map();
  for (const app of WEB_APPS) {
    const tsx = readExisting(listRepoFiles(REPO_ROOT, [`${app}/src/*.tsx`]), problems);
    volume.push({ label: `${app} の TSX`, count: tsx.length });
    for (const f of tsx) {
      for (const { value, line } of legacyPageClassUses(f.text)) {
        problems.push(`[要素層の .page] ${f.rel}:${line} の className="${value}"    ← .ui-page / .ui-page--prose / .ui-page--wide を使う（#316 D2）`);
      }
    }
    usageByApp.set(app, new Set(tsx.flatMap((f) => [...uiTokensIn(f.text)])));
    importedByApp.set(
      app,
      new Set(SHARED_UI_ENTRIES.flatMap((e) => tsx.flatMap((f) => [...importedNames(f.text, e.specifier)]))),
    );
  }
  for (const c of findDeadParts(defined, withSharedEntryUsage(usageByApp, importedByApp, usageByPart))) {
    problems.push(`[死んだ部品] .${c} を使うアプリが 2 つ未満です    ← 2 画面以上に当てるか、部品層から消す（ADR 0022 決定 2）`);
  }

  // 見本の網羅（#558）。
  // 引数で見本の HTML を差し替えられる（自己テストが、漏れのある見本で CLI の配線を確かめる）。
  const galleryAbs = process.argv[2] ? path.resolve(process.argv[2]) : path.join(REPO_ROOT, GALLERY_FILE);
  if (!fs.existsSync(galleryAbs)) {
    problems.push(`[見本] ${GALLERY_FILE} が見つかりません    ← 部品とトークンを並べる見本を置く（#558）`);
  } else {
    const tokenCss = readExisting(listRepoFiles(REPO_ROOT, [`${TOKENS_DIR}*.css`]), problems);
    volume.push({ label: "トークンの CSS", count: tokenCss.length });
    const tokens = new Set(tokenCss.flatMap((f) => [...declaredTokens(f.text)]));
    volume.push({ label: "トークン", count: tokens.size });
    volume.push({ label: "部品のクラス", count: defined.size });
    const gaps = findGalleryGaps({ html: fs.readFileSync(galleryAbs, "utf8"), parts: defined, tokens });
    for (const c of gaps.missingParts) problems.push(`[見本] .${c} が ${GALLERY_FILE} に載っていません    ← 見本に並べる（通常・修飾・状態）`);
    for (const t of gaps.missingTokens) problems.push(`[見本] ${t} が ${GALLERY_FILE} に載っていません    ← 見本に並べる`);
    const galleryCssAbs = process.argv[3] ? path.resolve(process.argv[3]) : path.join(REPO_ROOT, GALLERY_CSS_FILE);
    if (!fs.existsSync(galleryCssAbs)) problems.push(`[見本] ${GALLERY_CSS_FILE} が見つかりません`);
    else {
      for (const sel of galleryCssUiSelectors(fs.readFileSync(galleryCssAbs, "utf8"))) {
        problems.push(`[見本] ${GALLERY_CSS_FILE} が .ui- のセレクタを持っています: ${sel}    ← 枠は g- のクラスだけで書く（部品の値を見本が上書きしない）`);
      }
    }
    for (const v of gaps.violations) problems.push(`[見本] ${GALLERY_FILE} が使ってよい書き方の外です: ${v}`);
    for (const r of gaps.rawColors) problems.push(`[見本] ${GALLERY_FILE} の style 属性に生の色があります: ${r}    ← var(--…) にする`);
  }

  console.log(`[audit-ui-components] 走査対象: ${volume.map((v) => `${v.label} ${v.count} 件`).join(" / ")}`);
  const empty = findEmptyScanDimensions(volume);
  if (empty.length > 0) problems.push(`[走査対象] 走査対象が 0 件です（${empty.join(" / ")}）。検査が空振りしています`);

  if (problems.length > 0) {
    console.error("[audit-ui-components] NG");
    for (const p of problems) console.error(`  - ${p}`);
    process.exitCode = 1;
    return;
  }
  console.log("[audit-ui-components] OK（違反 0 件）");
}

if (isDirectRun(import.meta.url, process.argv[1])) main();
