/**
 * ダイスの見た目（ふつう・クリスタル・軽い）を端末に覚える（端末 I/O・#725 設計 §4.7・§12.11）。
 *
 * 鍵 `tasuki.dice.stage-quality`・版つき。保存の形は `{ version: 2, items: ['lite'] }`（項は見た目の 1 語。先頭だけを読む）。
 * **覚えるのは `'standard'`・`'crystal'`・`'lite'` の 1 語だけ**（個人情報・出目・名前を含まない）。
 * 読み込みは投げない。知らない値・読めない・投げる環境は既定の `'standard'`。**読めない保存は上書きしない**
 * （`@tasuki/web-kit/device` の `versioned-list.ts` の契約）。
 *
 * 版 1 は見た目が 2 つ（`'crystal'` = 今の「ふつう」・`'lite'`）だった頃の保存。**言葉の意味を保って**版 2 へ読み替える
 * （版 1 の `'crystal'` → `'standard'`・`'lite'` はそのまま）。新しい `'crystal'` は透きとおったダイスで、版 1 の `'crystal'` とは別物。
 */
import { readVersionedList, safeLocalStorage, writeVersionedList, type Migrations } from '@tasuki/web-kit/device';
import { STAGE_QUALITIES, type StageQuality } from '../stage/types';

export const STAGE_QUALITY_KEY = 'tasuki.dice.stage-quality';
export const STAGE_QUALITY_VERSION = 2;

/** 既定（設計 §4.7）。知らない値・読めない保存・保存先なしのとき */
const DEFAULT_QUALITY: StageQuality = 'standard';

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** 版 1 の中身を版 2 へ。項の `'crystal'` は `'standard'`（前の既定の見た目）へ。ほかの項は触らない。形が違えば読めない保存にする */
const MIGRATIONS: Migrations = {
  1: (raw) => {
    if (!isRecord(raw) || !Array.isArray(raw.items)) return null;
    return { version: 2, items: (raw.items as unknown[]).map((item) => (item === 'crystal' ? 'standard' : item)) };
  },
};

const isQuality = (value: unknown): value is StageQuality => STAGE_QUALITIES.some((q) => q === value);

/** 保存先を決める。引数が無ければ端末の localStorage（取得が投げる環境・`null` を渡したときは保存先なし） */
const storageOf = (storage: Storage | null | undefined): Storage | null => (storage === undefined ? safeLocalStorage() : storage);

/** 開いたときに読む。読めなければ（保存先が無い・壊れている・先の版・知らない値・投げる）`'standard'` */
export function loadStageQuality(storage?: Storage | null): StageQuality {
  const target = storageOf(storage);
  if (target === null) return DEFAULT_QUALITY;
  const read = readVersionedList(target, STAGE_QUALITY_KEY, STAGE_QUALITY_VERSION, MIGRATIONS);
  if (read.kind !== 'ok') return DEFAULT_QUALITY;
  const first = read.rawItems[0];
  return isQuality(first) ? first : DEFAULT_QUALITY;
}

/** 書く。読めない保存（壊れている・先の版）・保存先が無い・書けないときは false（知らせない。見た目の好みで、失っても困らない） */
export function saveStageQuality(quality: StageQuality, storage?: Storage | null): boolean {
  const target = storageOf(storage);
  if (target === null) return false;
  const read = readVersionedList(target, STAGE_QUALITY_KEY, STAGE_QUALITY_VERSION, MIGRATIONS);
  if (read.kind === 'unreadable') return false;
  return writeVersionedList(target, STAGE_QUALITY_KEY, STAGE_QUALITY_VERSION, [quality]);
}
