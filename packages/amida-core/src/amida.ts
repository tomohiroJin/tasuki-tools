/**
 * あみだくじの状態と遷移（#735・設計 §4）。直接遷移関数 ＋ `Result`（`docs/adr/0016` 決定 1）。
 *
 * - 時計（`nowMs`）と乱数（`random`）は引数で受け、環境から読まない（`scripts/audit-domain-side-effects.mjs`）
 * - **横線は始める時に引き、選ぶ段から全員へ配る**（#764・ADR 0042 の追記）。横線は公開の情報
 * - **下の位置 → 行き先の対応（τ）は、全部の縦線が埋まった遷移の中で初めて引く**（設計 A4 の改定）。選んでいる間は状態に無い
 * - 失敗は投げずに `Result` で返す。失敗したときに状態は変わらない
 */
import { err, ok, type Result } from "neverthrow";
import type { AmidaError } from "./errors.js";
import { buildRungs, drawPermutation, revealDurationMs, trace, type Ladder } from "./ladder.js";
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
  /** 長さは縦線の本数。足りない分は `null`（当番なし） */
  readonly destinations: readonly (string | null)[];
  /** 割り振る人。名前は始めた時点の写し */
  readonly members: readonly Person[];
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
}

export const INITIAL_AMIDA_STATE: AmidaState = { seq: 0, round: null };

export interface StartInput {
  readonly destinations: readonly string[];
  readonly memberIds: readonly string[];
  readonly hidden: boolean;
}

export interface StartContext {
  readonly random: RandomSource;
  readonly by: Person;
  /** あみだを開いている参加者（割り振る人はこの中から選ぶ） */
  readonly present: readonly Person[];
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

export function start(s: AmidaState, input: StartInput, context: StartContext): AmidaResult {
  if (s.round?.phase === "picking") return fail("AMIDA_ALREADY_PICKING");

  if (input.destinations.length === 0) return fail("AMIDA_NO_DESTINATIONS");
  const names = input.destinations.map((d) => d.trim());
  if (names.some((n) => n.length === 0 || n.length > MAX_DESTINATION_LENGTH)) return fail("AMIDA_INVALID_DESTINATION");

  if (input.memberIds.length === 0) return fail("AMIDA_NO_MEMBERS");
  if (new Set(input.memberIds).size !== input.memberIds.length) return fail("AMIDA_DUPLICATE_MEMBER");
  const members: Person[] = [];
  for (const id of input.memberIds) {
    const found = context.present.find((p) => p.id === id);
    if (found === undefined) return fail("AMIDA_MEMBER_NOT_PRESENT");
    members.push(copyPerson(found));
  }

  const lineCount = Math.max(names.length, members.length);
  if (lineCount < MIN_LINES) return fail("AMIDA_TOO_FEW_LINES");
  if (lineCount > MAX_LINES) return fail("AMIDA_TOO_MANY_LINES");

  // 横線は始める時に引く。引き方は変えない（一様な並べ替え σ を引いて、それを実現する横線を組む）
  const sigma = drawPermutation(lineCount, context.random);
  if (sigma.isErr()) return err(sigma.error);
  const ladder = buildRungs(sigma.value, context.random);
  if (ladder.isErr()) return err(ladder.error);

  const seq = s.seq + 1;
  return ok({
    seq,
    round: {
      seq,
      startedBy: copyPerson(context.by),
      hidden: input.hidden,
      ladder: ladder.value,
      destinations: Array.from({ length: lineCount }, (_, i) => names[i] ?? null),
      members,
      claims: Array.from({ length: lineCount }, () => null),
      phase: "picking",
    },
  });
}

/** 全部の縦線が埋まっていれば開き、空きが残っていれば選ぶ段のまま */
function settle(s: AmidaState, round: PickingRound, context: DrawContext): AmidaResult {
  const owners = round.claims;
  if (owners.some((c) => c === null)) return ok({ ...s, round });

  // 下の位置 → 行き先の対応（τ）は、ここで初めて引く。横線（σ）とは独立なので、どの縦線を選んでもどの行き先に着く確率も等しい
  const slots = drawPermutation(owners.length, context.random);
  if (slots.isErr()) return err(slots.error);
  const bottoms = trace(round.ladder.rungs, round.ladder.rows, owners.length);
  const permutation = bottoms.map((bottom) => slots.value[bottom]!);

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
        slots: slots.value,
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
  if (!round.members.some((m) => m.id === byId)) return fail("AMIDA_NOT_MEMBER");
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
 * 空いている縦線を全部埋める。持っている本数が少ない人から順に（同じ本数なら乱数で）、乱数で選んだ空いている縦線へ当てる。
 * 少ない人から当てるので、誰も枠（`quotaOf`）を超えない。
 */
export function fill(s: AmidaState, context: DrawContext): AmidaResult {
  const round = s.round;
  if (round === null) return fail("AMIDA_NO_ROUND");
  if (round.phase !== "picking") return fail("AMIDA_NOT_PICKING");

  const claims = [...round.claims];
  for (;;) {
    const free = claims.flatMap((c, i) => (c === null ? [i] : []));
    if (free.length === 0) break;
    const counts = round.members.map((m) => countOf(claims, m.id));
    const fewest = Math.min(...counts);
    const candidates = round.members.filter((_, i) => counts[i] === fewest);
    const who = drawIndex(context.random, candidates.length);
    if (who === undefined) return fail("AMIDA_INVALID_RANDOM");
    const at = drawIndex(context.random, free.length);
    if (at === undefined) return fail("AMIDA_INVALID_RANDOM");
    claims[free[at]!] = candidates[who]!.id;
  }
  return settle(s, { ...round, claims }, context);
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
  return ok({ seq: s.seq, round: null });
}
