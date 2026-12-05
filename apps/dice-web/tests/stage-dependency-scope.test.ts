/**
 * 3D の依存（three・cannon-es・@types/three）の置き場と版を守る（#725・`docs/adr/0039` 決定 4 と 2026-12-06 の追記）。
 *
 * - three・cannon-es を宣言するのは `apps/dice-web` だけ（玄関とほかの道具の配信に入らないことを、宣言の段で止める）
 * - 版は固定（`^`・`~` なし）
 * - `@types/three` は開発時の依存（実行時に配られない）
 * - `@types/three` の推移の依存（Rapier・meshoptimizer ほか）は、型の束のためだけに lockfile へ入る。製品のコードから読まない
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO_ROOT = path.resolve(APP_ROOT, '../..');
const SRC = path.join(APP_ROOT, 'src');

interface PackageJson {
  readonly name?: string;
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly devDependencies?: Readonly<Record<string, string>>;
  readonly peerDependencies?: Readonly<Record<string, string>>;
  readonly optionalDependencies?: Readonly<Record<string, string>>;
}

/** リポジトリの全パッケージ（ルート・apps/*・packages/*・e2e）の package.json を、リポジトリからの相対パスで集める */
function allPackageJsonPaths(): string[] {
  const found = ['package.json'];
  for (const group of ['apps', 'packages']) {
    for (const entry of readdirSync(path.join(REPO_ROOT, group), { withFileTypes: true })) {
      const rel = `${group}/${entry.name}/package.json`;
      if (entry.isDirectory() && existsSync(path.join(REPO_ROOT, rel))) found.push(rel);
    }
  }
  if (existsSync(path.join(REPO_ROOT, 'e2e/package.json'))) found.push('e2e/package.json');
  return found;
}

const readPackage = (rel: string): PackageJson => JSON.parse(readFileSync(path.join(REPO_ROOT, rel), 'utf8')) as PackageJson;

const DEP_FIELDS = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'] as const;

/** 名前を宣言しているパッケージ（相対パス）を、どの欄かといっしょに集める */
function declarersOf(name: string): { readonly rel: string; readonly field: (typeof DEP_FIELDS)[number]; readonly version: string }[] {
  return allPackageJsonPaths().flatMap((rel) => {
    const pkg = readPackage(rel);
    return DEP_FIELDS.flatMap((field) => {
      const version = pkg[field]?.[name];
      return version === undefined ? [] : [{ rel, field, version }];
    });
  });
}

/** `src` 配下の `.ts` / `.tsx` を再帰で集める（`src` からの相対パス） */
function sourceFiles(dir = SRC): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(entry.name) ? [path.relative(SRC, full).split(path.sep).join('/')] : [];
  });
}

/** 製品のコードの import（静的・動的・side-effect）の指定子を拾う */
function specifiersOf(source: string): string[] {
  const found: string[] = [];
  const patterns = [/\bfrom\s+['"]([^'"]+)['"]/g, /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g, /\bimport\s+['"]([^'"]+)['"]/g, /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) found.push(match[1] as string);
  }
  return found;
}

/**
 * @requirements #725 ADR 0039 決定 4（依存は 3D の舞台の中に閉じる）
 */
describe('3D の依存の置き場と版', () => {
  it.each([
    ['three', '0.187.0'],
    ['cannon-es', '0.20.0'],
  ])('Given リポジトリの全パッケージの package.json / When %s を宣言している所を集める / Then apps/dice-web の dependencies だけで、版は %s に固定', (name, version) => {
    expect(declarersOf(name)).toEqual([{ rel: 'apps/dice-web/package.json', field: 'dependencies', version }]);
  });

  it('Given リポジトリの全パッケージの package.json / When @types/three を宣言している所を集める / Then apps/dice-web の devDependencies だけで、three と同じ版に固定', () => {
    expect(declarersOf('@types/three')).toEqual([{ rel: 'apps/dice-web/package.json', field: 'devDependencies', version: '0.187.0' }]);
  });

  it('Given 3D の依存の版 / When 見る / Then ^ も ~ も範囲の記号も無い（数字と点だけ）', () => {
    for (const name of ['three', 'cannon-es', '@types/three']) {
      for (const { version } of declarersOf(name)) expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    }
  });
});

/**
 * @requirements #725 ADR 0039 の 2026-12-06 の追記（Rapier は型の束のためだけに入り、製品のコードは読まない）
 */
describe('型の束が連れてくる依存を製品のコードから読まない', () => {
  const FORBIDDEN = [/^@dimforge\/rapier3d-compat(\/|$)/, /^meshoptimizer(\/|$)/, /^three\/examples(\/|$)/, /^three\/addons(\/|$)/];

  it('Given apps/dice-web/src の全ファイル / When import の指定子を集める / Then Rapier・meshoptimizer・three/examples・three/addons を読まない', () => {
    const offenders = sourceFiles().flatMap((file) =>
      specifiersOf(readFileSync(path.join(SRC, file), 'utf8'))
        .filter((specifier) => FORBIDDEN.some((pattern) => pattern.test(specifier)))
        .map((specifier) => `${file}: ${specifier}`),
    );
    expect(offenders).toEqual([]);
  });

  it('Given 禁じる名前の判定 / When 例を渡す / Then 禁じる名前だけが当たる（判定が空振りしない対照）', () => {
    const hit = (specifier: string) => FORBIDDEN.some((pattern) => pattern.test(specifier));
    expect(['@dimforge/rapier3d-compat', 'meshoptimizer/index.js', 'three/examples/jsm/controls/OrbitControls.js', 'three/addons/loaders/GLTFLoader.js'].every(hit)).toBe(true);
    expect(['three', 'cannon-es', 'three/src/math/Vector3.js'].some(hit)).toBe(false);
  });

  it('Given apps/dice-web の dependencies / When 見る / Then Rapier と meshoptimizer を直接宣言していない', () => {
    const pkg = readPackage('apps/dice-web/package.json');
    for (const field of DEP_FIELDS) {
      expect(pkg[field]?.['@dimforge/rapier3d-compat']).toBeUndefined();
      expect(pkg[field]?.['meshoptimizer']).toBeUndefined();
    }
  });
});
