import { existsSync } from 'node:fs';
import path from 'node:path';

/**
 * リポジトリルートを上方向に探す（#738）。jsdom では `import.meta.url` が file スキームにならず `fileURLToPath` が使えないため、
 * 実行時のカレントから遡って `deploy/` と `apps/` が揃う場所を見つける（`caddy-fragment-order.test.ts` と同じ形）。
 */
export function findRepoRoot(from: string = process.cwd()): string {
  let dir = from;
  for (;;) {
    if (existsSync(path.join(dir, 'deploy')) && existsSync(path.join(dir, 'apps'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error(`リポジトリルートが見つからない（${from} から探索）`);
    dir = parent;
  }
}
