/**
 * 「データの行方」の AI の節が、同期サーバーの実装と食い違わないことを確かめる（#738・W2）。
 * ページは「Claude の CLI をサーバーの中で動かす・CLI は動かした記録をサーバーのディスクに残すことがある」と書く。
 * 実装が変わったら（記録を残さない引数が足されたなど）、ページの字を直す番だと気づけるように、字で読む
 * （landing は tasuki-sync を import できない。`room-lifetime-facts.test.ts` と同じ形）。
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

  it('Given お題の生成の adapter / When 引数を読む / Then 記録を残さない引数（--no-session-persistence）が無い（あれば、ページの「ディスクに残すことがある」を直す）', () => {
    expect(read(PROVIDER)).not.toContain('--no-session-persistence');
  });

  it('Given 指示を組む関数 / When 引数を読む / Then 言語・むずかしさ・種類の 3 つだけ（自由な字を受けない）', () => {
    const m = read('packages/topic-core/src/prompt.ts').match(/export function buildTopicPrompt\(([^)]*)\)/);
    expect(m, 'prompt.ts に buildTopicPrompt が見つからない').not.toBeNull();
    const params = m![1]!.split(',').map((p) => p.trim()).filter((p) => p !== '');
    expect(params.map((p) => p.split(':')[0]!.trim())).toEqual(['language', 'difficulty', 'category']);
  });
});
