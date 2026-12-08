/**
 * 「データの扱い」の AI の 1 行（「名前・ルームのコード・あなたが書いた文字は送りません」）が、同期サーバーの実装と食い違わないことを確かめる（#738・W2、#763 で 1 行に縮めた）。
 * #763 でページから AI の節（CLI を動かす・Anthropic へ送る内容の細目）を消し、1 行に縮めた。「そのときの記録がサーバーのディスクに残ることがある」はその 1 行に残してある。お題の生成の実装は変わらない。
 * 実装が変わったら（記録を残さない引数が足された・env の鍵が増えた・指示に自由な字が入るようになった）、
 * ページの 1 行を見直す番だと気づけるように、字で読む（landing は tasuki-sync を import できない。`room-lifetime-facts.test.ts` と同じ形）。
 */
import { readFileSync } from 'node:fs';
import { findRepoRoot } from '../support/repo-root.js';
import { describe, expect, it } from 'vitest';

const ROOT = findRepoRoot() + '/';
const read = (path: string): string => readFileSync(ROOT + path, 'utf8');

const PROVIDER = 'apps/tasuki-sync/src/adapters/claude-cli-topic-provider.ts';

describe('AI のお題の節は同期サーバーの実装と合っている', () => {
  it('Given お題の生成の adapter / When 起動の字を読む / Then claude の CLI を子プロセスで動かす', () => {
    const text = read(PROVIDER);
    expect(text).toMatch(/this\.spawnFn\(\s*"claude"/);
    expect(text).toContain('"-p"');
  });

  it('Given お題の生成の adapter / When 引数を読む / Then 記録を残さない引数（--no-session-persistence）が無い（あれば、実装が記録を残さなくなった。ページの AI の 1 行を見直す）', () => {
    expect(read(PROVIDER)).not.toContain('--no-session-persistence');
  });

  it('Given お題の生成の adapter / When 子プロセスの env の鍵を読む / Then PATH・HOME・ANTHROPIC_API_KEY の 3 つだけ（増えたら、ページの AI の 1 行（ディスクに残ることがある・送らないもの）を見直す）', () => {
    const text = read(PROVIDER);
    const block = text.match(/this\.spawnFn\(\s*"claude",\s*args,\s*\{\s*env:\s*\{([\s\S]*?)\n\s*\},\s*stdio/);
    expect(block, 'spawnFn の env のブロックが見つからない').not.toBeNull();
    const keys = [...block![1]!.matchAll(/^\s*([A-Z][A-Z0-9_]*):/gm)].map((m) => m[1]);
    expect(keys).toEqual(['PATH', 'HOME', 'ANTHROPIC_API_KEY']);
  });

  it('Given 指示を組む関数 / When 引数を読む / Then 言語・むずかしさ・種類の 3 つだけ（自由な字を受けない）', () => {
    const m = read('packages/topic-core/src/prompt.ts').match(/export function buildTopicPrompt\(([^)]*)\)/);
    expect(m, 'prompt.ts に buildTopicPrompt が見つからない').not.toBeNull();
    const params = m![1]!.split(',').map((p) => p.trim()).filter((p) => p !== '');
    expect(params.map((p) => p.split(':')[0]!.trim())).toEqual(['language', 'difficulty', 'category']);
  });
});
