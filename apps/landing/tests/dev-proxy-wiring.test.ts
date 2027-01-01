/**
 * 玄関の dev サーバー（`vite.config.ts` の `server.proxy`）が、札と札に載せない道具の全部の公開パスを
 * 道具の dev サーバーへ転送していることを固定する（#573）。
 *
 * 転送が欠けると、dev で札を押しても Vite の SPA フォールバックが玄関の index.html を 200 で返し、
 * 玄関が再描画されるだけになる（エラーにならないので気づきにくい。`vite.config.ts` の注釈）。
 * config は import せず、文字列として読む（`dev-hub-redirect-wiring.test.ts` と同じ理由）。
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { OFF_HAND_TOOLS, TOOLS } from '../src/tools.js';
import { findRepoRoot } from './support/repo-root.js';

const config = readFileSync(path.join(findRepoRoot(), 'apps/landing/vite.config.ts'), 'utf8');

/** `'/timer': { target: 'http://127.0.0.1:5173'` の形の行から、パスとポートの組を引く。 */
const proxies = new Map(
  [...config.matchAll(/'(\/[a-z]+)':\s*\{\s*target:\s*'https?:\/\/127\.0\.0\.1:(\d+)'/g)].map((m) => [m[1]!, Number(m[2])]),
);

describe('玄関の dev の転送', () => {
  it('Given vite.config.ts / When 転送を集める / Then 道具の数以上ある（読み方が空振りしていない）', () => {
    expect(proxies.size).toBeGreaterThanOrEqual(TOOLS.length + OFF_HAND_TOOLS.length);
  });

  it.each([...TOOLS, ...OFF_HAND_TOOLS].map((tool) => [tool.id, tool.href] as const))(
    'Given %s の公開パス %s / When 転送を引く / Then 末尾の / を落としたパスの転送がある',
    (_id, href) => {
      expect(proxies.has(href.replace(/\/$/, ''))).toBe(true);
    },
  );

  it('Given 転送 / When ポートを比べる / Then 道具ごとに別のポート（2 つの道具が同じ dev サーバーへ行かない）', () => {
    const ports = [...proxies.values()];
    expect(new Set(ports).size).toBe(ports.length);
  });

  it('Given 投票 / When 転送を引く / Then dev のポート 5182 へ行く（設計 §5.1・#573）', () => {
    expect(proxies.get('/vote')).toBe(5182);
  });

  it('Given あみだくじ / When 転送を引く / Then dev のポート 5183 へ行く（5182 は投票が先に取った・#735）', () => {
    expect(proxies.get('/amida')).toBe(5183);
    expect(proxies.get('/memo')).toBe(5184);
  });
});
