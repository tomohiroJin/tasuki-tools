/**
 * あみだくじの状態と遷移（#735・設計 §4）。直接遷移関数 ＋ `Result`（`docs/adr/0016` 決定 1）。
 *
 * - 時計（`nowMs`）と乱数（`random`）は引数で受け、環境から読まない（`scripts/audit-domain-side-effects.mjs`）
 * - **横線は始める時に引き、選ぶ段から全員へ配る**（#764・ADR 0042 の追記）。横線は公開の情報
 * - **下の位置 → 行き先の対応（τ）**: 行き先を**伏せない**回は、始める時に引いて選ぶ段から全員へ配る（#784）。
 *   **伏せる**回は、全部の縦線が埋まった遷移の中で初めて引く（#764。選んでいる間は状態に無い）。引き直さない
 * - **用意（行き先・割り振る人・伏せる）は状態に持ち**（`draft.ts`）、始めるは共有の用意の版（`rev`）から始める（#784）
 * - **ゲスト（ルームにいない人・#786）は用意に載り、始めたとき割り振る人に加わる。** ゲストは自分で選べない。
 *   ルームにいる割り振る人が全員選び終えた時点（ルームにいる人が居なければ始めた時点）で、残りの縦線を「ランダムに当てはめる」と同じ引き方でゲストへ当てる
 * - 失敗は投げずに `Result` で返す。失敗したときに状態は変わらない
 */
import { err, ok, type Result } from "neverthrow";
import type { AmidaError } from "./errors.js";
import { buildRungs, drawPermutation, revealDurationMs, trace, type Ladder } from "./ladder.js";
import { expandDestinations, INITIAL_DRAFT, type AmidaDraft } from "./draft.js";
import { MAX_DESTINATION_LENGTH, MAX_LINES, MIN_LINES } from "./limits.js";
import { drawIndex, type RandomSource } from "./random.js";

export interface Person {
  readonly id: string;
  readonly name: string;
}

export type RoundPhase = "picking" | "revealed";

/** 開いたときに決まる中身（選んでいる間は存在しない） */
export interface RevealResult {
  /** `permutation[line]` = その縦線が着く行き先の番号（= `slots[横線をたどった下の位置]`） */
  readonly permutation: readonly number[];
  /** `slots[下の位置]` = その位置の行き先の番号（τ。全部の縦線が埋まった時に引く） */
  readonly slots: readonly number[];
  /** `drawnOwners[slot]` = くじで決まった、行き先 `slot` の担当の id */
  readonly drawnOwners: readonly string[];
  /** `owners[slot]` = 手直しの後の担当の id */
  readonly owners: readonly string[];
  /** 開いた時刻（単調時計）。wire に載せない */
  readonly revealedAt: number;
  readonly durationMs: number;
}

interface RoundBase {
  readonly seq: number;
  /** 名前は始めた時点の写し */
  readonly startedBy: Person;
  /** 行き先を伏せるか */
  readonly hidden: boolean;
  /** 横線。始める時に引く（公開の情報）。たどった先が縦線ごとの下の位置 */
  readonly ladder: Ladder;
  /**
   * τ（`slots[下の位置]` = 行き先の番号）。**伏せない回は始める時に引く**（選ぶ段から全員へ配る）。
   * 伏せる回は null で、全部の縦線が埋まった時に引く（引いた値は `reveal.slots` にだけ入る）
   */
  readonly slots: readonly number[] | null;
  /** 長さは縦線の本数。足りない分は `null`（当番なし） */
  readonly destinations: readonly (string | null)[];
  /** 割り振る人（ルームにいる人 → ゲストの順）。名前は始めた時点の写し */
  readonly members: readonly Person[];
  /**
   * `members` のうちゲスト（ルームにいない人）の ID。ゲストは自分で選べない（`claim` は拒む）。
   * ルームにいる割り振る人が全員選び終えた時点で、残りの縦線を `settle` がゲストへ当てはめる（#786）
   */
  readonly guestIds: readonly string[];
  /** 縦線ごとの持ち主の id。長さは縦線の本数 */
  readonly claims: readonly (string | null)[];
}

export interface PickingRound extends RoundBase {
  readonly phase: "picking";
}

export interface RevealedRound extends RoundBase {
  readonly phase: "revealed";
  readonly reveal: RevealResult;
}

export type Round = PickingRound | RevealedRound;

export interface AmidaState {
  /** 最後に始めた回の番号（やり直しても戻らない） */
  readonly seq: number;
  readonly round: Round | null;
  /** 共有の用意。回が進んでいる間も残る（やり直すと前の回を始めた時の内容がそのまま出る） */
  readonly draft: AmidaDraft;
}

export const INITIAL_AMIDA_STATE: AmidaState = { seq: 0, round: null, draft: INITIAL_DRAFT };

export interface StartInput {
  /** 画面に出ていた用意の版。共有の用意の版と違えば始めない */
  readonly rev: number;
  /**
   * 始める人の画面に出ていた、割り振る人の ID（並びは問わない）。サーバーが導いた顔ぶれと集合で比べ、違えば `AMIDA_DRAFT_CHANGED`。
   * 名簿の変化（開いている人・外した人が抜けて戻る）では版は進まないので、版だけでは顔ぶれの違いが見えない。
   * 境界のスキーマ（`amida.start`）が必須にする。無いときは比べない（核の試験・内部の呼び出し用）
   */
  readonly members?: readonly string[];
}

export interface StartContext {
  readonly random: RandomSource;
  readonly by: Person;
  /** あみだを開いている参加者（割り振る人はこの中から選ぶ） */
  readonly present: readonly Person[];
  /** いまの時刻（単調時計）。ルームにいる割り振る人が居ない回は、始めた時点で開くので、その時刻を使う */
  readonly nowMs: number;
}

export interface DrawContext {
  readonly random: RandomSource;
  readonly nowMs: number;
}

type AmidaResult = Result<AmidaState, AmidaError>;

const fail = (code: AmidaError["code"]): AmidaResult => err({ code });

/** 1 人が持てる縦線の本数（⌈縦線 ÷ 人数⌉） */
export function quotaOf(lineCount: number, memberCount: number): number {
  return Math.ceil(lineCount / memberCount);
}

const inRange = (i: number, length: number): boolean => Number.isInteger(i) && i >= 0 && i < length;

const copyPerson = (p: Person): Person => ({ id: p.id, name: p.name });

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  const left = new Set(a);
  const right = new Set(b);
  return left.size === right.size && [...left].every((id) => right.has(id));
}

export function start(s: AmidaState, input: StartInput, context: StartContext): AmidaResult {
  if (s.round?.phase === "picking") return fail("AMIDA_ALREADY_PICKING");
  // 始める人の画面に出ていた用意と、いまの共有の用意が同じときだけ始める。
  // 名前・外した人・伏せるかは見ていたものと一致する。割り振る人は始めた時点で開いている人（既定は開いている全員）から外した人を引いて決まり、名簿の変化では版は進まない
  const draft = s.draft;
  if (input.rev !== draft.rev) return fail("AMIDA_DRAFT_CHANGED");

  if (draft.rows.length === 0) return fail("AMIDA_NO_DESTINATIONS");
  // 名前が空（空白だけ）の行は、展開の前に拒む（回数 2 以上は「 1」「 2」が付いて空でなくなり、すり抜ける。`startBlockOf` と同じ順）
  if (draft.rows.some((row) => row.name.trim().length === 0)) return fail("AMIDA_INVALID_DESTINATION");
  const names = expandDestinations(draft.rows);
  if (names.some((n) => n.length === 0 || n.length > MAX_DESTINATION_LENGTH)) return fail("AMIDA_INVALID_DESTINATION");

  // 割り振る人 = いまあみだを開いている人（名簿の順）から、外した人を引いた集まり + ゲスト（足した順。#786）。
  // 顔ぶれの照合（`input.members`）はルームにいる人だけで行う。ゲストは版（`rev`）が守る（ゲストを足す・消すは用意の書き換えで、版が進む）
  const room = context.present.filter((p) => !draft.excluded.includes(p.id)).map(copyPerson);
  if (input.members !== undefined && !sameIds(input.members, room.map((p) => p.id))) return fail("AMIDA_DRAFT_CHANGED");
  const guests = draft.guests.map(copyPerson);
  const members = [...room, ...guests];
  if (members.length === 0) return fail("AMIDA_NO_MEMBERS");

  const lineCount = Math.max(names.length, members.length);
  if (lineCount < MIN_LINES) return fail("AMIDA_TOO_FEW_LINES");
  if (lineCount > MAX_LINES) return fail("AMIDA_TOO_MANY_LINES");

  // 横線は始める時に引く。引き方は変えない（一様な並べ替え σ を引いて、それを実現する横線を組む）
  const sigma = drawPermutation(lineCount, context.random);
  if (sigma.isErr()) return err(sigma.error);
  const ladder = buildRungs(sigma.value, context.random);
  if (ladder.isErr()) return err(ladder.error);

  // 伏せない回は、τ も始める時に同じ乱数源から引く（選ぶ段から行き先が縦線の下に並ぶ）。伏せる回は引かない
  let slots: readonly number[] | null = null;
  if (!draft.hidden) {
    const tau = drawPermutation(lineCount, context.random);
    if (tau.isErr()) return err(tau.error);
    slots = tau.value;
  }

  const seq = s.seq + 1;
  const round: PickingRound = {
    seq,
    startedBy: copyPerson(context.by),
    hidden: draft.hidden,
    ladder: ladder.value,
    slots,
    destinations: Array.from({ length: lineCount }, (_, i) => names[i] ?? null),
    members,
    guestIds: guests.map((g) => g.id),
    claims: Array.from({ length: lineCount }, () => null),
    phase: "picking",
  };
  // ルームにいる割り振る人が居ない（全員ゲスト）回は、選ぶ人が居ないので、始めた時点で全部をゲストへ当てはめて開く
  return settle({ ...s, seq }, round, { random: context.random, nowMs: context.nowMs });
}

/** ルームにいる割り振る人が全員、もう選べない（選び終えた）。ゲストの当てはめの合図。居なければ真 */
function roomIsDone(round: PickingRound): boolean {
  const ids = round.members.map((m) => m.id);
  return round.members.every((m) => round.guestIds.includes(m.id) || claimableCount(round.claims, ids, m.id) === 0);
}

/**
 * ゲストが居て、ルームにいる割り振る人が全員選び終えたなら、残りの縦線をゲストへ当てはめる（#786）。
 * 引き方は「ランダムに当てはめる」（`fill`）と同じ（持っている本数が少ない人から・同じ本数なら乱数・空きも乱数）。
 * ゲストは選べる上限を超えない（残りは、ゲストの取り分を空きに残す決まり（`claimableCount`）で、ゲストの枠に収まる）
 */
function assignGuests(round: PickingRound, random: RandomSource): Result<PickingRound, AmidaError> {
  if (round.guestIds.length === 0 || !round.claims.some((c) => c === null) || !roomIsDone(round)) return ok(round);
  const guests = round.members.filter((m) => round.guestIds.includes(m.id));
  return drawFill(round.claims, guests, random).map((claims) => ({ ...round, claims }));
}

/**
 * 全部の縦線が埋まっていれば開き、空きが残っていれば選ぶ段のまま。
 * 開く前に、ゲストの当てはめを済ませる（`assignGuests`）
 */
function settle(s: AmidaState, picking: PickingRound, context: DrawContext): AmidaResult {
  const assigned = assignGuests(picking, context.random);
  if (assigned.isErr()) return err(assigned.error);
  const round = assigned.value;
  const owners = round.claims;
  if (owners.some((c) => c === null)) return ok({ ...s, round });

  // 下の位置 → 行き先の対応（τ）。伏せない回は始めた時に引いてあり、**引き直さない**（選ぶ段で見えていた対応と結果を一致させる）。
  // 伏せる回は、ここで初めて引く。横線（σ）とは独立なので、どの縦線を選んでもどの行き先に着く確率も等しい
  const slots: readonly number[] | null = round.slots;
  let drawn: readonly number[];
  if (slots !== null) {
    drawn = slots;
  } else {
    const tau = drawPermutation(owners.length, context.random);
    if (tau.isErr()) return err(tau.error);
    drawn = tau.value;
  }
  const bottoms = trace(round.ladder.rungs, round.ladder.rows, owners.length);
  const permutation = bottoms.map((bottom) => drawn[bottom]!);

  const drawnOwners: string[] = Array.from({ length: owners.length }, () => "");
  permutation.forEach((slot, line) => {
    drawnOwners[slot] = owners[line]!;
  });
  return ok({
    ...s,
    round: {
      ...round,
      phase: "revealed",
      reveal: {
        permutation,
        slots: drawn,
        drawnOwners,
        owners: [...drawnOwners],
        revealedAt: context.nowMs,
        durationMs: revealDurationMs(owners.length),
      },
    },
  });
}

const countOf = (claims: readonly (string | null)[], id: string): number => claims.filter((c) => c === id).length;

/**
 * `byId` がいまあと何本選べるか。枠（⌈L ÷ 人数⌉）までで、しかも**ほかの人の取り分（⌊L ÷ 人数⌋）に足りない分を空きに残す**。
 * 枠だけで止めると、L が人数で割り切れないとき早く選んだ人が空きを取り尽くし、0 本の人が出る（4 本・3 人で 2/2/0。
 * 設計 A2「早く選んだ人が多く持っていくことは無い」に反する。#735 の /code-review の指摘）。画面の「あと N 列」も同じ値を使う。
 */
export function claimableCount(claims: readonly (string | null)[], memberIds: readonly string[], byId: string): number {
  if (memberIds.length === 0) return 0;
  const quota = quotaOf(claims.length, memberIds.length);
  const share = Math.floor(claims.length / memberIds.length);
  const free = claims.filter((c) => c === null).length;
  const owedToOthers = memberIds
    .filter((id) => id !== byId)
    .reduce((sum, id) => sum + Math.max(0, share - countOf(claims, id)), 0);
  return Math.max(0, Math.min(quota - countOf(claims, byId), free - owedToOthers));
}

export function claim(s: AmidaState, line: number, byId: string, context: DrawContext): AmidaResult {
  const round = s.round;
  if (round === null) return fail("AMIDA_NO_ROUND");
  if (round.phase !== "picking") return fail("AMIDA_NOT_PICKING");
  // ゲストは自分で選べない（ID は参加者と衝突しない形だが、守りとしてゲストの ID を明示で拒む）
  if (!round.members.some((m) => m.id === byId) || round.guestIds.includes(byId)) return fail("AMIDA_NOT_MEMBER");
  if (!inRange(line, round.claims.length)) return fail("AMIDA_LINE_OUT_OF_RANGE");
  if (round.claims[line] !== null) return fail("AMIDA_LINE_TAKEN");
  if (claimableCount(round.claims, round.members.map((m) => m.id), byId) <= 0) return fail("AMIDA_QUOTA_REACHED");

  const claims = round.claims.map((c, i) => (i === line ? byId : c));
  return settle(s, { ...round, claims }, context);
}

export function unclaim(s: AmidaState, line: number, byId: string): AmidaResult {
  const round = s.round;
  if (round === null) return fail("AMIDA_NO_ROUND");
  if (round.phase !== "picking") return fail("AMIDA_NOT_PICKING");
  if (!inRange(line, round.claims.length)) return fail("AMIDA_LINE_OUT_OF_RANGE");
  if (round.claims[line] !== byId) return fail("AMIDA_NOT_YOUR_LINE");

  return ok({ ...s, round: { ...round, claims: round.claims.map((c, i) => (i === line ? null : c)) } });
}

/**
 * 空いている縦線を全部、`people` へ当てる。持っている本数が少ない人から順に（同じ本数なら乱数で）、乱数で選んだ空いている縦線へ当てる。
 * 少ない人から当てるので、誰も枠（`quotaOf`）を超えない。「ランダムに当てはめる」（`fill`）とゲストの当てはめ（`assignGuests`）が共有する
 */
function drawFill(
  claimsNow: readonly (string | null)[],
  people: readonly Person[],
  random: RandomSource,
): Result<(string | null)[], AmidaError> {
  const claims = [...claimsNow];
  for (;;) {
    const free = claims.flatMap((c, i) => (c === null ? [i] : []));
    if (free.length === 0) break;
    const counts = people.map((m) => countOf(claims, m.id));
    const fewest = Math.min(...counts);
    const candidates = people.filter((_, i) => counts[i] === fewest);
    const who = drawIndex(random, candidates.length);
    if (who === undefined) return err({ code: "AMIDA_INVALID_RANDOM" });
    const at = drawIndex(random, free.length);
    if (at === undefined) return err({ code: "AMIDA_INVALID_RANDOM" });
    claims[free[at]!] = candidates[who]!.id;
  }
  return ok(claims);
}

/**
 * 空いている縦線を全部埋める（ゲストの分も含めて）。引き方は `drawFill`。
 */
export function fill(s: AmidaState, context: DrawContext): AmidaResult {
  const round = s.round;
  if (round === null) return fail("AMIDA_NO_ROUND");
  if (round.phase !== "picking") return fail("AMIDA_NOT_PICKING");

  const claims = drawFill(round.claims, round.members, context.random);
  if (claims.isErr()) return err(claims.error);
  return settle(s, { ...round, claims: claims.value }, context);
}

/** 開いて演出が終わった後、2 つの行き先の担当を入れ替える（手直し）。くじで決まった担当は残す。 */
export function swap(s: AmidaState, a: number, b: number, nowMs: number): AmidaResult {
  const round = s.round;
  if (round === null) return fail("AMIDA_NO_ROUND");
  if (round.phase !== "revealed") return fail("AMIDA_NOT_REVEALED");
  if (nowMs - round.reveal.revealedAt < round.reveal.durationMs) return fail("AMIDA_STILL_REVEALING");
  const length = round.reveal.owners.length;
  if (!inRange(a, length) || !inRange(b, length)) return fail("AMIDA_LINE_OUT_OF_RANGE");
  if (a === b) return fail("AMIDA_SAME_SLOT");

  const owners = [...round.reveal.owners];
  [owners[a], owners[b]] = [owners[b]!, owners[a]!];
  return ok({ ...s, round: { ...round, reveal: { ...round.reveal, owners } } });
}

/** 回を消して用意の段へ戻す。回の番号は保つ（次に始めると 1 つ進む）。 */
export function reset(s: AmidaState): AmidaResult {
  if (s.round === null) return fail("AMIDA_NO_ROUND");
  return ok({ ...s, round: null });
}
