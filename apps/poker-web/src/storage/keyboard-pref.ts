/**
 * キーボード操作の入・切を端末に覚える（端末 I/O・#743）。
 *
 * 鍵 `tasuki.poker.keyboard`・版つき。保存の形は `{ version: 1, items: ['off'] }`（項は `'on'` か `'off'` の 1 語。先頭だけを読む）。
 * 個人情報を含まない。読み込みは投げない。知らない値・読めない・投げる環境は既定の入。
 * **読めない保存は上書きしない**（`@tasuki/web-kit/device` の `versioned-list.ts` の契約）。
 */
import { readVersionedList, safeLocalStorage, writeVersionedList } from '@tasuki/web-kit/device';

export const KEYBOARD_PREF_KEY = 'tasuki.poker.keyboard';
export const KEYBOARD_PREF_VERSION = 1;

/** 保存先を決める。引数が無ければ端末の localStorage（取得が投げる環境・`null` を渡したときは保存先なし） */
const storageOf = (storage: Storage | null | undefined): Storage | null => (storage === undefined ? safeLocalStorage() : storage);

/** 開いたときに読む。読めなければ（保存先が無い・壊れている・先の版・知らない値・投げる）入 */
export function loadKeyboardEnabled(storage?: Storage | null): boolean {
  const target = storageOf(storage);
  if (target === null) return true;
  const read = readVersionedList(target, KEYBOARD_PREF_KEY, KEYBOARD_PREF_VERSION, {});
  if (read.kind !== 'ok') return true;
  return read.rawItems[0] !== 'off';
}

/** 書く。読めない保存・保存先が無い・書けないときは false（知らせない。好みで、失っても困らない） */
export function saveKeyboardEnabled(enabled: boolean, storage?: Storage | null): boolean {
  const target = storageOf(storage);
  if (target === null) return false;
  const read = readVersionedList(target, KEYBOARD_PREF_KEY, KEYBOARD_PREF_VERSION, {});
  if (read.kind === 'unreadable') return false;
  return writeVersionedList(target, KEYBOARD_PREF_KEY, KEYBOARD_PREF_VERSION, [enabled ? 'on' : 'off']);
}
