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
  /** 持ち票で記名のときだけ: 名前ごとの票数（匿名ではキーごと持たない） */
  readonly voters?: readonly { readonly name: string; readonly count: number }[];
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
  /** 持ち票の投票のときだけ */
  readonly dots?: number;
  readonly visibility: Visibility;
  readonly openedByName: string;
  readonly status: "open" | "closed";
  readonly voters: readonly VoterView[];
  readonly votedCount: number;
  readonly voterCount: number;
  readonly yourChoices: readonly number[] | null;
  /** closed のときだけ */
  readonly result?: ResultView;
  /** 順をお題の一覧などへ戻せる投票のときだけ（締め切った持ち票で鍵がある）。そうでなければキーごと無い */
  readonly canApply?: boolean;
  /** canApply のときだけ: この投票の順をもう戻した */
  readonly applied?: boolean;
  /** applied が真のときだけ: 戻した時に一覧と結べなかった候補の添字（票の多い順。無ければ空） */
  readonly skipped?: readonly number[];
}

export interface VoteView {
  readonly you: string;
  readonly poll: PollView | null;
}

/** 持ち票の投票のその候補の票数は、同じ添字の個数 */
const given = (poll: Poll, id: string, i: number): number =>
  (poll.ballots.get(id) ?? []).filter((c) => c === i).length;

const countOf = (poll: Poll, i: number): number =>
  [...poll.ballots.keys()].reduce((sum, id) => sum + given(poll, id, i), 0);

/** 順を戻せる投票か（締め切った持ち票の投票で、鍵のある候補がある）。画面はこの判定を写さない */
export function canApplyPoll(poll: Poll): boolean {
  return poll.status === "closed" && poll.dots !== undefined && (poll.optionKeys ?? []).some((k) => k !== null);
}

/** 締め切った投票の候補を、票の多い順（同数は候補の順）に。`index` は候補の添字、鍵の無い候補は `null`。投票中は空 */
export function rankedOptions(poll: Poll): { index: number; key: string | null; title: string; count: number }[] {
  if (poll.status !== "closed") return [];
  const tallies = poll.options.map((_, i) => ({ count: countOf(poll, i) }));
  return rankedIndexes(tallies).map((index) => ({
    index,
    key: poll.optionKeys?.[index] ?? null,
    title: poll.options[index]!,
    count: tallies[index]!.count,
  }));
}

/**
 * 締め切った結果。**選択肢の順**に数える。記名は `closedNames` の並び（締め切った時点の seats の順）で名前を写し、
 * 匿名は `names` のキーごと作らない。seats の入力には依らない（結果を凍らせる）
 */
function resultOf(poll: Poll): ResultView {
  const tallies = poll.options.map((_, i): TallyView => {
    const count = countOf(poll, i);
    if (poll.visibility === "anonymous") return { count };
    const holders = [...(poll.closedNames ?? [])].filter(([id]) => given(poll, id, i) > 0);
    const names = holders.map(([, name]) => name);
    if (poll.dots === undefined) return { count, names };
    return { count, names, voters: holders.map(([id, name]) => ({ name, count: given(poll, id, i) })) };
  });
  return { ballots: poll.ballots.size, tallies };
}

/**
 * 票の多い順の添字。同数は候補の順。**結果（tallies）の並びは変えない**（添字で候補・自分の票と対応する）。
 * 並べ替えるのは表示する側だけ
 */
export function rankedIndexes(tallies: readonly { readonly count: number }[]): number[] {
  const countAt = (i: number): number => tallies[i]?.count ?? 0;
  return tallies.map((_, i) => i).sort((a, b) => countAt(b) - countAt(a) || a - b);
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
    ...(poll.dots === undefined ? {} : { dots: poll.dots }),
    visibility: poll.visibility,
    openedByName: poll.openedByName,
    status: poll.status,
    voters,
    votedCount: voters.filter((x) => x.voted).length,
    voterCount: voters.length,
    yourChoices: poll.ballots.get(viewerId) ?? null,
  };
  if (poll.status === "open") return { you: viewerId, poll: head };
  const applied = s.appliedSeq === poll.seq;
  const apply = canApplyPoll(poll) ? { canApply: true, applied, ...(applied ? { skipped: s.skipped } : {}) } : {};
  return { you: viewerId, poll: { ...head, result: resultOf(poll), ...apply } };
}
