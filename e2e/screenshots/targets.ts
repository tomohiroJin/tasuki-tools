/**
 * 撮影の表（`targets.json`）を読む側（#806）。JSON は `scripts/lib/ci-screens.mjs`（どのアプリを撮るかの判定）と共有する正本。
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '../harness/paths';

export interface ScreenTarget {
  readonly app: string;
  readonly paths: readonly string[];
}

export interface ScreenTargets {
  readonly apps: readonly ScreenTarget[];
  readonly shared: readonly string[];
  readonly notScreens: readonly string[];
}

export function loadScreenTargets(): ScreenTargets {
  return JSON.parse(readFileSync(path.join(REPO_ROOT, 'e2e/screenshots/targets.json'), 'utf8')) as ScreenTargets;
}

/**
 * 撮るアプリを環境変数 `TASUKI_SHOT_APPS`（カンマ区切り・`all` で全部）から決める。
 * **知らない名前は落とす**（綴りの違いで、黙って何も撮らずに緑になるのを避ける）。
 */
export function resolveShotApps(env: Record<string, string | undefined>, known: readonly string[]): readonly string[] {
  const raw = env['TASUKI_SHOT_APPS']?.trim();
  if (raw === undefined || raw === '' || raw === 'all') return known;
  const wanted = raw.split(',').map((s) => s.trim()).filter((s) => s !== '');
  const unknown = wanted.filter((a) => !known.includes(a));
  if (unknown.length > 0) {
    throw new Error(`TASUKI_SHOT_APPS に知らないアプリがあります: ${unknown.join(', ')}（表: ${known.join(', ')}）`);
  }
  return known.filter((a) => wanted.includes(a));
}
