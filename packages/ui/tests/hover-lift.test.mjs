/**
 * 「自分自身が `:hover` で動く要素」を作らせない（#766）。
 *
 * ## なぜ必要か
 * 手をかざすと持ち上がる要素の `:hover` の規則を、**持ち上がる要素そのもの**に置くと、ポインタが要素の下端のすぐ内側にあるとき、
 * 持ち上げた要素がポインタの下から外れて `:hover` が外れ、戻ると、また乗って持ち上がる、を繰り返して止まらない
 * （WebKit の iPhone で「element not stable」のまま 60 秒。玄関の札・説明ページの札・`.card`・poker のチェンジの札・checkin のやり方の札で、
 * 見つけるたびに 1 か所ずつ直していた）。持ち上げは、**動かない外側の要素の `:hover`**（`.card-slot:hover > .card`・`li:hover .tool-card`）で決める。
 *
 * ## 何を止めるか
 * 次の 2 つを満たす規則。
 * - 選択子の主語（最後の複合選択子）が `:hover` を持つ（`:not(:hover)` は数えない。祖先側の `:hover` は許す）。
 * - 宣言に `transform`・`translate`・`scale`・`rotate` を含む。
 *
 * ## 例外
 * 同じ行（宣言の行か、規則の `{` の行）に `/* hover-lift-exempt: 理由 *\/` を書く。**理由が空なら許さない**（`typography-scale.test.mjs` の `scale-exempt` と同じ作り）。
 *
 * 対象は `packages/ui/src` と各アプリの `src` 配下の CSS 全件。アプリを足しても射程が自動で広がる（許可リストを持たない）。
 *
 * @requirements #766
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = resolve(ROOT, '../..');

/** 動かす性質。`transform-origin`・`-webkit-transform` などは数えない（直前が単語構成文字でも `-` でもないものだけ）。 */
const MOVING = /(?<![\w-])(transform|translate|scale|rotate)\s*:/gi;
/** 規則の中身を読まない at 規則（宣言ではなく、`from`・`to` などの段の並びや定義を持つ）。 */
const OPAQUE_AT = /^@(?:-webkit-)?(?:keyframes|font-face|property|counter-style|font-feature-values|page)\b/i;

/** 検査する CSS の根。部品層と、各アプリの src（apps の直下を読んで見つける）。 */
function cssRoots() {
  const apps = readdirSync(resolve(REPO, 'apps'), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => resolve(REPO, 'apps', d.name, 'src'))
    .filter((p) => existsSync(p));
  return [resolve(ROOT, 'src'), ...apps];
}

/** 根の下の CSS を再帰で拾う（リポジトリの根からの相対パスで返す）。 */
function cssFiles() {
  return cssRoots()
    .flatMap((root) => readdirSync(root, { recursive: true }).map(String).filter((p) => p.endsWith('.css')).map((p) => join(root, p)))
    .map((abs) => relative(REPO, abs))
    .sort();
}

/** コメントの中身を空白に替える（改行と位置は保つ）。引用符の中の `/*` は数えない。 */
function maskComments(css) {
  let out = '';
  for (let i = 0; i < css.length; i += 1) {
    const ch = css[i];
    if (ch === '"' || ch === "'") {
      const end = skipString(css, i);
      out += css.slice(i, end + 1);
      i = end;
    } else if (ch === '/' && css[i + 1] === '*') {
      const close = css.indexOf('*/', i + 2);
      const end = close === -1 ? css.length : close + 2;
      out += css.slice(i, end).replace(/[^\n]/g, ' ');
      i = end - 1;
    } else {
      out += ch;
    }
  }
  return out;
}

/** 引用符で始まる文字列の終わりの添字（閉じなければ末尾）。 */
function skipString(text, start) {
  const quote = text[start];
  for (let i = start + 1; i < text.length; i += 1) {
    if (text[i] === '\\') i += 1;
    else if (text[i] === quote) return i;
  }
  return text.length - 1;
}

/** `{` の位置から、対応する `}` の添字（無ければ末尾）。 */
function matchBrace(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"' || ch === "'") i = skipString(text, i);
    else if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return text.length;
}

/** コメントを除いた CSS から、宣言を持つ規則（`@media` などの入れ子の中も含む）を集める。 */
function collectRules(text, start = 0, end = text.length, out = []) {
  let preludeStart = start;
  for (let i = start; i < end; i += 1) {
    const ch = text[i];
    if (ch === '"' || ch === "'") {
      i = skipString(text, i);
    } else if (ch === ';' || ch === '}') {
      preludeStart = i + 1;
    } else if (ch === '{') {
      const prelude = text.slice(preludeStart, i).trim();
      const close = matchBrace(text, i);
      if (prelude.startsWith('@')) {
        if (!OPAQUE_AT.test(prelude)) collectRules(text, i + 1, close, out);
      } else {
        out.push({ selector: prelude, open: i, bodyStart: i + 1, body: text.slice(i + 1, close) });
      }
      i = close;
      preludeStart = close + 1;
    }
  }
  return out;
}

/** 括弧の外のカンマで選択子の並びを分ける。 */
function splitSelectorList(selector) {
  const parts = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < selector.length; i += 1) {
    const ch = selector[i];
    if (ch === '(' || ch === '[') depth += 1;
    else if (ch === ')' || ch === ']') depth -= 1;
    else if (ch === ',' && depth === 0) {
      parts.push(selector.slice(from, i));
      from = i + 1;
    }
  }
  parts.push(selector.slice(from));
  return parts.map((s) => s.trim()).filter(Boolean);
}

/** 選択子の主語（最後の複合選択子）。括弧と角括弧の外の、空白・`>`・`+`・`~` で区切る。 */
function subjectOf(selector) {
  let depth = 0;
  let from = 0;
  for (let i = 0; i < selector.length; i += 1) {
    const ch = selector[i];
    if (ch === '(' || ch === '[') depth += 1;
    else if (ch === ')' || ch === ']') depth -= 1;
    else if (depth === 0 && /[\s>+~]/.test(ch)) from = i + 1;
  }
  return selector.slice(from);
}

/** `:not(...)` の中身（入れ子も）を消す。`:not(:hover)` は手をかざした状態ではない。 */
function withoutNot(text) {
  let out = text;
  for (;;) {
    const at = out.search(/:not\(/i);
    if (at === -1) return out;
    let depth = 0;
    let end = out.length;
    for (let i = at + 4; i < out.length; i += 1) {
      if (out[i] === '(') depth += 1;
      else if (out[i] === ')') {
        depth -= 1;
        if (depth === 0) {
          end = i + 1;
          break;
        }
      }
    }
    out = out.slice(0, at) + out.slice(end);
  }
}

/** 主語が `:hover` を持つ選択子か。 */
const hasHoverSubject = (selector) => /:hover(?![\w-])/i.test(withoutNot(subjectOf(selector)));

/** 例外コメントの理由。理由が空（終端記号だけ・空白だけ）なら `null`。 */
function exemptReason(line) {
  const m = /hover-lift-exempt:([^]*?)\*\//.exec(line);
  const reason = m?.[1]?.trim();
  return reason ? reason : null;
}

/**
 * CSS の文字列から、自分自身が `:hover` で動く規則を探す。
 * @returns {{ file: string, line: number, selector: string, property: string, exempt: string | null }[]}
 */
export function findHoverLifts(css, file = '(断片)') {
  const lines = css.split('\n');
  const masked = maskComments(css);
  const lineOf = (index) => masked.slice(0, index).split('\n').length;
  const found = [];
  for (const rule of collectRules(masked)) {
    const hovered = splitSelectorList(rule.selector).filter(hasHoverSubject);
    if (hovered.length === 0) continue;
    for (const m of rule.body.matchAll(MOVING)) {
      const line = lineOf(rule.bodyStart + m.index);
      const openLine = lineOf(rule.open);
      const exempt = exemptReason(lines[line - 1] ?? '') ?? exemptReason(lines[openLine - 1] ?? '');
      for (const selector of hovered) found.push({ file, line, selector, property: m[1].toLowerCase(), exempt });
    }
  }
  return found;
}

/** 検査が落とすもの（例外の理由があるものを除く）。 */
const offendersOf = (css) => findHoverLifts(css).filter((f) => f.exempt === null);

const where = (f) => `${f.file}:${f.line}  ${f.selector} { ${f.property} }`;

// ---------- 純粋関数の単体（直す前の形で落ちること・直した形で通ること） ----------

test('直す前の玄関の札（札そのものの :hover で持ち上げる）は落ちる', () => {
  const css = `.tool-card:hover {\n  transform: translateY(-8px);\n}\n.hand .tool-card:hover,\n.hand .tool-card:focus-visible {\n  transform: translateY(-8px);\n}`;
  assert.deepEqual(offendersOf(css).map((f) => f.selector), ['.tool-card:hover', '.hand .tool-card:hover']);
});

test('直す前の説明ページの札（.site-tool-card:hover）は落ちる', () => {
  const css = `@media (prefers-reduced-motion: no-preference) {\n  .site-tool-card:hover {\n    transform: translateY(-2px);\n  }\n}`;
  assert.deepEqual(offendersOf(css).map((f) => f.selector), ['.site-tool-card:hover']);
});

test('直す前のチェンジの札（.ct-pick:hover:not(:disabled)）は落ちる', () => {
  const css = `.ct-pick:hover:not(:disabled) {\n  transform: translateY(-6px);\n}`;
  assert.deepEqual(offendersOf(css).map((f) => f.selector), ['.ct-pick:hover:not(:disabled)']);
});

test('直す前のやり方の札（.method-option:hover・ほかの宣言と並ぶ）は落ちる', () => {
  const css = `.method-option:hover {\n  background: var(--gold-tint);\n  box-shadow: var(--shadow-lift-far);\n  transform: translateY(-2px);\n}`;
  const found = offendersOf(css);
  assert.deepEqual(found.map((f) => [f.selector, f.property, f.line]), [['.method-option:hover', 'transform', 4]]);
});

test('直す前の `.card:hover:not(:disabled)`（傾きは rotate・translate でも）と、個別の性質も落ちる', () => {
  const css = `.card:hover:not(:disabled) { transform: translateY(-8px) rotate(-1.5deg); }\n.a:hover { scale: 1.1; }\n.b:hover { translate: 0 -2px; }\n.c:hover { rotate: 3deg; }`;
  assert.deepEqual(offendersOf(css).map((f) => f.property), ['transform', 'scale', 'translate', 'rotate']);
});

test('直した形（祖先側の :hover）は通る', () => {
  const css = [
    '.card-slot:hover > .card:not(:disabled) { transform: translateY(-8px) rotate(-1.5deg); }',
    '.hand li:hover .tool-card { transform: translateY(-8px); }',
    '.site-zone-list > li:hover .site-tool-card { transform: translateY(-2px); }',
    '.ct-pick-slot:hover > .ct-pick:not(:disabled) { transform: translateY(-6px); }',
    'li:hover > .method-option { transform: translateY(-2px); }',
    '.hand-card:hover .hand-card-body { transform: translateY(-8px); }',
  ].join('\n');
  assert.deepEqual(offendersOf(css), []);
});

test('動かない規則は通る（色・影だけ・transition・transform-origin・:not(:hover)）', () => {
  const css = [
    '.tray:hover { background: var(--gold-tint); }',
    '.a:hover { transition: transform 0.2s; transform-origin: 50% 0; -webkit-transform-origin: 0 0; }',
    '.b:not(:hover) { transform: translateY(2px); }',
    '.c { transform: translateY(2px); }',
  ].join('\n');
  assert.deepEqual(offendersOf(css), []);
});

test('カンマ区切りの一部に自分自身の :hover があれば落ちる', () => {
  const css = `.hand li:hover .tool-card,\n.tool-card:hover {\n  transform: translateY(-8px);\n}`;
  assert.deepEqual(offendersOf(css).map((f) => f.selector), ['.tool-card:hover']);
});

test('@media・@supports・@container の入れ子の中も読む。@keyframes の中は読まない', () => {
  const nested = `@media (width >= 40rem) {\n  @supports (display: grid) {\n    .x:hover { transform: none; }\n  }\n}`;
  assert.equal(offendersOf(nested).length, 1);
  const keyframes = `@keyframes lift { from { transform: none; } to:hover { transform: translateY(-4px); } }`;
  assert.deepEqual(offendersOf(keyframes), []);
});

test('コメントの中の規則は数えず、行番号はコメントがあってもずれない', () => {
  const css = `/* .a:hover { transform: none; }\n   複数行 */\n.b:hover {\n  /* transform: none; */\n  transform: translateY(-1px);\n}`;
  assert.deepEqual(offendersOf(css).map((f) => [f.selector, f.line]), [['.b:hover', 5]]);
});

test('例外は、同じ行に理由つきで書けば通る。理由が空なら通らない', () => {
  const sameLine = `.a:hover { transform: none; } /* hover-lift-exempt: 押している間だけ動く別の要素 */`;
  assert.deepEqual(offendersOf(sameLine), []);
  const declLine = `.a:hover {\n  transform: none; /* hover-lift-exempt: 理由 */\n}`;
  assert.deepEqual(offendersOf(declLine), []);
  const openLine = `.a:hover { /* hover-lift-exempt: 理由 */\n  transform: none;\n}`;
  assert.deepEqual(offendersOf(openLine), []);
  const emptyReason = `.a:hover { transform: none; } /* hover-lift-exempt: */`;
  assert.equal(offendersOf(emptyReason).length, 1);
  const blankReason = `.a:hover { transform: none; } /* hover-lift-exempt:    */`;
  assert.equal(offendersOf(blankReason).length, 1);
  const otherLine = `/* hover-lift-exempt: 理由 */\n.a:hover {\n  transform: none;\n}`;
  assert.equal(offendersOf(otherLine).length, 1, '別の行の例外は効かない');
});

// ---------- いまのリポジトリ ----------

test('走査が空振りしていない（ファイルも :hover の規則も、祖先側の :hover の持ち上げも実際に拾えている）', () => {
  const files = cssFiles();
  assert.ok(files.length > 0, 'src 配下に CSS が 1 つも無い');
  assert.ok(files.includes('packages/ui/src/elements/card.css'), '部品層の CSS が射程に入っていない');
  assert.ok(files.includes('apps/landing/src/index.css'), 'アプリの CSS が射程に入っていない');
  let hoverRules = 0;
  let ancestorLifts = 0;
  for (const rel of files) {
    const masked = maskComments(readFileSync(join(REPO, rel), 'utf8'));
    for (const rule of collectRules(masked)) {
      const selectors = splitSelectorList(rule.selector);
      if (selectors.some((s) => /:hover/.test(s))) hoverRules += 1;
      const lifts = [...rule.body.matchAll(MOVING)].length > 0;
      if (lifts && selectors.some((s) => /:hover/.test(withoutNot(s)) && !hasHoverSubject(s))) ancestorLifts += 1;
    }
  }
  assert.ok(hoverRules >= 5, `:hover を持つ規則を ${String(hoverRules)} 件しか読めていない`);
  assert.ok(ancestorLifts >= 4, `祖先側の :hover で動かす規則（.card-slot・li など）を ${String(ancestorLifts)} 件しか読めていない`);
});

test('自分自身が :hover で動く規則は、リポジトリに 1 件も無い（持ち上げは動かない外側の要素の :hover で決める）', () => {
  const offenders = cssFiles().flatMap((rel) => findHoverLifts(readFileSync(join(REPO, rel), 'utf8'), rel)).filter((f) => f.exempt === null);
  assert.deepEqual(
    offenders.map(where),
    [],
    '要素そのものの :hover で transform・translate・scale・rotate を動かさないこと（下端のすぐ内側で揺れ続ける）。動かない外側の要素（外箱・li）の :hover で決める。理由があれば同じ行に `/* hover-lift-exempt: 理由 */`',
  );
});
