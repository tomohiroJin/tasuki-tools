/**
 * 玄関の dev サーバーの転送（`apps/landing/vite.config.ts` の `server.proxy`）に、道具の公開パスが 1 本ずつある（#735）。
 *
 * 転送が無いと、dev で札を押しても玄関の index.html が 200 で返り、玄関が描き直されるだけになる（エラーにならない）。
 * **config を import せず、文字列として読む**（`dev-hub-redirect-wiring.test.ts` と同じ理由）。
 * 転送先のポートは見ない（道具の vite.config の `server.port` と突き合わせるのは手で確かめる・`docs/guides/development.md`）。
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { OFF_HAND_TOOLS, TOOLS } from '../src/tools.js';

const REPO_ROOT = path.resolve(__dirname, '../../..');
const source = readFileSync(path.join(REPO_ROOT, 'apps/landing/vite.config.ts'), 'utf8');

describe('玄関の dev の転送', () => {
  it.each([...TOOLS, ...OFF_HAND_TOOLS].map((tool) => [tool.id, tool.href] as const))(
    'Given %s の公開パス %s / When 玄関の vite.config.ts を読む / Then 末尾の / を除いた鍵で 127.0.0.1 へ転送している',
    (_id, href) => {
      const key = href.replace(/\/$/, '');
      expect(source).toMatch(new RegExp(`'${key}':\\s*\\{\\s*target:\\s*'http://127\\.0\\.0\\.1:\\d+'`));
    },
  );

  it('Given 道具の一覧 / When 数える / Then 札と札に載せない道具がある（列挙が空振りしても緑にしない）', () => {
    expect(TOOLS.length).toBeGreaterThan(0);
    expect(OFF_HAND_TOOLS.length).toBeGreaterThan(0);
  });

  it('Given 転送の鍵の形 / When 無い鍵（/nope）を当てる / Then 合わない（判定が恒に真でない対照）', () => {
    expect(source).not.toMatch(/'\/nope':\s*\{\s*target:/);
  });
});
