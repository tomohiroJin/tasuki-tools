/**
 * 投票の見せ方の純粋な判断（#573・設計 §4.3・§4.4）。
 *
 * 伏せるのは**サーバーが送らない**ことで守る（`docs/adr/0041`）。画面は受けた写しのまま描くが、
 * 投票中に誤って `result` が載っていても開票前は描かない（`isClosed`）。
 */
import type { PollView, TallyView } from '@tasuki/vote-core';
import {
  ALL_VOTED_SUFFIX,
  CLOSED_NO_VOTES_ANNOUNCEMENT,
  LIST_SEPARATOR,
  closedTopAnnouncement,
  progressText,
} from './copy';

/** 開票した（結果を描いてよい）か。状態が closed で、結果を持つときだけ */
export function isClosed(poll: PollView): boolean {
  return poll.status === 'closed' && poll.result !== undefined;
}

/** 最多の候補の添字（候補の順）。同数は全部。0 票には付けない */
export function topIndexes(tallies: readonly Pick<TallyView, 'count'>[]): number[] {
  const max = Math.max(0, ...tallies.map((t) => t.count));
  if (max === 0) return [];
  return tallies.flatMap((t, i) => (t.count === max ? [i] : []));
}

/** 横棒の長さ（入れた人のうち、その候補に入れた人の割合。0〜100 の整数） */
export function sharePercent(count: number, ballots: number): number {
  return ballots === 0 ? 0 : Math.round((count / ballots) * 100);
}

/** 在席している全員が入れ終えた（在席が 0 人なら偽） */
export function allVoted(poll: PollView): boolean {
  return poll.voterCount > 0 && poll.votedCount === poll.voterCount;
}

/** 選んだ添字を候補の名前の並びにする */
export function choicesText(options: readonly string[], choices: readonly number[]): string {
  return choices.flatMap((i) => (options[i] === undefined ? [] : [options[i]])).join(LIST_SEPARATOR);
}

/** 投票中の読み上げ（N 人中 M 人。全員なら添える） */
export function progressAnnouncement(poll: PollView): string {
  return progressText(poll.voterCount, poll.votedCount) + (allVoted(poll) ? ALL_VOTED_SUFFIX : '');
}

/** 開票の読み上げ（最多の候補と票数。0 票なら入れた人がいない） */
export function closedAnnouncement(poll: PollView): string {
  const tallies = poll.result?.tallies ?? [];
  const top = topIndexes(tallies);
  if (top.length === 0) return CLOSED_NO_VOTES_ANNOUNCEMENT;
  return closedTopAnnouncement(choicesText(poll.options, top), tallies[top[0]!]!.count);
}
