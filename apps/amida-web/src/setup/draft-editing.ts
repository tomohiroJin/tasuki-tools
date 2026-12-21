/**
 * 共有の用意（下書き）を、画面が組み立てて送るための純粋な関数（#784・設計 §5.2）。時計も端末も読まない。
 *
 * - 送る用意は、**最後に受けた（または最後に送った）用意に、自分の変更を重ねて作る**。手元に用意の写しを別に育てない
 * - 打っている途中の字（`typing`・既にある行の `id` → 字）は、送るまでの間だけ持つ。欄の字をサーバーの値で上書きしないための重ね。
 *   足す欄の字は行ではない。利用者が確定したときだけ、画面が行にして送る（空きができただけでは行にしない）
 * - 送る前に、名前の前後の空白を落とし、末尾の空の行を外す（空の欄は画面だけの欄で、サーバーに空の行を残さない）
 */
import type { DraftGuest, DraftRow, DraftView } from '@tasuki/amida-core';
import { MAX_DESTINATION_LENGTH, MAX_DRAFT_ROWS, MAX_ROW_COUNT } from '@tasuki/amida-core';
import type { DestinationRow } from './destinations';

/** 送る用意の形（`amida.draft` の引数と同じ） */
export interface DraftModel {
  readonly rows: readonly DraftRow[];
  readonly excluded: readonly string[];
  /** ゲスト（ルームにいない人）。足した順 */
  readonly guests: readonly DraftGuest[];
  readonly hidden: boolean;
}

/** 打っている途中の字（既にある行の `id` → 字） */
export type Typing = ReadonlyMap<string, string>;

export const EMPTY_MODEL: DraftModel = { rows: [], excluded: [], guests: [], hidden: true };

export const modelOf = (view: Pick<DraftView, 'rows' | 'excluded' | 'guests' | 'hidden'>): DraftModel => ({
  rows: view.rows.map((row) => ({ id: row.id, name: row.name, count: row.count })),
  excluded: [...view.excluded],
  guests: view.guests.map((guest) => ({ id: guest.id, name: guest.name })),
  hidden: view.hidden,
});

/** 名前が空の行か（空白だけも空） */
export const isBlankRow = (row: Pick<DraftRow, 'name'>): boolean => row.name.trim().length === 0;

/** 用意に、打っている字を重ねる（既にある行の名前を置き換える。回数は残る。用意に無い行の字は重ねない） */
export function withTyping(base: DraftModel, typing: Typing): DraftModel {
  if (typing.size === 0) return base;
  return { ...base, rows: base.rows.map((row) => (typing.has(row.id) ? { ...row, name: typing.get(row.id)! } : row)) };
}

/**
 * 送る形に整える。名前の前後の空白を落とし（core の長さの上限は生の長さで数える）、
 * 末尾の空の行を外す（`keep` の行は、打っている最中なので残す）。
 */
export function finalize(model: DraftModel, keep: ReadonlySet<string> = new Set()): DraftModel {
  const rows = model.rows.map((row) => ({ id: row.id, name: row.name.trim(), count: row.count }));
  while (rows.length > 0 && isBlankRow(rows[rows.length - 1]!) && !keep.has(rows[rows.length - 1]!.id)) rows.pop();
  return { rows, excluded: model.excluded, guests: model.guests, hidden: model.hidden };
}

/**
 * 外した人を、サーバー（`setDraft`）と同じ形に整える。サーバーは名簿に居ない人を落として名簿の順に並べ直す。
 * 画面は名簿を持たないので、「あみだを開いている人（名簿の順）」を先に、それ以外は前に受けた外した人の順で並べ、
 * 開いている人でも前に受けた外した人でもない ID（去った人）は落とす。
 */
export function normalizeExcluded(excluded: readonly string[], presentIds: readonly string[], receivedExcluded: readonly string[]): string[] {
  const asked = new Set(excluded);
  const presentSet = new Set(presentIds);
  return [...presentIds.filter((id) => asked.has(id)), ...receivedExcluded.filter((id) => asked.has(id) && !presentSet.has(id))];
}

/** 中身が同じか。外した人は集合で比べる（並びはサーバーが名簿の順へ直す） */
export function sameModel(a: DraftModel, b: DraftModel): boolean {
  const excluded = new Set(b.excluded);
  return (
    a.hidden === b.hidden &&
    a.guests.length === b.guests.length &&
    a.guests.every((guest, i) => guest.id === b.guests[i]!.id && guest.name === b.guests[i]!.name) &&
    a.excluded.length === b.excluded.length &&
    a.excluded.every((id) => excluded.has(id)) &&
    a.rows.length === b.rows.length &&
    a.rows.every((row, i) => row.id === b.rows[i]!.id && row.name === b.rows[i]!.name && row.count === b.rows[i]!.count)
  );
}

/** 外した人の入・切（既定は全員が入。外した人だけを持つ） */
export function toggleExcluded(excluded: readonly string[], id: string): string[] {
  return excluded.includes(id) ? excluded.filter((x) => x !== id) : [...excluded, id];
}

/** テンプレートの行を、新しい識別子つきの行にする（行の数・名前の長さ・回数の上限に収める） */
export function rowsFromTemplate(rows: readonly DestinationRow[], makeId: () => string): DraftRow[] {
  return rows.slice(0, MAX_DRAFT_ROWS).map((row) => ({
    id: makeId(),
    name: row.name.trim().slice(0, MAX_DESTINATION_LENGTH),
    count: Math.min(MAX_ROW_COUNT, Math.max(1, Math.trunc(row.count))),
  }));
}

/**
 * 打っている行を、ほかの人の用意が消したとき（前に受けた用意にあって、いま無い）、その字を取り出す。
 * 字は捨てない（画面が足す欄へ足す）。
 * 打っていた行が残っている・まだ受けたことの無い行（打ったばかりで送る前）には触らない。
 */
export function relocateRemoved(
  typing: Typing,
  previousIds: ReadonlySet<string>,
  received: readonly DraftRow[],
): { readonly typing: Typing; readonly texts: readonly string[] } {
  const present = new Set(received.map((row) => row.id));
  const removed = [...typing].filter(([id]) => previousIds.has(id) && !present.has(id));
  if (removed.length === 0) return { typing, texts: [] };
  const next = new Map(typing);
  for (const [id] of removed) next.delete(id);
  return { typing: next, texts: removed.map(([, text]) => text).filter((text) => text.trim().length > 0) };
}

/** 足す欄の字に、移した字を足して 1 つの字にする（先の字の後ろに空白を挟む。名前の長さの上限で切る） */
export const joinPending = (texts: readonly string[]): string => texts.join(' ').slice(0, MAX_DESTINATION_LENGTH);
