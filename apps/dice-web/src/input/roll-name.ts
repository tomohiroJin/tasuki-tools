/**
 * `dice.roll` に載せる名前を作る（#919）。純粋。
 *
 * 同期サーバーは表示名と同じ規則で整えてから上限を見て、超えれば振り自体を拒む。整えると長くなる字（`…` → `...`）があるので、
 * 同じ整えを先に掛けて上限で切り、保存したパターンが振れなくならないようにする。
 */
import { MAX_ROLL_NAME } from '@tasuki/dice-core';
import { normalizeDisplayName, rendersAsNothing } from '@tasuki/room-core';

export function wireRollName(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined;
  const name = [...normalizeDisplayName(raw)].slice(0, MAX_ROLL_NAME).join('').trim();
  return rendersAsNothing(name) ? undefined : name;
}
