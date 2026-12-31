/**
 * 送ったコマンドの返事か（#573 の /code-review）。
 *
 * `vote` フレームは、自分のコマンドの返事のほかに、名簿の変化（入退室・改名・玄関への移動）や他の人の操作でも届く。
 * どのフレームでも「送信中」を下ろすと、返事の前に同じボタンを押し直せてしまう（二度目は `VOTE_ALREADY_OPEN` などで拒まれ、
 * いま自分が始めた投票に対して失敗の文が出る）。そこで、**フレームが自分のコマンドの結果を映したときだけ**返事とみなす。
 *
 * - 始める: 送ったときより新しい投票（seq が大きい）が載った
 * - 入れる: 自分の票が送った票（昇順に揃えた形）になった。または、その投票がもう入れられない（開票された・別の投票になった・無くなった）
 * - 開票する: その投票が開票された。または、別の投票になった・無くなった
 * - 順を一覧に戻す（#423）: その投票の順が戻っている（`applied`）。または、別の投票になった・無くなった。
 *   2 回目は送る前から戻っているので、送った後に届いた `vote` フレームで下ろす（名簿の変化のフレームで早く下りるのは害が無い）
 *
 * 失敗（error フレーム）と入り直し（`room.joined`）は、ここを通さずに下ろす（`use-vote-sync.ts`）。
 */
import type { PollView } from '@tasuki/vote-core';

export type SentCommand =
  | { readonly command: 'open' }
  | { readonly command: 'cast'; readonly seq: number; readonly choices: readonly number[] }
  | { readonly command: 'close'; readonly seq: number }
  | { readonly command: 'apply'; readonly seq: number };

export type Pending =
  | { readonly command: 'open'; readonly afterSeq: number }
  | { readonly command: 'cast'; readonly seq: number; readonly choices: readonly number[] }
  | { readonly command: 'close'; readonly seq: number }
  | { readonly command: 'apply'; readonly seq: number };

/** 送った時点の見え方から、返事を見分ける手がかりを作る。 */
export function pendingFor(sent: SentCommand, current: PollView | null): Pending {
  switch (sent.command) {
    case 'open':
      return { command: 'open', afterSeq: current?.seq ?? 0 };
    case 'cast':
      return { command: 'cast', seq: sent.seq, choices: [...sent.choices].sort((a, b) => a - b) };
    case 'close':
      return { command: 'close', seq: sent.seq };
    case 'apply':
      return { command: 'apply', seq: sent.seq };
  }
}

/** 届いた見え方が、送ったコマンドの返事か。 */
export function isReplyTo(pending: Pending, poll: PollView | null): boolean {
  switch (pending.command) {
    case 'open':
      return poll !== null && poll.seq > pending.afterSeq;
    case 'cast':
      if (poll === null || poll.seq !== pending.seq || poll.status === 'closed') return true;
      return sameChoices(poll.yourChoices, pending.choices);
    case 'close':
      return poll === null || poll.seq !== pending.seq || poll.status === 'closed';
    case 'apply':
      return poll === null || poll.seq !== pending.seq || poll.applied === true;
  }
}

function sameChoices(stored: readonly number[] | null, sent: readonly number[]): boolean {
  return stored !== null && stored.length === sent.length && stored.every((choice, i) => choice === sent[i]);
}
