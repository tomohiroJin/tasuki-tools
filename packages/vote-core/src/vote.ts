/**
 * 投票の状態の遷移（#573・設計 §4）。
 *
 * **表現は直接遷移関数＋`Result`**（checkin-core と同じ）。時計・乱数は使わない。
 * **状態が変わらないときは同じ参照を返す**。同期サーバーは参照の比較で「配るか」を決める。
 * **`seq` がいまの投票と違う操作は、何もせず同じ参照を `ok` で返す**（古い画面からの操作の取り違えの防止）。
 */
import { err, ok, type Result } from "neverthrow";
import type { VoteError } from "./errors.js";
import { MAX_OPTION_LENGTH, MAX_OPTIONS, MAX_QUESTION_LENGTH, MIN_OPTIONS } from "./limits.js";
import type { SeatInput } from "./projection.js";
import type { Poll, Visibility, VoteState } from "./types.js";

const fail = <C extends VoteError["code"]>(code: C): Result<never, VoteError<C>> => err({ code });

const within = (s: string, max: number): boolean => s.length >= 1 && s.length <= max;

/** 前後の空白を落とした選択肢が、個数・長さ・互いに違うことを満たすか */
function validOptions(options: readonly string[]): boolean {
  if (options.length < MIN_OPTIONS || options.length > MAX_OPTIONS) return false;
  if (!options.every((o) => within(o, MAX_OPTION_LENGTH))) return false;
  return new Set(options).size === options.length;
}

/**
 * 投票を始める。前後の空白を落としてから検証する。投票中は拒み、締め切った投票があれば置き換える。
 */
export function openPoll(
  s: VoteState,
  input: {
    question: string;
    options: readonly string[];
    multiple: boolean;
    visibility: Visibility;
    openedByName: string;
  },
): Result<VoteState, VoteError<"VOTE_ALREADY_OPEN" | "VOTE_INVALID_QUESTION" | "VOTE_INVALID_OPTIONS">> {
  if (s.poll?.status === "open") return fail("VOTE_ALREADY_OPEN");
  const question = input.question.trim();
  // 問いは空でもよい（#765: 問い無しでひな形を押すだけで始められる）。上限だけを守る
  if (question.length > MAX_QUESTION_LENGTH) return fail("VOTE_INVALID_QUESTION");
  const options = input.options.map((o) => o.trim());
  if (!validOptions(options)) return fail("VOTE_INVALID_OPTIONS");
  const seq = s.lastSeq + 1;
  const poll: Poll = {
    seq,
    question,
    options,
    multiple: input.multiple,
    visibility: input.visibility,
    openedByName: input.openedByName,
    status: "open",
    ballots: new Map(),
  };
  return ok({ poll, lastSeq: seq });
}

/** 選び方を検証して昇順に揃える。型に合わなければ null */
function normalizeChoices(poll: Poll, choices: readonly number[]): number[] | null {
  if (choices.length === 0) return null;
  if (!poll.multiple && choices.length !== 1) return null;
  if (!choices.every((c) => Number.isInteger(c) && c >= 0 && c < poll.options.length)) return null;
  const sorted = [...new Set(choices)].sort((a, b) => a - b);
  return sorted.length === choices.length ? sorted : null;
}

const sameChoices = (a: readonly number[] | undefined, b: readonly number[]): boolean =>
  a !== undefined && a.length === b.length && a.every((x, i) => x === b[i]);

/** 票を入れる（入れ直しは前の票を置き換える）。同じ票なら同じ参照 */
export function castVote(
  s: VoteState,
  input: { seq: number; voterId: string; choices: readonly number[] },
): Result<VoteState, VoteError<"VOTE_NO_POLL" | "VOTE_CLOSED" | "VOTE_INVALID_CHOICES">> {
  const poll = s.poll;
  if (poll === null) return fail("VOTE_NO_POLL");
  if (poll.seq !== input.seq) return ok(s);
  if (poll.status === "closed") return fail("VOTE_CLOSED");
  const choices = normalizeChoices(poll, input.choices);
  if (choices === null) return fail("VOTE_INVALID_CHOICES");
  if (sameChoices(poll.ballots.get(input.voterId), choices)) return ok(s);
  const ballots = new Map(poll.ballots);
  ballots.set(input.voterId, choices);
  return ok({ ...s, poll: { ...poll, ballots } });
}

/**
 * 締め切る。`seats` から在席の人と入れ終えたかを写す（凍結）。
 * **記名のときだけ**、票を持つ人の名前を写す（在席でなくても名簿にいれば）。匿名ではキーごと作らない。
 * 締め切り済みの同じ投票をもう一度締め切るのは、ほぼ同時に 2 人が押した形なので、失敗にせず同じ参照を返す（#573 の /code-review）
 */
export function closePoll(
  s: VoteState,
  input: { seq: number; seats: readonly SeatInput[] },
): Result<VoteState, VoteError<"VOTE_NO_POLL">> {
  const poll = s.poll;
  if (poll === null) return fail("VOTE_NO_POLL");
  if (poll.seq !== input.seq || poll.status === "closed") return ok(s);
  const closedSeats = input.seats
    .filter((x) => x.present)
    .map((x) => ({ id: x.id, name: x.name, voted: poll.ballots.has(x.id) }));
  const closed: Poll = { ...poll, status: "closed", closedSeats };
  if (poll.visibility === "anonymous") return ok({ ...s, poll: closed });
  const closedNames = new Map(
    input.seats.filter((x) => poll.ballots.has(x.id)).map((x) => [x.id, x.name] as const),
  );
  return ok({ ...s, poll: { ...closed, closedNames } });
}

/**
 * 名簿に居ない人の票を落とす。**open の間だけ**（締め切った結果は凍らせる）。何も落ちなければ同じ参照
 */
export function prune(s: VoteState, knownIds: ReadonlySet<string>): VoteState {
  const poll = s.poll;
  if (poll === null || poll.status !== "open") return s;
  const kept = [...poll.ballots].filter(([id]) => knownIds.has(id));
  if (kept.length === poll.ballots.size) return s;
  return { ...s, poll: { ...poll, ballots: new Map(kept) } };
}
