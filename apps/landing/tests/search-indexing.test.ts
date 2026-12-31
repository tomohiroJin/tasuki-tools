// @vitest-environment jsdom
/**
 * 検索エンジンに出すのは、玄関と説明のページだけ（#943・`docs/adr/0018` の追記）。
 *
 * 正本は Caddy の応答の見出し `X-Robots-Tag`（`deploy/caddy/tasuki.conf`）の 1 か所。
 * 既定は noindex で、「問い合わせまで含めた元の URI が、玄関か説明のページの経路にちょうど一致する」ときだけ外す。
 * ここは Caddyfile の字面を固定する。実際の応答（問い合わせつき・大文字・符号化ほか）は
 * `e2e/specs/search-indexing.spec.ts` が実 Caddy で見る。
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { SITE_PAGES } from '@tasuki/web-kit/room';

/** リポジトリルートを上方向に探す（jsdom では import.meta.url が使えないためカレントから遡る）。 */
function findRepoRoot(from: string): string {
  let dir = from;
  for (;;) {
    if (existsSync(path.join(dir, 'deploy')) && existsSync(path.join(dir, 'apps'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error(`リポジトリルートが見つからない（${from} から探索）`);
    dir = parent;
  }
}

const REPO_ROOT = findRepoRoot(process.cwd());

/** コメント行を除いたサイトブロックの行。 */
const SITE_CONF_LINES = readFileSync(path.join(REPO_ROOT, 'deploy/caddy/tasuki.conf'), 'utf8')
  .split('\n')
  .map((line) => line.trim())
  .filter((line) => !line.startsWith('#'));

describe('検索エンジンに出す範囲（X-Robots-Tag）', () => {
  it('Given サイトブロック / When X-Robots-Tag を付ける行を集める / Then 条件つきの 1 行だけ（無条件の見出しが残ると、どのページも出ない）', () => {
    const lines = SITE_CONF_LINES.filter((line) => line.includes('X-Robots-Tag'));
    expect(lines).toEqual(['header @unindexed X-Robots-Tag "noindex, nofollow"']);
  });

  it('Given 条件の行 / When 読む / Then 元の URI が一覧に「無い」ときに付け、一覧は玄関と説明のページの経路ちょうど', () => {
    const lines = SITE_CONF_LINES.filter((line) => line.startsWith('@unindexed '));
    expect(lines).toHaveLength(1);
    const match = /^@unindexed not expression "\{http\.request\.orig_uri\} in \[([^\]]*)\]"$/.exec(lines[0]!);
    expect(match, `条件の形が違う: ${lines[0]}`).not.toBeNull();

    const listed = match![1]!.split(',').map((item) => item.trim().replace(/^'(.*)'$/, '$1'));
    expect(listed).toEqual(['/', ...SITE_PAGES.map((page) => page.href)]);
  });

  it('Given 玄関の index.html / When meta robots を探す / Then 無い（5 つの経路と /?room= が同じファイル。正本は見出しの 1 か所）', () => {
    const html = readFileSync(path.join(REPO_ROOT, 'apps/landing/index.html'), 'utf8');
    const doc = new DOMParser().parseFromString(html, 'text/html');
    expect(doc.querySelectorAll('meta[name="robots" i]')).toHaveLength(0);
  });
});
