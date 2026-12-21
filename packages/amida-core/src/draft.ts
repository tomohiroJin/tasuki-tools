/**
 * あみだくじの用意（下書き）（#784・設計 §3.1・§4.2・§6.3）。**サーバーの部屋の状態として持ち、全員で共有する。**
 *
 * - 用意は丸ごと置き換える（`setDraft`）。後に書いた人が勝つ。項目ごとに混ぜない
 * - 版（`rev`）は**中身が変わったときだけ**進む。始める（`start { rev }`）は、画面に出ていた版と同じときだけ通す
 * - 割り振る人は「外した人（`excluded`）」だけを持つ（既定は開いている全員）。名簿に居ない人は置くときに落とす
 * - ルームにいない人（ゲスト・#786）は、名前と ID を用意に載せる。ゲストも用意の一部なので、丸ごと置き換え・版・後勝ちに従う。
 *   名前の規約（正規化・空・同名）は同期サーバーが表示名の規約で適用してから渡す。ここは形（人数・ID・名前の長さ）を見る
 * - 回が進んでいる間は書き換えを受けず、状態を変えない（同じ参照を返す。失敗にもしない）
 * - 行き先の展開（回数 → 「朝会 1」〜）と、始められない理由の判定は、画面とサーバーが同じものを使うのでここに置く
 */
import { err, ok, type Result } from "neverthrow";
import type { AmidaState, Person } from "./amida.js";
import type { AmidaError } from "./errors.js";
import {
  DRAFT_ROW_ID_PATTERN,
  GUEST_ID_PATTERN,
  MAX_DESTINATION_LENGTH,
  MAX_DRAFT_ROWS,
  MAX_GUEST_NAME_LENGTH,
  MAX_GUESTS,
  MAX_LINES,
  MAX_MEMBER_ID_LENGTH,
  MAX_EXCLUDED,
  MAX_ROW_COUNT,
  MIN_LINES,
} from "./limits.js";

/** 行き先の 1 行（名前 × 回数）。展開する前の形のまま持つ（回数ごと全員に見せるため） */
export interface DraftRow {
  /** 行の識別子。行を足した画面が作る */
  readonly id: string;
  /** 打っている途中の字をそのまま持つ。前後の空白を落とすのは始めるとき */
  readonly name: string;
  readonly count: number;
}

/** ゲスト（ルームにいない人）。名前だけで割り振る人に足す。ID は `g-` で始まり、参加者の ID と衝突しない */
export interface DraftGuest {
  readonly id: string;
  readonly name: string;
}

export interface AmidaDraft {
  /** 並び順が行き先の順 */
  readonly rows: readonly DraftRow[];
  /** 外した人の参加者 ID（名簿の順。既定は空 = 開いている全員） */
  readonly excluded: readonly string[];
  /** ゲスト（足した順）。割り振る人に加わる（#786） */
  readonly guests: readonly DraftGuest[];
  /** 「行き先を伏せる」（既定 true） */
  readonly hidden: boolean;
  /** 版。中身が変わった書き換えのたびに 1 進む */
  readonly rev: number;
  /** 最後に変えた人（変えた時点の表示名の写し）。null = まだ誰も変えていない */
  readonly editedBy: Person | null;
}

export const INITIAL_DRAFT: AmidaDraft = { rows: [], excluded: [], guests: [], hidden: true, rev: 0, editedBy: null };

/** 用意の書き換えの入力（版・送り主は状態の側が決める） */
export interface DraftInput {
  readonly rows: readonly DraftRow[];
  readonly excluded: readonly string[];
  readonly hidden: boolean;
  /** ゲスト。省略は無し（境界のスキーマは必須にする） */
  readonly guests?: readonly DraftGuest[];
}

type DraftResult = Result<AmidaState, AmidaError>;

const copyPerson = (p: Person): Person => ({ id: p.id, name: p.name });
const copyRow = (r: DraftRow): DraftRow => ({ id: r.id, name: r.name, count: r.count });
const copyGuest = (g: DraftGuest): DraftGuest => ({ id: g.id, name: g.name });

/** 境界の外から（試験・内部の呼び出しで）形が崩れて来たときの守り。境界のスキーマと同じ上限 */
function isValidInput(input: DraftInput): boolean {
  if (input.rows.length > MAX_DRAFT_ROWS) return false;
  if (input.excluded.length > MAX_EXCLUDED) return false;
  if (input.excluded.some((id) => id.length === 0 || id.length > MAX_MEMBER_ID_LENGTH)) return false;
  const guests = input.guests ?? [];
  if (guests.length > MAX_GUESTS) return false;
  const guestIds = new Set<string>();
  for (const guest of guests) {
    if (!GUEST_ID_PATTERN.test(guest.id) || guestIds.has(guest.id)) return false;
    guestIds.add(guest.id);
    if (guest.name.length === 0 || guest.name.length > MAX_GUEST_NAME_LENGTH) return false;
  }
  const ids = new Set<string>();
  for (const row of input.rows) {
    if (!DRAFT_ROW_ID_PATTERN.test(row.id) || ids.has(row.id)) return false;
    ids.add(row.id);
    if (row.name.length > MAX_DESTINATION_LENGTH) return false;
    if (!Number.isInteger(row.count) || row.count < 1 || row.count > MAX_ROW_COUNT) return false;
  }
  return true;
}

const sameRows = (a: readonly DraftRow[], b: readonly DraftRow[]): boolean =>
  a.length === b.length && a.every((r, i) => r.id === b[i]!.id && r.name === b[i]!.name && r.count === b[i]!.count);

const sameGuests = (a: readonly DraftGuest[], b: readonly DraftGuest[]): boolean =>
  a.length === b.length && a.every((g, i) => g.id === b[i]!.id && g.name === b[i]!.name);

const sameIds = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((id, i) => id === b[i]);

/**
 * 用意を丸ごと置き換える。`rosterIds` はいまの名簿（順つき）で、外した人のうち名簿に居ない人は落とす。
 * 中身が変わったら版を 1 進め、`by`（送り主）を写す。同じ中身・回が進んでいる間は、同じ参照を返す。
 */
export function setDraft(s: AmidaState, input: DraftInput, by: Person, rosterIds: readonly string[]): DraftResult {
  if (s.round !== null) return ok(s);
  if (!isValidInput(input)) return err({ code: "AMIDA_INVALID_DRAFT" });

  const asked = new Set(input.excluded);
  const excluded = rosterIds.filter((id) => asked.has(id));
  const draft = s.draft;
  const guests = input.guests ?? [];
  if (sameRows(draft.rows, input.rows) && sameIds(draft.excluded, excluded) && draft.hidden === input.hidden && sameGuests(draft.guests, guests)) {
    return ok(s);
  }

  return ok({
    ...s,
    draft: {
      rows: input.rows.map(copyRow),
      excluded,
      guests: guests.map(copyGuest),
      hidden: input.hidden,
      rev: draft.rev + 1,
      editedBy: copyPerson(by),
    },
  });
}

/** 名前の同一判定（`room-core` の `conflictsWithExisting` と同じ形。参加の重複拒否と同じ関数・同じキーを渡す） */
export type NameConflict = (existing: readonly { participantId: string; displayName: string }[], name: string) => boolean;

/**
 * ゲストの名前が、名簿の全参加者（在室を問わない）や、前に並ぶゲストと同じでないかを見る（#786）。
 * **同じ名前かは渡された `conflicts` だけで決め、ここで文字列を比べない**（写しを持つと、参加の重複拒否と大文字小文字の扱いが食い違う。roulette の `addGuest` と同じ）。
 * 名前は正規化済みで受ける。重なれば `AMIDA_GUEST_NAME_TAKEN`、重ならなければ null
 */
function checkGuestNames(
  guests: readonly DraftGuest[],
  roster: readonly { readonly id: string; readonly name: string }[],
  conflicts: NameConflict,
): AmidaError<"AMIDA_GUEST_NAME_TAKEN"> | null {
  const existing = roster.map((p) => ({ participantId: p.id, displayName: p.name }));
  for (const guest of guests) {
    if (conflicts(existing, guest.name)) return { code: "AMIDA_GUEST_NAME_TAKEN" };
    existing.push({ participantId: guest.id, displayName: guest.name });
  }
  return null;
}

/** ゲストの受け入れに渡す規約。核は `room-core` に依存しないので、同期サーバーが表示名の規約の関数を渡す */
export interface GuestRules {
  /** 名前を表示名の規約で正規化する。規約に通らなければ null */
  readonly normalize: (name: string) => string | null;
  /** 同名の判定（参加の重複拒否と同じ関数を渡す） */
  readonly conflicts: NameConflict;
}

/**
 * 用意のゲストの受け入れの判定（#786）。**送られてきた生の名前**を、順に次のとおり検める:
 *
 * 1. 名前を `normalize` で正規化する。通らなければ `AMIDA_INVALID_GUEST_NAME`
 * 2. 正規化した後の (ID, 名前) が保存済みの用意と同じゲストは「保存済み」。照らし直さない。
 *    照らし直すと、同名の人が入ったあとは行き先を直すだけの書き換えまで拒まれ、そのゲストを消すまで誰も用意を直せなくなる
 * 3. 保存済みでないゲストだけに、同名を当てる。相手は名簿の全参加者（在室を問わない）・保存済みのゲスト・前に並ぶ新しいゲスト。
 *    重なれば `AMIDA_GUEST_NAME_TAKEN`
 *
 * 通れば、正規化した名前のゲストを**送られた並びのまま**返す。性質は `tests/admit-guests.test.ts`
 */
export function admitGuests(
  next: readonly DraftGuest[],
  saved: readonly DraftGuest[],
  roster: readonly { readonly id: string; readonly name: string }[],
  rules: GuestRules,
): Result<DraftGuest[], AmidaError<"AMIDA_INVALID_GUEST_NAME" | "AMIDA_GUEST_NAME_TAKEN">> {
  const normalized: DraftGuest[] = [];
  for (const guest of next) {
    const name = rules.normalize(guest.name);
    if (name === null) return err({ code: "AMIDA_INVALID_GUEST_NAME" });
    normalized.push({ id: guest.id, name });
  }
  const isSaved = (g: DraftGuest): boolean => saved.some((s) => s.id === g.id && s.name === g.name);
  const kept = normalized.filter(isSaved);
  const added = normalized.filter((g) => !isSaved(g));
  const taken = checkGuestNames(added, [...roster, ...kept], rules.conflicts);
  return taken === null ? ok(normalized) : err(taken);
}

/**
 * 名簿から去った人を外した人から落とす（roulette の `prune` と同じ）。人の操作ではないので、版も送り主も変えない。
 * 顔ぶれの変化は、始めるが `members` を比べて見る（`start`）
 * 回が進んでいる間も落とす（用意は回の間も残る）。落とすものが無ければ同じ参照を返す。
 */
export function pruneDraft(s: AmidaState, rosterIds: readonly string[]): AmidaState {
  const kept = new Set(rosterIds);
  const excluded = s.draft.excluded.filter((id) => kept.has(id));
  if (excluded.length === s.draft.excluded.length) return s;
  return { ...s, draft: { ...s.draft, excluded } };
}

// ---- 展開と、始められない理由 ----

/** 回数の欄の字を回数にする。数でなければ 1、範囲の外は 1〜{@link MAX_ROW_COUNT} に収める */
export function clampCount(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(MAX_ROW_COUNT, Math.max(1, Math.trunc(value)));
}

/** 行を名前の並びへ展開する。名前は前後の空白を落とす。回数 1 は名前のまま、2 以上は「名前 k」 */
export function expandDestinations(rows: readonly Pick<DraftRow, "name" | "count">[]): string[] {
  return rows.flatMap((row) => {
    const name = row.name.trim();
    const count = clampCount(row.count);
    if (count === 1) return [name];
    return Array.from({ length: count }, (_, k) => `${name} ${k + 1}`);
  });
}

export interface LineEstimate {
  /** 列の数（縦線の本数） */
  readonly lines: number;
  /** 1 人あたりに選べる数。割り振る人が居なければ 0 */
  readonly quota: number;
  /** 行き先が足りずに「当番なし」になる列の数 */
  readonly noDuty: number;
}

export function lineEstimate(destinationCount: number, memberCount: number): LineEstimate {
  const lines = Math.max(destinationCount, memberCount);
  return {
    lines,
    quota: memberCount > 0 ? Math.ceil(lines / memberCount) : 0,
    noDuty: Math.max(0, memberCount - destinationCount),
  };
}

export type StartBlock = "no-destinations" | "empty-name" | "name-too-long" | "no-members" | "too-few" | "too-many";

/** 始められない理由（サーバーの検め（`start`）と同じ順）。始められるなら null */
export function startBlockOf(rows: readonly Pick<DraftRow, "name" | "count">[], memberCount: number): StartBlock | null {
  if (rows.length === 0) return "no-destinations";
  if (rows.some((row) => row.name.trim().length === 0)) return "empty-name";
  const names = expandDestinations(rows);
  if (names.some((name) => name.length > MAX_DESTINATION_LENGTH)) return "name-too-long";
  if (memberCount === 0) return "no-members";
  const { lines } = lineEstimate(names.length, memberCount);
  if (lines < MIN_LINES) return "too-few";
  if (lines > MAX_LINES) return "too-many";
  return null;
}
