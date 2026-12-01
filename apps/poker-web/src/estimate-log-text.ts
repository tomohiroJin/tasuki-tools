import type { EstimateGroupView } from '@tasuki/poker-core';
import { cardLabel } from './card-label';
import {
  ESTIMATE_EXPORT_POINTS,
  ESTIMATE_LOG_HEADING,
  ESTIMATE_NO_POINTS,
  ESTIMATE_OPEN,
  attemptLabel,
  estimateTitle,
} from './estimate-copy';

type Entry = EstimateGroupView['entries'][number];

/**
 * 1 回ぶんの時刻を字にする関数。端末の時間帯を読むので、純粋判断のここでは持たず、
 * 呼ぶ側（画面）が `platform/entry-time.ts` の `estimateEntryTime` を渡す（#723）。
 */
export type EntryTimeText = (at: number) => string;

export function estimateEntryCounts(counts: Entry['counts']): string {
  return counts.map((c) => cardLabel(c.card) + '×' + c.count).join(' ');
}

/** 画面と同じ順と題で、今ある記録をすべて書き出す。 */
export function estimateLogMarkdown(groups: readonly EstimateGroupView[], entryTime: EntryTimeText): string {
  const sections = [...groups].reverse().map((group) => {
    // GFM の自動リンクがエスケープ済みの文字を URL として飲み込まないようにする。
    const title = estimateTitle(group.item, group.id).replace(/[\\\x60*_[\]<>#~&!.:@]/g, '\\$&');
    const points = group.open ? ESTIMATE_OPEN
      : group.points === null ? ESTIMATE_NO_POINTS
      : ESTIMATE_EXPORT_POINTS + ': ' + group.points;
    const entries = [...group.entries].reverse().map((entry) =>
      '- ' + [attemptLabel(entry.attempt), entryTime(entry.at), estimateEntryCounts(entry.counts)].join(' '));
    return ['### ' + title, points, ...entries].join('\n');
  });
  return ['## ' + ESTIMATE_LOG_HEADING, ...sections].join('\n\n');
}
