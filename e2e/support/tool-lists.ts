/**
 * E2E が期待値に使う道具の一覧（#856）。顔ぶれは同期サーバーの一覧（`tool-id.ts`）から字で読む。
 *
 * **玄関の定義（`apps/landing/src/tools.ts`）からは数えない。** 期待値を画面と同じ一覧から導くと、
 * 札が定義から落ちても緑になる。
 */
import path from 'node:path';
import { readToolIds } from '../../scripts/lib/tools.mjs';

export const TOOL_IDS: readonly string[] = readToolIds(path.resolve(import.meta.dirname, '../..'));

/** 道具の公開パス。 */
export const TOOL_PATHS: readonly string[] = TOOL_IDS.map((id) => `/${id}/`);

/** 玄関の札に載せない道具（#725）。札でなく小道具として置く。 */
const OFF_HAND_IDS: readonly string[] = ['dice'];

/** 玄関の札の枚数。 */
export const CARD_COUNT = TOOL_IDS.filter((id) => !OFF_HAND_IDS.includes(id)).length;
