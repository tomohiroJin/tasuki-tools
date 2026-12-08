/**
 * 結果の持ち出し（#735・設計 §4.6）。純粋関数だけを置く。画面と E2E が使う。
 *
 * - 受けるのは配られた写し（`RoundView` と同じ形の一部）。行は**行き先の順**
 * - 手直しした行は印（`adjusted`）を持ち、Markdown・CSV の両方に残す（失敗の形「手直しした結果が手直しの無い結果として持ち出される」）
 * - CSV は `packages/track-core/src/csv.ts`・`apps/dice-web/src/result/log-csv.ts` と同じ書き方
 *   （見出しの行だけ囲まない・値はすべて `"` で囲む・数式として読まれる字で始まる値は `'` を付ける・CRLF）。
 *   **BOM は付けない**（付けるのは保存する側。コピーには要らない）。`amida-core` は他の `@tasuki/*` に依存しないので、
 *   `csvField` は `track-core` の同名の関数を写したもの
 */

export interface ResultRow {
  /** `null` は当番なし */
  readonly destination: string | null;
  /** 手直しの後の担当。名簿に居なければ `null` */
  readonly owner: { readonly id: string; readonly name: string } | null;
  /** くじで決まった担当と違う */
  readonly adjusted: boolean;
}

/** `resultRows` が読む写しの形（`RoundView` も、valibot で受けたフレームの回も、この形を満たす） */
export interface ResultSource {
  readonly members: readonly { readonly id: string; readonly name: string }[];
  readonly destinations?: readonly (string | null)[];
  readonly result?: { readonly owners: readonly string[]; readonly drawnOwners: readonly string[] };
}

export const NO_DUTY_TEXT = "お休み";
export const ADJUSTED_TEXT = "あり";
export const ADJUSTED_NOTE = "手直しあり";
export const RESULT_COLUMNS = ["行き先", "メンバー", "手直し"] as const;
export const markdownHeading = (seq: number): string => `## あみだくじ ${seq} 回目`;

/** 行き先の順に、行き先・担当・手直しの有無を並べる。結果が無い（選ぶ段）なら空。 */
export function resultRows(round: ResultSource): ResultRow[] {
  const result = round.result;
  if (result === undefined) return [];
  return result.owners.map((ownerId, slot) => {
    const member = round.members.find((m) => m.id === ownerId);
    return {
      destination: round.destinations?.[slot] ?? null,
      owner: member === undefined ? null : { id: member.id, name: member.name },
      adjusted: ownerId !== result.drawnOwners[slot],
    };
  });
}

/** 表のセルとして安全にする。改行は空白に寄せ（行が割れない）、表の区切り（`|`）と強調・リンク・見出し・HTML の記号を逃がす */
function markdownCell(text: string): string {
  return text.replace(/\r\n|\r|\n/g, " ").replace(/[\\`*_[\]<>#~|]/g, "\\$&");
}

const destinationText = (row: ResultRow): string => row.destination ?? NO_DUTY_TEXT;
const ownerText = (row: ResultRow): string => row.owner?.name ?? "";
const adjustedText = (row: ResultRow): string => (row.adjusted ? ADJUSTED_TEXT : "");

export function toMarkdown(rows: readonly ResultRow[], seq: number): string {
  const line = (cells: readonly string[]): string => `| ${cells.join(" | ")} |`;
  const body = rows.map((row) => line([destinationText(row), ownerText(row), adjustedText(row)].map(markdownCell)));
  const lines = [markdownHeading(seq), "", line(RESULT_COLUMNS), "|---|---|---|", ...body];
  return (rows.some((row) => row.adjusted) ? [...lines, "", ADJUSTED_NOTE] : lines).join("\n");
}

/** 表計算が数式として読む字で始まる値（`=` `+` `-` `@` タブ CR LF） */
const FORMULA_LEAD = /^[=+\-@\t\r\n]/;

/** CSV の 1 欄にする（`track-core` の `csvField` の写し）。数式として読まれる字で始まる値は先頭に `'` を付け、`"` で囲む（中の `"` は二重にする） */
export function csvField(value: string): string {
  const safe = FORMULA_LEAD.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

const EOL = "\r\n";

export function toCsv(rows: readonly ResultRow[]): string {
  const body = rows.map((row) => [destinationText(row), ownerText(row), adjustedText(row)].map(csvField).join(","));
  return [RESULT_COLUMNS.join(","), ...body].map((l) => l + EOL).join("");
}
