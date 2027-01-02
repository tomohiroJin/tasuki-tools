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
  skippedText,
  startedByHeading,
  templateHeading,
} from './copy';
import { templateOf } from './templates';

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

/** 問いが空のときの見出し。ひな形と同じ候補ならその名前、そうでなければ始めた人の名前（読み上げの名前にもなるので、空の見出しは作らない） */
export function pollHeading(poll: Pick<PollView, 'question' | 'options' | 'openedByName'>): { text: string; questionless: boolean } {
  if (poll.question !== '') return { text: poll.question, questionless: false };
  const template = templateOf(poll.options);
  return { text: template === undefined ? startedByHeading(poll.openedByName) : templateHeading(template.title), questionless: true };
}

const sameSet = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && [...a].sort((x, y) => x - y).every((x, i) => x === [...b].sort((p, q) => p - q)[i]);

/** 候補の行の状態。送った票と同じ選びの行は cast、選んだがまだ送っていない（または選び直した）行は selected、選んでいなければ none */
export function rowState(index: number, selected: readonly number[], yourChoices: readonly number[] | null): 'cast' | 'selected' | 'none' {
  if (!selected.includes(index)) return 'none';
  return yourChoices !== null && sameSet(selected, yourChoices) ? 'cast' : 'selected';
}

/** 送る側の状態。選んでいない(pick)・選んだ(ready)・送った票と同じ(cast)・送った後に選び直した(changed) */
export function castStatus(selected: readonly number[], yourChoices: readonly number[] | null): 'pick' | 'ready' | 'cast' | 'changed' {
  if (yourChoices === null) return selected.length === 0 ? 'pick' : 'ready';
  return sameSet(selected, yourChoices) ? 'cast' : 'changed';
}

/**
 * まだ票になっていない選び（#974）。「入れる」を押していない選びがあるときだけ返す: まだ 1 回も入れていない(first)・
 * 入れた後に選びを変えた(changed)。何も選んでいない（持ち票の 0 票を含む）ときは null（知らせるものが無い）。
 * 手元の選びはサーバーへ送らないので、この判定は画面にしか無い
 */
export function uncastSelection(selected: readonly number[], yourChoices: readonly number[] | null): 'first' | 'changed' | null {
  if (selected.length === 0) return null;
  const status = castStatus(selected, yourChoices);
  if (status === 'ready') return 'first';
  return status === 'changed' ? 'changed' : null;
}

/** 順を一覧に戻した時に入れなかった候補の一言（#423）。全部の名前を並べ、幅に収まらない分は画面が「…」で切る */
export function skippedNotice(titles: readonly string[]): string {
  return skippedText(titles.join(LIST_SEPARATOR), titles.length);
}
