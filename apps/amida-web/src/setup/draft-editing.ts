/**
 * 共有の用意（下書き）を、画面が組み立てて送るための純粋な関数（#784・設計 §5.2）。時計も端末も読まない。
 *
 * - 送る用意は、**最後に受けた（または最後に送った）用意に、自分の変更を重ねて作る**。手元に用意の写しを別に育てない
 * - 打っている途中の字（`typing`・行の `id` → 字）は、送るまでの間だけ持つ。欄の字をサーバーの値で上書きしないための重ね
 * - 送る前に、名前の前後の空白を落とし、末尾の空の行を外す（空の欄は画面だけの欄で、サーバーに空の行を残さない）
 */
import type { DraftRow, DraftView } from '@tasuki/amida-core';
import { MAX_DESTINATION_LENGTH, MAX_DRAFT_ROWS, MAX_ROW_COUNT } from '@tasuki/amida-core';
import type { DestinationRow } from './destinations';

/** 送る用意の形（`amida.draft` の引数と同じ） */
export interface DraftModel {
  readonly rows: readonly DraftRow[];
  readonly excluded: readonly string[];
  readonly hidden: boolean;
}

/** 打っている途中の字（行の `id` → 字。挿入順を保つ） */
export type Typing = ReadonlyMap<string, string>;

export const EMPTY_MODEL: DraftModel = { rows: [], excluded: [], hidden: true };

export const modelOf = (view: Pick<DraftView, 'rows' | 'excluded' | 'hidden'>): DraftModel => ({
  rows: view.rows.map((row) => ({ id: row.id, name: row.name, count: row.count })),
  excluded: [...view.excluded],
  hidden: view.hidden,
});

/** 名前が空の行か（空白だけも空） */
export const isBlankRow = (row: Pick<DraftRow, 'name'>): boolean => row.name.trim().length === 0;

/**
 * 用意に、打っている字を重ねる。既にある行は名前を置き換え、まだ無い行（最後の空の欄に打った字）は末尾へ足す。
 */
export function withTyping(base: DraftModel, typing: Typing): DraftModel {
  if (typing.size === 0) return base;
  const known = new Set(base.rows.map((row) => row.id));
  const rows = base.rows.map((row) => (typing.has(row.id) ? { ...row, name: typing.get(row.id)! } : row));
  for (const [id, name] of typing) {
    if (!known.has(id)) rows.push({ id, name, count: 1 });
  }
  return { ...base, rows };
}

/**
 * 送る形に整える。名前の前後の空白を落とし（core の長さの上限は生の長さで数える）、
 * 末尾の空の行を外す（`keep` の行は、打っている最中なので残す）。
 */
export function finalize(model: DraftModel, keep: ReadonlySet<string> = new Set()): DraftModel {
  const rows = model.rows.map((row) => ({ id: row.id, name: row.name.trim(), count: row.count }));
  while (rows.length > 0 && isBlankRow(rows[rows.length - 1]!) && !keep.has(rows[rows.length - 1]!.id)) rows.pop();
  return { rows, excluded: model.excluded, hidden: model.hidden };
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
 * 字は捨てない。置き場は `settleDraft` が決める（下の空の欄か、上限なら打ちかけ）。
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

/** 打ちかけを足して 1 つの字にする（先の字の後ろに空白を挟む。名前の長さの上限で切る） */
export const joinPending = (texts: readonly string[]): string => texts.join(' ').slice(0, MAX_DESTINATION_LENGTH);

export interface Settled {
  /** 行になる字（用意にまだ無い行の字を含む。上限に収まる分だけ） */
  readonly typing: Typing;
  /** 上限で行にできない字（空の欄の打ちかけ。行ではない）。無ければ空 */
  readonly pending: string;
  /** 空の欄の識別子を行に使った。次の空の欄の識別子はこれ */
  readonly nextEmptyId: string;
  /** 打ちかけだった字・あふれた字が行になった（送る） */
  readonly promoted: boolean;
  /** `incoming` の最初の字が入った欄の識別子（無ければ null） */
  readonly incomingId: string | null;
}

/**
 * 行にできる字と、できない字（打ちかけ）を分ける。行は用意の上限（`MAX_DRAFT_ROWS`）までで、
 * あふれた字・待っていた打ちかけ・ほかの人に消された行の字（`incoming`）は、空きがあるあいだ順に行になり、
 * 空きが無ければ打ちかけへ足す（先の字の後ろに空白を挟む）。字は捨てない。
 */
export function settleDraft(
  base: DraftModel,
  typing: Typing,
  pending: string,
  incoming: readonly string[],
  emptyId: string,
  makeId: () => string,
): Settled {
  const known = new Set(base.rows.map((row) => row.id));
  let room = MAX_DRAFT_ROWS - base.rows.length;
  const kept = new Map<string, string>();
  const queue: { text: string; incoming: boolean }[] = [];
  if (pending.trim().length > 0) queue.push({ text: pending, incoming: false });
  for (const [id, text] of typing) {
    if (known.has(id) || text.trim().length === 0) kept.set(id, text);
    else if (room > 0) {
      kept.set(id, text);
      room -= 1;
    } else queue.push({ text, incoming: false });
  }
  for (const text of incoming) if (text.trim().length > 0) queue.push({ text, incoming: true });

  let usedEmptyId = false;
  let promoted = false;
  let incomingId: string | null = null;
  let incomingToPending = false;
  const rest: string[] = [];
  for (const item of queue) {
    if (room > 0) {
      const id = usedEmptyId ? makeId() : emptyId;
      usedEmptyId = true;
      kept.set(id, item.text);
      room -= 1;
      promoted = true;
      if (item.incoming && incomingId === null && !incomingToPending) incomingId = id;
    } else {
      rest.push(item.text);
      if (item.incoming && incomingId === null) incomingToPending = true;
    }
  }
  const nextEmptyId = usedEmptyId ? makeId() : emptyId;
  if (incomingToPending) incomingId = nextEmptyId;
  const unchanged = queue.length === 0 || (!promoted && rest.length === 1 && rest[0] === pending);
  return {
    typing: unchanged && kept.size === typing.size ? typing : kept,
    pending: queue.length === 0 ? pending : joinPending(rest),
    nextEmptyId,
    promoted,
    incomingId,
  };
}
