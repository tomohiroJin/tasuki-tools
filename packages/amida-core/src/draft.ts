/**
 * あみだくじの用意（下書き）（#784・設計 §3.1・§4.2・§6.3）。**サーバーの部屋の状態として持ち、全員で共有する。**
 *
 * - 用意は丸ごと置き換える（`setDraft`）。後に書いた人が勝つ。項目ごとに混ぜない
 * - 版（`rev`）は**中身が変わったときだけ**進む。始める（`start { rev }`）は、画面に出ていた版と同じときだけ通す
 * - 割り振る人は「外した人（`excluded`）」だけを持つ（既定は開いている全員）。名簿に居ない人は置くときに落とす
 * - 回が進んでいる間は書き換えを受けず、状態を変えない（同じ参照を返す。失敗にもしない）
 * - 行き先の展開（回数 → 「朝会 1」〜）と、始められない理由の判定は、画面とサーバーが同じものを使うのでここに置く
 */
import { err, ok, type Result } from "neverthrow";
import type { AmidaState, Person } from "./amida.js";
import type { AmidaError } from "./errors.js";
import {
  DRAFT_ROW_ID_PATTERN,
  MAX_DESTINATION_LENGTH,
  MAX_DRAFT_ROWS,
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

export interface AmidaDraft {
  /** 並び順が行き先の順 */
  readonly rows: readonly DraftRow[];
  /** 外した人の参加者 ID（名簿の順。既定は空 = 開いている全員） */
  readonly excluded: readonly string[];
  /** 「行き先を伏せる」（既定 true） */
  readonly hidden: boolean;
  /** 版。中身が変わった書き換えのたびに 1 進む */
  readonly rev: number;
  /** 最後に変えた人（変えた時点の表示名の写し）。null = まだ誰も変えていない */
  readonly editedBy: Person | null;
}

export const INITIAL_DRAFT: AmidaDraft = { rows: [], excluded: [], hidden: true, rev: 0, editedBy: null };

/** 用意の書き換えの入力（版・送り主は状態の側が決める） */
export interface DraftInput {
  readonly rows: readonly DraftRow[];
  readonly excluded: readonly string[];
  readonly hidden: boolean;
}

type DraftResult = Result<AmidaState, AmidaError>;

const copyPerson = (p: Person): Person => ({ id: p.id, name: p.name });
const copyRow = (r: DraftRow): DraftRow => ({ id: r.id, name: r.name, count: r.count });

/** 境界の外から（試験・内部の呼び出しで）形が崩れて来たときの守り。境界のスキーマと同じ上限 */
function isValidInput(input: DraftInput): boolean {
  if (input.rows.length > MAX_DRAFT_ROWS) return false;
  if (input.excluded.length > MAX_EXCLUDED) return false;
  if (input.excluded.some((id) => id.length === 0 || id.length > MAX_MEMBER_ID_LENGTH)) return false;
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
  if (sameRows(draft.rows, input.rows) && sameIds(draft.excluded, excluded) && draft.hidden === input.hidden) return ok(s);

  return ok({
    ...s,
    draft: {
      rows: input.rows.map(copyRow),
      excluded,
      hidden: input.hidden,
      rev: draft.rev + 1,
      editedBy: copyPerson(by),
    },
  });
}

/**
 * 名簿から去った人を外した人から落とす（roulette の `prune` と同じ）。中身が変わるので版は進める（始めるの版の突き合わせと、
 * 画面の返事待ちの見分けのため）。送り主は誰でもない（null）にする。
 * 回が進んでいる間も落とす（用意は回の間も残る）。落とすものが無ければ同じ参照を返す。
 */
export function pruneDraft(s: AmidaState, rosterIds: readonly string[]): AmidaState {
  const kept = new Set(rosterIds);
  const excluded = s.draft.excluded.filter((id) => kept.has(id));
  if (excluded.length === s.draft.excluded.length) return s;
  return { ...s, draft: { ...s.draft, excluded, rev: s.draft.rev + 1, editedBy: null } };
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
