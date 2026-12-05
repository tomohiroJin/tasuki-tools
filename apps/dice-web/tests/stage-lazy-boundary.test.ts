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
import { existsSync, readFileSync, readdirSync } from 'node:fs';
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

  it('Given src/ の全ファイル / When three・cannon-es を読むファイルを集める / Then どれも src/stage/ の下で、DiceStage3D.tsx から静的に辿れる', () => {
    const reach = staticReach(path.join(SRC, 'stage/DiceStage3D.tsx'));
    for (const file of importersOfThree) {
      expect(rel(file).startsWith('stage/'), `${rel(file)} は src/stage/ の外`).toBe(true);
      expect(reach.has(file), `${rel(file)} が DiceStage3D.tsx から辿れない（入口の束に入りうる）`).toBe(true);
    }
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

  function bannedUses(file: string): string[] {
    const hits: string[] = [];
    const allowBlob = rel(file) === BLOB_DOWNLOAD_FILE;
    const visit = (node: ts.Node): void => {
      if (ts.isIdentifier(node) && BANNED_IDENTIFIERS.has(node.text) && !(allowBlob && BLOB_IDENTIFIERS.has(node.text))) hits.push(node.text);
      if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'Function') hits.push('new Function');
      ts.forEachChild(node, visit);
    };
    visit(parse(file));
    return hits;
  }

  it('Given src/ の全ファイル / When 字句を見る / Then eval・new Function・Worker・Blob・wasm・URL.createObjectURL を使わない', () => {
    expect(all.flatMap((file) => bannedUses(file).map((hit) => `${rel(file)}: ${hit}`))).toEqual([]);
  });

  it('Given src/ の全ファイル / When style 要素・外部の取得を見る / Then <style> の注入・fetch・Image の取得を舞台が持たない', () => {
    const hits = sourceFiles(path.join(SRC, 'stage')).flatMap((file) => {
      const text = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      return [/createElement\(\s*['"]style['"]/, /\bfetch\(/, /new Image\(/, /TextureLoader|FontLoader|HDRLoader|RGBELoader/].filter((re) => re.test(text)).map((re) => `${rel(file)}: ${re.source}`);
    });
    expect(hits).toEqual([]);
  });
});
