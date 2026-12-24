/**
 * 3D の舞台の配信の境と、舞台が読んでよいもの（#725 3D の Task 7）。
 *
 * - three・cannon-es を読むのは `src/stage/` の中で、`DiceStage3D.tsx` から静的に辿れるファイルだけ。入口（`main.tsx`）から
 *   静的な import だけを辿ると、three・cannon-es も、それを読むファイルも出てこない（`StageHost` の動的 import の先にだけ置く）
 * - 舞台は `RollView`・`DiceView` を読まない（札の `value` のほかから値を引かない。伏せた出目を漏らさない）
 * - CSP を変えないために、`eval`・`new Function`・Worker・Blob・wasm・`three/examples`・`three/addons`・Rapier・meshoptimizer を使わない
 *
 * import の取り方は、字面ではなく TypeScript の字句解析（`scripts/lib/layer-direction.mjs` と同じ取り方）。
 * ビルドした配信物そのもの（入口の js に three の目印が無い）は E2E・`verify:prod` が見る。
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');

interface ImportRef {
  readonly specifier: string;
  /** `import()` か */
  readonly dynamic: boolean;
  /** `import type`・`export type` か */
  readonly typeOnly: boolean;
  /** 名前つきの import の名前（型の印の有無つき） */
  readonly names: readonly { readonly name: string; readonly typeOnly: boolean }[];
}

function sourceFiles(dir = SRC): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

const rel = (file: string): string => path.relative(SRC, file).split(path.sep).join('/');

function parse(file: string): ts.SourceFile {
  return ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
}

/** ファイルの import（静的・動的・再エクスポート）を字句解析で集める */
function importsOf(file: string): ImportRef[] {
  const found: ImportRef[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const clause = node.importClause;
      const names: { name: string; typeOnly: boolean }[] = [];
      if (clause?.name !== undefined) names.push({ name: 'default', typeOnly: clause.isTypeOnly });
      const bindings = clause?.namedBindings;
      if (bindings !== undefined && ts.isNamedImports(bindings)) {
        for (const element of bindings.elements) names.push({ name: (element.propertyName ?? element.name).text, typeOnly: clause?.isTypeOnly === true || element.isTypeOnly });
      }
      if (bindings !== undefined && ts.isNamespaceImport(bindings)) names.push({ name: '*', typeOnly: clause?.isTypeOnly === true });
      found.push({ specifier: node.moduleSpecifier.text, dynamic: false, typeOnly: clause?.isTypeOnly === true, names });
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier !== undefined && ts.isStringLiteral(node.moduleSpecifier)) {
      found.push({ specifier: node.moduleSpecifier.text, dynamic: false, typeOnly: node.isTypeOnly, names: [] });
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0] !== undefined && ts.isStringLiteral(node.arguments[0])) {
      found.push({ specifier: node.arguments[0].text, dynamic: true, typeOnly: false, names: [] });
    }
    ts.forEachChild(node, visit);
  };
  visit(parse(file));
  return found;
}

/** 相対の読み先を、`src` の中の実在するファイルへ解く（なければ null） */
function resolve(from: string, specifier: string): string | null {
  const base = path.resolve(path.dirname(from), specifier);
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')]) {
    if (existsSync(candidate) && /\.tsx?$/.test(candidate)) return candidate;
  }
  return null;
}

/** 入口から、静的な import（相対）だけを辿って届くファイル */
function staticReach(entry: string): Set<string> {
  const seen = new Set<string>();
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const ref of importsOf(file)) {
      if (ref.dynamic || !ref.specifier.startsWith('.')) continue;
      const target = resolve(file, ref.specifier);
      if (target !== null) queue.push(target);
    }
  }
  return seen;
}

/** `new Worker(new URL('<文字列>', import.meta.url), …)` の呼び出しの形（ADR 0044 決定 5。許すのはこの形だけ） */
interface WorkerCall {
  /** `new URL` の先の文字列（文字列でなければ null） */
  readonly url: string | null;
  /** 第 1 引数が `new URL(<文字列>, import.meta.url)` の形か */
  readonly urlShape: boolean;
  /** 第 2 引数が `{ type: 'module' }` だけか */
  readonly moduleOptions: boolean;
}

function workerCallsOf(file: string): WorkerCall[] {
  const found: WorkerCall[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'Worker') {
      const [first, second] = node.arguments ?? [];
      const isUrl =
        first !== undefined &&
        ts.isNewExpression(first) &&
        ts.isIdentifier(first.expression) &&
        first.expression.text === 'URL' &&
        first.arguments?.length === 2 &&
        ts.isStringLiteral(first.arguments[0] as ts.Expression) &&
        (first.arguments[1] as ts.Expression).getText() === 'import.meta.url';
      const text = isUrl ? ((first.arguments as ts.NodeArray<ts.Expression>)[0] as ts.StringLiteral).text : null;
      const isModule =
        second !== undefined &&
        ts.isObjectLiteralExpression(second) &&
        second.properties.length === 1 &&
        ts.isPropertyAssignment(second.properties[0] as ts.ObjectLiteralElementLike) &&
        (second.properties[0] as ts.PropertyAssignment).name.getText() === 'type' &&
        ts.isStringLiteral((second.properties[0] as ts.PropertyAssignment).initializer) &&
        ((second.properties[0] as ts.PropertyAssignment).initializer as ts.StringLiteral).text === 'module';
      found.push({ url: text, urlShape: isUrl, moduleOptions: isModule });
    }
    ts.forEachChild(node, visit);
  };
  visit(parse(file));
  return found;
}

/**
 * 配信の塊（chunk）ごとの到達: 相対の静的な import（型だけも含む）に加えて、`src/stage/` の中への動的 `import()` と、
 * `new Worker(new URL('<文字列>', import.meta.url), …)` の先を辿る。**辿れる範囲が広がる**ので、静的でない辺で届くファイルは別の試験で名指しに固定する。
 */
function chunkReach(entry: string, stageDir: string = path.join(SRC, 'stage')): Set<string> {
  const seen = new Set<string>();
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const ref of importsOf(file)) {
      if (!ref.specifier.startsWith('.')) continue;
      const target = resolve(file, ref.specifier);
      if (target === null) continue;
      if (ref.dynamic && !target.startsWith(stageDir + path.sep)) continue;
      queue.push(target);
    }
    for (const call of workerCallsOf(file)) {
      if (call.url === null || !call.url.startsWith('.')) continue;
      const target = resolve(file, call.url);
      if (target !== null) queue.push(target);
    }
  }
  return seen;
}

/**
 * 値の到達: 相対の静的な import のうち、**値を読む辺だけ**を辿る（`import type`・`export type`・名前が全部 `type` の import は辿らない。
 * 型は実行時に束へ入らない）。Worker の束が時刻を読まないことは、この辿り方で見る。
 */
function valueReach(entry: string): Set<string> {
  const seen = new Set<string>();
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const ref of importsOf(file)) {
      if (ref.dynamic || ref.typeOnly || !ref.specifier.startsWith('.')) continue;
      if (ref.names.length > 0 && ref.names.every((n) => n.typeOnly)) continue;
      const target = resolve(file, ref.specifier);
      if (target !== null) queue.push(target);
    }
  }
  return seen;
}

const THREE_LIKE = /^(three|cannon-es)(\/|$)/;
const all = sourceFiles();
const importersOfThree = all.filter((file) => importsOf(file).some((ref) => THREE_LIKE.test(ref.specifier)));

describe('3D の配信の境', () => {
  it('Given 走査 / When ファイルを集める / Then 空振りしていない（three を読むファイルも在る）', () => {
    expect(all.length).toBeGreaterThan(40);
    expect(importersOfThree.length).toBeGreaterThan(5);
  });

  it('Given src/main.tsx から静的な import だけを辿る / When 読む先を集める / Then three・cannon-es も、それを読むファイルも含まない', () => {
    const reach = staticReach(path.join(SRC, 'main.tsx'));
    expect(reach.has(path.join(SRC, 'stage/StageHost.tsx'))).toBe(true);
    expect(reach.has(path.join(SRC, 'stage/DiceStage3D.tsx'))).toBe(false);
    expect([...reach].filter((file) => importersOfThree.includes(file)).map(rel)).toEqual([]);
    const external = [...reach].flatMap((file) => importsOf(file).filter((ref) => !ref.dynamic && THREE_LIKE.test(ref.specifier)));
    expect(external).toEqual([]);
  });

  it('Given StageHost / When 3D の塊の読み方を見る / Then 動的な import() だけで、静的には読まない', () => {
    const refs = importsOf(path.join(SRC, 'stage/StageHost.tsx')).filter((ref) => ref.specifier === './DiceStage3D');
    expect(refs).toEqual([{ specifier: './DiceStage3D', dynamic: true, typeOnly: false, names: [] }]);
  });

  it('Given src/ の全ファイル / When three・cannon-es を読むファイルを集める / Then どれも src/stage/ の下で、DiceStage3D.tsx から（動的 import・Worker の先も辿って）届く', () => {
    // Worker の入口は、`use-offscreen-stage.ts` の `new Worker(new URL(...))` の辺で DiceStage3D.tsx から届く
    const reach = chunkReach(path.join(SRC, 'stage/DiceStage3D.tsx'));
    for (const file of importersOfThree) {
      expect(rel(file).startsWith('stage/'), `${rel(file)} は src/stage/ の外`).toBe(true);
      expect(reach.has(file), `${rel(file)} が DiceStage3D.tsx から辿れない（入口の束に入りうる）`).toBe(true);
    }
  });

  it('Given DiceStage3D.tsx の塊 / When 静的でない辺（動的 import・Worker）で届くファイルを見る / Then 描画器の塊と Worker の入口から静的に届くものだけ（ほかが増えたら赤）', () => {
    const entry = path.join(SRC, 'stage/DiceStage3D.tsx');
    // 値の辺で届く範囲は 1 回だけ辿る（filter の中で辿り直すと、届くファイルの数だけ全体を辿り、CI の混んだ環境で 20 秒を超えた）
    const byValue = valueReach(entry);
    const viaEdges = [...chunkReach(entry)].filter((file) => !byValue.has(file));
    const allowed = new Set([...staticReach(path.join(SRC, 'stage/dice-renderer.ts')), ...staticReach(path.join(SRC, 'stage/stage-worker.ts'))]);
    expect(viaEdges.length).toBeGreaterThan(0);
    expect(viaEdges.filter((file) => !allowed.has(file)).map(rel)).toEqual([]);
    // 名指しの描画器は、値の静的な辺では届かない（届けば、描画器が 3D の塊の主な束に混ざる）
    expect(viaEdges.map(rel)).toEqual(expect.arrayContaining(['stage/dice-renderer.ts']));
  });

  it('Given 主スレッドで描くための描画器 / When 辿り方を見る / Then dice-renderer.ts は DiceStage3D.tsx から値の静的な辺では届かず、use-dice-renderer.ts の動的 import だけで読まれる', () => {
    expect(valueReach(path.join(SRC, 'stage/DiceStage3D.tsx')).has(path.join(SRC, 'stage/dice-renderer.ts'))).toBe(false);
    const refs = importsOf(path.join(SRC, 'stage/use-dice-renderer.ts')).filter((ref) => ref.specifier === './dice-renderer');
    expect(refs.filter((ref) => !ref.typeOnly && !ref.dynamic)).toEqual([]);
    expect(refs.some((ref) => ref.dynamic)).toBe(true);
  });

  it('Given 3D の塊に入らないはずの舞台のファイル / When import を見る / Then three・cannon-es を読まない', () => {
    for (const name of ['StageHost.tsx', 'NumbersStage.tsx', 'types.ts', 'QualityToggle.tsx', 'use-stage-mode.ts', 'stage-mode.ts']) {
      const file = path.join(SRC, 'stage', name);
      expect(importersOfThree.includes(file), `${name} が three・cannon-es を読んでいる`).toBe(false);
    }
  });

  it('Given src/stage/ の全ファイル / When 読み先を見る / Then three/examples・three/addons・Rapier・meshoptimizer を読まない', () => {
    const forbidden = /^(three\/(examples|addons)|@dimforge\/|meshoptimizer)/;
    const hits = all.flatMap((file) => importsOf(file).filter((ref) => forbidden.test(ref.specifier)).map((ref) => `${rel(file)}: ${ref.specifier}`));
    expect(hits).toEqual([]);
  });
});

describe('舞台が読んでよいもの（伏せた出目を漏らさない）', () => {
  const stageFiles = all.filter((file) => rel(file).startsWith('stage/'));

  it('Given src/stage/ の全ファイル / When dice-core の import を見る / Then 値は DICE_COLORS・DICE_SIDES だけで、RollView・DiceView を読まない', () => {
    const allowedValues = new Set(['DICE_COLORS', 'DICE_SIDES']);
    const violations: string[] = [];
    for (const file of stageFiles) {
      for (const ref of importsOf(file).filter((r) => r.specifier === '@tasuki/dice-core')) {
        for (const { name, typeOnly } of ref.names) {
          if (name === 'RollView' || name === 'DiceView') violations.push(`${rel(file)}: ${name}`);
          if (!typeOnly && !allowedValues.has(name)) violations.push(`${rel(file)}: 値 ${name}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('Given src/stage/ の全ファイル / When 読み先を見る / Then dice-view・hooks・screens・components（画面の持ち物）を読まない', () => {
    const hits = stageFiles.flatMap((file) =>
      importsOf(file)
        .filter((ref) => ref.specifier.startsWith('..'))
        .map((ref) => ({ file, target: resolve(file, ref.specifier) }))
        .filter(({ target }) => target !== null && /^(dice-view|hooks|screens|components|input|result)(\.|\/)/.test(rel(target))),
    );
    expect(hits.map(({ file, target }) => `${rel(file)} -> ${rel(target as string)}`)).toEqual([]);
  });
});

describe('CSP を変えないための禁止', () => {
  const BANNED_IDENTIFIERS = new Set(['eval', 'Worker', 'SharedWorker', 'Blob', 'WebAssembly', 'importScripts', 'createObjectURL']);

  // 結果の書き出し（CSV の保存）だけが Blob のリンクを 1 度だけ押す。スクリプトを実行する経路ではないので CSP に触れない。
  // 許すのは `platform/download.ts` の Blob・createObjectURL だけ（Worker・eval などは同じ場所でも許さない）。
  const BLOB_DOWNLOAD_FILE = 'platform/download.ts';
  const BLOB_IDENTIFIERS = new Set(['Blob', 'createObjectURL']);

  // 3D の舞台を Worker で描く（ADR 0044 決定 5）。`Worker` を書いてよいのは `stage/use-offscreen-stage.ts` だけで、
  // 起こし方は `new Worker(new URL('<文字列>', import.meta.url), { type: 'module' })` の 1 つだけ（下の試験が形と数を見る）。
  // blob:・data:・SharedWorker・importScripts は同じ場所でも許さない。
  const WORKER_FILE = 'stage/use-offscreen-stage.ts';

  function bannedUses(file: string): string[] {
    const hits: string[] = [];
    const allowBlob = rel(file) === BLOB_DOWNLOAD_FILE;
    const allowWorker = rel(file) === WORKER_FILE;
    const visit = (node: ts.Node): void => {
      if (
        ts.isIdentifier(node) &&
        BANNED_IDENTIFIERS.has(node.text) &&
        !(allowBlob && BLOB_IDENTIFIERS.has(node.text)) &&
        !(allowWorker && node.text === 'Worker')
      )
        hits.push(node.text);
      if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'Function') hits.push('new Function');
      ts.forEachChild(node, visit);
    };
    visit(parse(file));
    return hits;
  }

  it('Given src/ の全ファイル / When 字句を見る / Then eval・new Function・Worker・Blob・wasm・URL.createObjectURL を使わない', () => {
    expect(all.flatMap((file) => bannedUses(file).map((hit) => `${rel(file)}: ${hit}`))).toEqual([]);
  });

  it('Given src/ の全ファイル / When new Worker を探す / Then use-offscreen-stage.ts に 1 つだけで、new URL(文字列, import.meta.url) と { type: module } の形で、先は stage-worker.ts', () => {
    const calls = all.flatMap((file) => workerCallsOf(file).map((call) => ({ file: rel(file), ...call })));
    expect(calls).toEqual([{ file: WORKER_FILE, url: './stage-worker.ts', urlShape: true, moduleOptions: true }]);
  });

  it('Given src/ の全ファイル / When new Worker を探す / Then 束の入口 stage-worker.ts は実在し、use-offscreen-stage.ts から new URL の先として辿れる', () => {
    const entry = path.join(SRC, 'stage/stage-worker.ts');
    expect(chunkReach(path.join(SRC, 'stage/use-offscreen-stage.ts')).has(entry)).toBe(true);
  });

  it('Given src/ の全ファイル / When style 要素・外部の取得を見る / Then <style> の注入・fetch・Image の取得を舞台が持たない', () => {
    const hits = sourceFiles(path.join(SRC, 'stage')).flatMap((file) => {
      const text = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      return [/createElement\(\s*['"]style['"]/, /\bfetch\(/, /new Image\(/, /TextureLoader|FontLoader|HDRLoader|RGBELoader/].filter((re) => re.test(text)).map((re) => `${rel(file)}: ${re.source}`);
    });
    expect(hits).toEqual([]);
  });
});

describe('Worker の束は時刻を読まない（ADR 0044 決定 3）', () => {
  const WORKER_ENTRY = path.join(SRC, 'stage/stage-worker.ts');
  /** 時刻・タイマーを読む識別子（Worker の束は読まない。`requestAnimationFrame` は入口だけが、描き終えの合図のためにだけ使う） */
  const TIME_IDENTIFIERS = new Set(['performance', 'Date', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval']);
  const FRAME_IDENTIFIERS = new Set(['requestAnimationFrame', 'cancelAnimationFrame']);

  function identifiersOf(file: string, names: ReadonlySet<string>): string[] {
    const hits: string[] = [];
    const visit = (node: ts.Node): void => {
      if (ts.isIdentifier(node) && names.has(node.text)) hits.push(node.text);
      ts.forEachChild(node, visit);
    };
    visit(parse(file));
    return hits;
  }

  const reach = valueReach(WORKER_ENTRY);

  it('Given Worker の入口から値で届くファイル / When 集める / Then 走査が空振りしていない（処理・描画器・形・場面を含み、主スレッドのフックは含まない）', () => {
    const names = [...reach].map(rel);
    expect(names).toEqual(expect.arrayContaining(['stage/stage-worker.ts', 'stage/worker-runtime.ts', 'stage/dice-renderer.ts', 'stage/shapes.ts', 'stage/stage-scene.ts']));
    expect(names.filter((name) => /\/use-/.test(name))).toEqual([]);
  });

  it('Given Worker の束 / When 時刻・タイマーの識別子を探す / Then 無い（performance・Date・setTimeout・setInterval）', () => {
    expect([...reach].flatMap((file) => identifiersOf(file, TIME_IDENTIFIERS).map((name) => `${rel(file)}: ${name}`))).toEqual([]);
  });

  it('Given Worker の束 / When requestAnimationFrame を探す / Then 書いてあるのは入口の stage-worker.ts だけ', () => {
    const holders = [...reach].filter((file) => identifiersOf(file, FRAME_IDENTIFIERS).length > 0).map(rel);
    expect(holders).toEqual(['stage/stage-worker.ts']);
  });
});

describe('辿り方（chunkReach・valueReach）', () => {
  function project(files: Record<string, string>): { dir: string; at: (name: string) => string } {
    const dir = mkdtempSync(path.join(tmpdir(), 'lazy-boundary-'));
    mkdirSync(path.join(dir, 'stage'));
    for (const [name, text] of Object.entries(files)) writeFileSync(path.join(dir, name), text);
    return { dir, at: (name) => path.join(dir, name) };
  }

  it('Given 型だけの辺・値の辺・副作用だけの import・再エクスポート / When valueReach / Then 値の辺だけを辿る', () => {
    const p = project({
      'a.ts': "import type { X } from './b';\nimport { y } from './c';\nimport { type Z } from './d';\nexport type { Q } from './e';\nexport { r } from './f';\nimport './g';\nimport { type A, B } from './h';\n",
      'b.ts': '',
      'c.ts': '',
      'd.ts': '',
      'e.ts': '',
      'f.ts': '',
      'g.ts': '',
      'h.ts': '',
    });
    const names = [...valueReach(p.at('a.ts'))].map((file) => path.basename(file)).sort();
    expect(names).toEqual(['a.ts', 'c.ts', 'f.ts', 'g.ts', 'h.ts']);
  });

  it('Given 値で読む辺を足す / When 型だけの辺と比べる / Then 値の辺で届いたファイルの時刻の読みは見逃さない（同じ読み先を import type にすると届かない）', () => {
    const value = project({ 'a.ts': "import { go } from './b';\n", 'b.ts': 'export const go = performance.now();\n' });
    const typeOnly = project({ 'a.ts': "import type { go } from './b';\n", 'b.ts': 'export const go = performance.now();\n' });
    expect([...valueReach(value.at('a.ts'))].map((f) => path.basename(f))).toContain('b.ts');
    expect([...valueReach(typeOnly.at('a.ts'))].map((f) => path.basename(f))).not.toContain('b.ts');
  });

  it('Given stage の中への動的 import と、new Worker(new URL) の先 / When chunkReach / Then 辿る。stage の外への動的 import は辿らない', () => {
    const p = project({
      'stage/a.ts': "export const load = () => import('./b');\nexport const w = new Worker(new URL('./c.ts', import.meta.url), { type: 'module' });\nexport const out = () => import('../outside');\n",
      'stage/b.ts': '',
      'stage/c.ts': '',
      'outside.ts': '',
    });
    const names = [...chunkReach(p.at('stage/a.ts'), path.join(p.dir, 'stage'))].map((file) => path.basename(file)).sort();
    expect(names).toEqual(['a.ts', 'b.ts', 'c.ts']);
  });

  it('Given new Worker の引数 / When 形を読む / Then new URL(文字列, import.meta.url) と { type: module } だけを正しい形として読む', () => {
    const p = project({
      'ok.ts': "new Worker(new URL('./x.ts', import.meta.url), { type: 'module' });\n",
      'blob.ts': "new Worker(URL.createObjectURL(blob), { type: 'module' });\n",
      'dynamic.ts': "new Worker(new URL(name, import.meta.url), { type: 'module' });\n",
      'classic.ts': "new Worker(new URL('./x.ts', import.meta.url));\n",
      'extra.ts': "new Worker(new URL('./x.ts', import.meta.url), { type: 'module', name: 'a' });\n",
    });
    expect(workerCallsOf(p.at('ok.ts'))).toEqual([{ url: './x.ts', urlShape: true, moduleOptions: true }]);
    expect(workerCallsOf(p.at('blob.ts'))[0]).toMatchObject({ urlShape: false });
    expect(workerCallsOf(p.at('dynamic.ts'))[0]).toMatchObject({ urlShape: false });
    expect(workerCallsOf(p.at('classic.ts'))[0]).toMatchObject({ moduleOptions: false });
    expect(workerCallsOf(p.at('extra.ts'))[0]).toMatchObject({ moduleOptions: false });
  });
});
