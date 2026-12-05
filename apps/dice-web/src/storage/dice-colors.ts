/**
 * 面ごとに最後に振った色の並びを端末に覚える（端末 I/O・#725 設計 §4.9）。
 *
 * 鍵 `tasuki.dice.face-colors`・版つき。保存の形は `{ version: 1, items: [{ sides, colors }] }`（面ごとに 1 件・並びは項の順・最大 6）。
 * **覚えるのは色の並びだけ。** 出目・合計・名前・伏せたか・個数・修正値・式は持たない（設計 §12.5 の「保存しない」は振りの結果とログの話）。
 * 読み込みは投げない。**読めない保存は上書きしない**（`@tasuki/web-kit/device` の `versioned-list.ts` の契約）。
 */
import type { RollSpec } from '@tasuki/dice-core';
import { readVersionedList, safeLocalStorage, writeVersionedList } from '@tasuki/web-kit/device';
import { faceColorsFromItems, itemsAfterRoll } from '../input/face-color-items';
import type { FaceColors } from '../input/draft';

export const DICE_COLORS_KEY = 'tasuki.dice.face-colors';
export const DICE_COLORS_VERSION = 1;

/** 保存先を決める。引数が無ければ端末の localStorage（取得が投げる環境・`null` を渡したときは保存先なし） */
const storageOf = (storage: Storage | null | undefined): Storage | null => (storage === undefined ? safeLocalStorage() : storage);

/** 開いたときに読む。読めなければ（保存先が無い・壊れている・版が違う・投げる）`{}` */
export function loadFaceColors(storage?: Storage | null): FaceColors {
  const target = storageOf(storage);
  if (target === null) return {};
  const read = readVersionedList(target, DICE_COLORS_KEY, DICE_COLORS_VERSION, {});
  return read.kind === 'ok' ? faceColorsFromItems(read.rawItems) : {};
}

/** 読み直して ok のときだけ書く。unreadable・保存先が無い・書けないときは false（書かない） */
export function saveRolledColors(spec: RollSpec, storage?: Storage | null): boolean {
  const target = storageOf(storage);
  if (target === null) return false;
  const read = readVersionedList(target, DICE_COLORS_KEY, DICE_COLORS_VERSION, {});
  if (read.kind === 'unreadable') return false;
  return writeVersionedList(target, DICE_COLORS_KEY, DICE_COLORS_VERSION, itemsAfterRoll(read.rawItems, spec));
}
