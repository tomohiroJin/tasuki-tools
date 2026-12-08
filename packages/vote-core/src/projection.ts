/**
 * 受け手ごとの投影（#573・設計 §5.3）。伏せるのは「サーバーが送らない」ことで守る（`docs/adr/0041` 決定 2・3）。
 */
import type { Poll, Visibility, VoteState } from "./types.js";

export interface SeatInput {
  readonly id: string;
  readonly name: string;
  /** この道具に在席しているか */
  readonly present: boolean;
}

export interface VoterView {
  readonly id: string;
  readonly name: string;
  readonly voted: boolean;
}

export interface TallyView {
  readonly count: number;
  /** 記名のときだけ（匿名ではキーごと持たない） */
  readonly names?: readonly string[];
}

export interface ResultView {
  readonly ballots: number;
  readonly tallies: readonly TallyView[];
}

export interface PollView {
  readonly seq: number;
  readonly question: string;
  readonly options: readonly string[];
  readonly multiple: boolean;
  readonly visibility: Visibility;
  readonly openedByName: string;
  readonly status: "open" | "closed";
  readonly voters: readonly VoterView[];
  readonly votedCount: number;
  readonly voterCount: number;
  readonly yourChoices: readonly number[] | null;
  /** closed のときだけ */
  readonly result?: ResultView;
}

export interface VoteView {
  readonly you: string;
  readonly poll: PollView | null;
}

/**
 * 締め切った結果。**選択肢の順**に数える。記名は `closedNames` の並び（締め切った時点の seats の順）で名前を写し、
 * 匿名は `names` のキーごと作らない。seats の入力には依らない（結果を凍らせる）
 */
function resultOf(poll: Poll): ResultView {
  const holders = (i: number): string[] => [...poll.ballots].filter(([, c]) => c.includes(i)).map(([id]) => id);
  const tallies = poll.options.map((_, i): TallyView => {
    const ids = holders(i);
    if (poll.visibility === "anonymous") return { count: ids.length };
    const names = [...(poll.closedNames ?? [])].filter(([id]) => ids.includes(id)).map(([, name]) => name);
    return { count: ids.length, names };
  });
  return { ballots: poll.ballots.size, tallies };
}

/**
 * 見ている人ごとの写し。
 *
 * - open: `voters` は seats のうち在席の人。**他人の票の中身は載せず**、`yourChoices` は見ている人の票だけ。`result` のキーを作らない
 * - closed: `voters`・数は締め切った時点の写し（`closedSeats`）。`result` を足す
 */
export function toView(s: VoteState, viewerId: string, seats: readonly SeatInput[]): VoteView {
  const poll = s.poll;
  if (poll === null) return { you: viewerId, poll: null };
  const voters: readonly VoterView[] =
    poll.status === "closed"
      ? (poll.closedSeats ?? [])
      : seats.filter((x) => x.present).map((x) => ({ id: x.id, name: x.name, voted: poll.ballots.has(x.id) }));
  const head: PollView = {
    seq: poll.seq,
    question: poll.question,
    options: poll.options,
    multiple: poll.multiple,
    visibility: poll.visibility,
    openedByName: poll.openedByName,
    status: poll.status,
    voters,
    votedCount: voters.filter((x) => x.voted).length,
    voterCount: voters.length,
    yourChoices: poll.ballots.get(viewerId) ?? null,
  };
  if (poll.status === "open") return { you: viewerId, poll: head };
  return { you: viewerId, poll: { ...head, result: resultOf(poll) } };
}
