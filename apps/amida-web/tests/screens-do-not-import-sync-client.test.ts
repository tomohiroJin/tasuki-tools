/**
 * 画面（`.tsx`）は同期クライアントを直接 import しない（`docs/adr/0015` MUST 2・`docs/guides/architecture.md`）。
 * `@tasuki/sync-client` と、同期フックの共通の部品 `@tasuki/web-kit/sync` を読んでよいのは同期フック（`src/hooks/use-amida-sync.ts`）だけである。
 *
 * **`scripts/audit-web-sync-boundary.mjs` はこれを見ない**（`new WebSocket(` と、アプリ内の相対パスの
 * 同期モジュールだけを見る）。検査を広げる代わりに、このアプリの中で持つ（dice-web と同じ形）。
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');
const ALLOWED = new Set(['hooks/use-amida-sync.ts']);

/** `src` 配下の `.ts` / `.tsx` を再帰で集める（`src` からの相対パス）。 */
function sourceFiles(dir = SRC): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(entry.name) ? [path.relative(SRC, full).split(path.sep).join('/')] : [];
  });
}

const read = (file: string): string => readFileSync(path.join(SRC, file), 'utf8');

/**
 * @requirements #735 設計 §6.1（web 層の責務の分け方）
 */
describe('同期クライアントを読むのは同期フックだけ', () => {
  it('Given src のファイル / When import を見る / Then 同期フック以外は @tasuki/sync-client も @tasuki/web-kit/sync も読まない', () => {
    const files = sourceFiles();
    const offenders = files.filter(
      (file) =>
        !ALLOWED.has(file) &&
        read(file)
          .split('\n')
          // 型だけの取り込み（`import type`）は実行時に同期クライアントを読まないので数えない
          .some((line) => !/^\s*import\s+type\b/.test(line) && /from\s+['"]@tasuki\/(?:sync-client|web-kit\/sync)['"]/.test(line)),
    );
    expect(offenders).toEqual([]);
    // 走査が空振りしていないことも固定する
    expect(files).toContain('hooks/use-amida-sync.ts');
    expect(files.length).toBeGreaterThan(10);
  });
});

/**
 * 純粋な判断（`.ts`）は端末を読まない（`docs/guides/architecture.md` の層の表）。
 * `document`・`location`・`performance`・`navigator`・`window`・`localStorage`・時計に触ってよいのは、フック・画面・ルーター・端末 I/O だけ。
 */
describe('純粋な判断は端末を読まない', () => {
  it.each([
    'copy.ts',
    'server-message.ts',
    'setup/destinations.ts',
    'setup/template-rules.ts',
    'ladder/geometry.ts',
    'result/csv-file.ts',
  ])('Given %s / When 字面を見る / Then 端末のグローバルに触らない', (file) => {
    const code = read(file).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    expect(code).not.toMatch(/\b(document|location|performance|navigator|window|localStorage|Date\.now|new Date)\b/);
  });
});

/**
 * 利用者の入力（名前・行き先）をログへ出さない。
 */
describe('画面はログを書かない', () => {
  it('Given src のファイル / When 字面を見る / Then console を使わない', () => {
    const offenders = sourceFiles().filter((file) => /\bconsole\./.test(read(file)));
    expect(offenders).toEqual([]);
  });
});
