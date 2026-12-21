/**
 * ゲスト（ルームにいない人）を足すときの、画面側の検め（#786）。時計も端末も読まない純粋な関数。
 *
 * 名前の規約（正規化・空・長さ・同名）は、同期サーバーが適用する規約（`@tasuki/room-core` の表示名の規約と `conflictsWithExisting`）と
 * **同じ関数**で先に見る。サーバーが最後の判定を持つので、ここは「押してすぐ分かる」ための先読み。
 * 画面が知る相手は「あみだを開いている人」と「足したゲスト」だけで、名簿の全参加者（開いていない人）はサーバーが見る。
 * 送る名前は正規化した形にする（サーバーが返す形と同じなので、送った用意と届いた用意がずれない）。
 */
import { MAX_GUESTS, type DraftGuest } from '@tasuki/amida-core';
import { conflictsWithExisting, MAX_DISPLAY_NAME, normalizeDisplayName, rendersAsNothing } from '@tasuki/room-core';
import type { DraftModel } from './draft-editing';

/** ゲストの識別子（`g-` で始まる形。参加者の ID と衝突しない）。行の識別子と同じ長さの文字列を後ろに付ける */
export function makeGuestId(makeRowId: () => string): string {
  return `g-${makeRowId().slice(0, 16)}`;
}

export type GuestProblem = 'invalid' | 'taken' | 'full';

export type GuestCheck = { readonly ok: true; readonly name: string } | { readonly ok: false; readonly problem: GuestProblem };

/**
 * 足そうとしている名前を検める。通れば正規化した名前、通らなければ理由。
 */
export function checkGuestName(
  raw: string,
  present: readonly { readonly id: string; readonly name: string }[],
  guests: readonly DraftGuest[],
): GuestCheck {
  if (guests.length >= MAX_GUESTS) return { ok: false, problem: 'full' };
  const name = normalizeDisplayName(raw);
  if (rendersAsNothing(name) || name.length > MAX_DISPLAY_NAME) return { ok: false, problem: 'invalid' };
  const others = [...present.map((p) => ({ participantId: p.id, displayName: p.name })), ...guests.map((g) => ({ participantId: g.id, displayName: g.name }))];
  if (conflictsWithExisting(others, name)) return { ok: false, problem: 'taken' };
  return { ok: true, name };
}

/** ゲストを足す（足した順の末尾へ） */
export function withGuest(model: DraftModel, guest: DraftGuest): DraftModel {
  return { ...model, guests: [...model.guests, { id: guest.id, name: guest.name }] };
}

/** ゲストを消す */
export function withoutGuest(model: DraftModel, id: string): DraftModel {
  return { ...model, guests: model.guests.filter((guest) => guest.id !== id) };
}
