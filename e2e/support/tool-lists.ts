/**
 * E2E が期待値に使う道具の一覧（#856）。顔ぶれは同期サーバーの一覧（`tool-id.ts`）から字で読む。
 *
 * 監査の読み取り（`scripts/lib/tools.mjs`）は取り込まない。パッケージの外への相対 import は依存の向きの監査が禁じる。
 * **読めない形は、一部を返さずに投げる**（黙って減ると、期待値も一緒に減る）。
 *
 * **玄関の定義（`apps/landing/src/tools.ts`）からは数えない。** 期待値を画面と同じ一覧から導くと、
 * 札が定義から落ちても緑になる。
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

/** `tool-id.ts` のソースから、道具の ID を並び順で返す。過不足・重複・読めない定数は投げる。 */
export function parseToolIds(text: string): string[] {
  const source = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const declared = [...source.matchAll(/\bconst (TOOL_\w+)/g)].map((m) => m[1]!).filter((name) => name !== 'TOOL_HUB' && name !== 'TOOL_IDS');
  const spellings = new Map([...source.matchAll(/^export const (TOOL_\w+) = "([a-z][a-z0-9-]*)";/gm)].map((m) => [m[1]!, m[2]!]));
  const list = /^export const TOOL_IDS = \[([^\]]*)\] as const;/m.exec(source)?.[1] ?? '';
  const names = list.split(',').map((name) => name.trim()).filter((name) => name !== '');
  if (names.length === 0 || names.length !== declared.length || spellings.size !== declared.length) throw new Error('道具の一覧（tool-id.ts）を読めません');
  const ids = names.map((name) => {
    const id = spellings.get(name);
    if (id === undefined) throw new Error(`道具の一覧（tool-id.ts）に、読めない定数があります: ${name}`);
    return id;
  });
  if (new Set(ids).size !== ids.length) throw new Error('道具の一覧（tool-id.ts）に、同じ道具が 2 回あります');
  return ids;
}

export const TOOL_IDS: readonly string[] = parseToolIds(
  readFileSync(path.resolve(import.meta.dirname, '../../apps/tasuki-sync/src/application/tool-id.ts'), 'utf8'),
);

/** 道具の公開パス。 */
export const TOOL_PATHS: readonly string[] = TOOL_IDS.map((id) => `/${id}/`);

/** 玄関の札に載せない道具（#725）。札でなく小道具として置く。 */
const OFF_HAND_IDS: readonly string[] = ['dice'];

/** 玄関の札の枚数。 */
export const CARD_COUNT = TOOL_IDS.filter((id) => !OFF_HAND_IDS.includes(id)).length;
