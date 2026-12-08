import type { RosterRoom } from '@tasuki/room-core';

/**
 * 道具ごとの在席の人数（#739）。名簿の参加者のうち、`tools` にその道具の ID を持つ人を数える。
 * `tools` はサーバーが接続から作る（切断中の人は数に入らない）。知らない綴りもそのまま数える（隠さない）。
 * 名簿が無いときは空（どの道具も 0 と読む）。
 */
export function presenceCounts(roster: RosterRoom | null): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const participant of roster?.participants ?? []) {
    for (const id of participant.tools) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

/** 在席の文言。0 人（以下）のときは null（何も描かない）。 */
export function presenceLabel(count: number): string | null {
  return count > 0 ? `${count} 人がいます` : null;
}
