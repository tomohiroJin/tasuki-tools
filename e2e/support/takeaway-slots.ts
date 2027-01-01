/**
 * 持ち帰り箱の枠（道具と枠の綴りの組）を、画面のソースから読む（#956）。
 * 箱の節の上限（`MAX_TAKEAWAY_SECTIONS`）が、全部の枠より小さくならないかを比べるための一覧。
 * **読めない書き方は投げる**（数え落とすと、比べても緑になる）。
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..');

const sourcesOf = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.tsx?$/.test(file))
    .map((file) => readFileSync(path.join(dir, file), 'utf8'));

/** checkin の枠は、やり方の側（`side`）ごと */
function checkinSides(): string[] {
  const methods = readFileSync(path.join(ROOT, 'packages/checkin-core/src/methods.ts'), 'utf8');
  return [...new Set([...methods.matchAll(/\bside: ["'](\w+)["']/g)].map((m) => m[1]!))];
}

function slotsOf(expression: string, sources: readonly string[]): string[] {
  const literal = /^"([a-z0-9-]+)"$/.exec(expression)?.[1];
  if (literal !== undefined) return [literal];
  if (expression === '{METHODS[method].side}' && checkinSides().length > 0) return checkinSides();
  const name = /^\{([A-Z_]+)\}$/.exec(expression)?.[1];
  const value = name && sources.map((s) => new RegExp(`const ${name} = '([a-z0-9-]+)'`).exec(s)?.[1]).find(Boolean);
  if (value) return [value];
  throw new Error(`持ち帰りの枠を読めません: slot=${expression}`);
}

/**
 * 箱の節の上限。パッケージの外は相対で取り込めない（依存の向きの監査）ので、宣言の行を字で読む（`tool-lists.ts` と同じ形）
 */
export function maxTakeawaySections(): number {
  const source = readFileSync(path.join(ROOT, 'packages/room-core/src/takeaway.ts'), 'utf8');
  const value = /^export const MAX_TAKEAWAY_SECTIONS = (\d+);$/m.exec(source)?.[1];
  if (value === undefined) throw new Error('持ち帰りの節の上限を読めません');
  return Number(value);
}

/** `道具/枠` の一覧（重なりは 1 つ） */
export function takeawaySlots(): string[] {
  const apps = path.join(ROOT, 'apps');
  const found = new Set<string>();
  for (const app of readdirSync(apps).filter((name) => name.endsWith('-web'))) {
    const sources = sourcesOf(path.join(apps, app, 'src'));
    for (const source of sources) {
      for (const [tag] of source.matchAll(/<TakeawayPutButton\b[^>]*?\/>/g)) {
        const expression = /\bslot=("[^"]*"|\{[^}]*\})/.exec(tag)?.[1];
        if (expression === undefined) throw new Error(`持ち帰りの枠を読めません: ${app}`);
        for (const slot of slotsOf(expression, sources)) found.add(`${app.replace(/-web$/, '')}/${slot}`);
      }
    }
  }
  return [...found].sort();
}
