/**
 * 舞台の品質（クリスタル版・軽量版）を端末に覚える（端末 I/O・#725 設計 §4.7）。
 *
 * 鍵 `tasuki.dice.stage-quality`・版つき。保存の形は `{ version: 1, items: ['lite'] }`（項は品質の 1 語。先頭だけを読む）。
 * **覚えるのは `'crystal'` か `'lite'` の 1 語だけ**（個人情報・出目・名前を含まない）。
 * 読み込みは投げない。知らない値・読めない・投げる環境は既定の `'crystal'`。**読めない保存は上書きしない**
 * （`@tasuki/web-kit/device` の `versioned-list.ts` の契約）。
 */
import { readVersionedList, safeLocalStorage, writeVersionedList } from '@tasuki/web-kit/device';
import type { StageQuality } from '../stage/types';

export const STAGE_QUALITY_KEY = 'tasuki.dice.stage-quality';
export const STAGE_QUALITY_VERSION = 1;

/** 既定（設計 §4.7）。知らない値・読めない保存・保存先なしのとき */
const DEFAULT_QUALITY: StageQuality = 'crystal';

/** 保存先を決める。引数が無ければ端末の localStorage（取得が投げる環境・`null` を渡したときは保存先なし） */
const storageOf = (storage: Storage | null | undefined): Storage | null => (storage === undefined ? safeLocalStorage() : storage);

/** 開いたときに読む。読めなければ（保存先が無い・壊れている・版が違う・知らない値・投げる）`'crystal'` */
export function loadStageQuality(storage?: Storage | null): StageQuality {
  const target = storageOf(storage);
  if (target === null) return DEFAULT_QUALITY;
  const read = readVersionedList(target, STAGE_QUALITY_KEY, STAGE_QUALITY_VERSION, {});
  if (read.kind !== 'ok') return DEFAULT_QUALITY;
  return read.rawItems[0] === 'lite' ? 'lite' : DEFAULT_QUALITY;
}

/** 書く。読めない保存（壊れている・別の版）・保存先が無い・書けないときは false（知らせない。品質の好みで、失っても困らない） */
export function saveStageQuality(quality: StageQuality, storage?: Storage | null): boolean {
  const target = storageOf(storage);
  if (target === null) return false;
  const read = readVersionedList(target, STAGE_QUALITY_KEY, STAGE_QUALITY_VERSION, {});
  if (read.kind === 'unreadable') return false;
  return writeVersionedList(target, STAGE_QUALITY_KEY, STAGE_QUALITY_VERSION, [quality]);
}
