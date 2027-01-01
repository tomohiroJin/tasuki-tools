/**
 * ダイスの目の表記（#914）を端末に覚える（端末 I/O）。
 *
 * 鍵 `tasuki.dice.numerals`・版つき。保存の形は `{ version: 1, items: ['kanji'] }`。**覚えるのは表記の名前だけ**。
 * 作法は `stage-quality.ts` と同じ: 読み込みは投げない。知らない値・読めない・投げる環境は既定の「数字」。読めない保存は上書きしない。
 */
import { readVersionedList, safeLocalStorage, writeVersionedList } from '@tasuki/web-kit/device';
import { DICE_NUMERALS, type DiceNumerals } from '../stage/types';

export const NUMERALS_KEY = 'tasuki.dice.numerals';
export const NUMERALS_VERSION = 1;

const DEFAULT_NUMERALS: DiceNumerals = 'digits';

const isNumerals = (value: unknown): value is DiceNumerals => DICE_NUMERALS.some((n) => n === value);

/** 保存先を決める。引数が無ければ端末の localStorage（取得が投げる環境・`null` を渡したときは保存先なし） */
const storageOf = (storage: Storage | null | undefined): Storage | null => (storage === undefined ? safeLocalStorage() : storage);

export function loadStageNumerals(storage?: Storage | null): DiceNumerals {
  const target = storageOf(storage);
  if (target === null) return DEFAULT_NUMERALS;
  const read = readVersionedList(target, NUMERALS_KEY, NUMERALS_VERSION, {});
  if (read.kind !== 'ok') return DEFAULT_NUMERALS;
  const [value] = read.rawItems;
  return isNumerals(value) ? value : DEFAULT_NUMERALS;
}

/** 書く。読めない保存（壊れている・先の版）・保存先が無い・書けないときは false（知らせない） */
export function saveStageNumerals(numerals: DiceNumerals, storage?: Storage | null): boolean {
  const target = storageOf(storage);
  if (target === null) return false;
  if (readVersionedList(target, NUMERALS_KEY, NUMERALS_VERSION, {}).kind === 'unreadable') return false;
  return writeVersionedList(target, NUMERALS_KEY, NUMERALS_VERSION, [numerals]);
}
