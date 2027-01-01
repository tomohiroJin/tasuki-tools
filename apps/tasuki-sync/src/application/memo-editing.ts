/**
 * 編集中の印（#956・`docs/adr/0045` 決定 5）。「参加者 → 直している 1 件」で、**1 人 1 つ**。
 *
 * 印を付けた接続も持つ。その接続がルームから居なくなったら（切断・退出）印を下ろすためと、
 * 同じ人の別の接続の「終えた」で、直している最中の印を下ろさないためである。
 *
 * どの操作も、何も変わらなければ同じ参照を返す（呼ぶ側が、変わった時だけ配る）。
 */
import type { Room } from "@tasuki/room-core";
import { TOOL_MEMO } from "./tool-id.js";

export interface EditingEntry {
  readonly itemId: string;
  readonly connId: string;
}

export type MemoEditors = ReadonlyMap<string, EditingEntry>;

export const NO_EDITORS: MemoEditors = new Map();

const filtered = (editors: MemoEditors, keep: (entry: EditingEntry, participantId: string) => boolean): MemoEditors => {
  const next = new Map([...editors].filter(([participantId, entry]) => keep(entry, participantId)));
  return next.size === editors.size ? editors : next;
};

export function startEditing(editors: MemoEditors, participantId: string, connId: string, itemId: string): MemoEditors {
  const current = editors.get(participantId);
  if (current?.itemId === itemId && current.connId === connId) return editors;
  return new Map(editors).set(participantId, { itemId, connId });
}

/** その接続が付けた印を下ろす。`itemId` を渡すと、その 1 件の印の時だけ下ろす */
export function stopEditing(editors: MemoEditors, participantId: string, connId: string, itemId?: string): MemoEditors {
  return filtered(
    editors,
    (entry, id) => id !== participantId || entry.connId !== connId || (itemId !== undefined && entry.itemId !== itemId),
  );
}

/** 消えた 1 件の印を、全員分下ろす */
export function clearEditingOf(editors: MemoEditors, itemId: string): MemoEditors {
  return filtered(editors, (entry) => entry.itemId !== itemId);
}

/** 印を付けた接続が、メモの接続として名簿に残っているものだけにする */
export function pruneEditors(editors: MemoEditors, room: Room): MemoEditors {
  return filtered(editors, (entry, participantId) => {
    const participant = room.participants.find((p) => p.id === participantId);
    return participant?.connections.get(entry.connId) === TOOL_MEMO;
  });
}
