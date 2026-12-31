/**
 * ダイスの見た目（材質と軽い表示）を端末に覚える（端末 I/O・#725 設計 §4.7・§12.11・#913）。
 *
 * 鍵 `tasuki.dice.stage-quality`・版つき。保存の形は `{ version: 3, items: ['crystal', 'lite'] }`（1 つ目は材質の 1 語。軽い表示のときだけ 2 つ目に `'lite'`）。
 * **覚えるのは材質の名前と `'lite'` だけ**（個人情報・出目・名前を含まない）。
 * 読み込みは投げない。知らない材質・読めない・投げる環境は既定の「ふつう」。**読めない保存は上書きしない**
 * （`@tasuki/web-kit/device` の `versioned-list.ts` の契約）。
 *
 * 前の版は**言葉の意味を保って**読み替える。
 * - 版 1（見た目が 2 つ）: `'crystal'` は前の既定で、今の「ふつう」。透きとおったクリスタルとは別物
 * - 版 2（見た目が 3 つ）: `'lite'` は「ふつう」の軽い表示
 */
import { readVersionedList, safeLocalStorage, writeVersionedList, type Migrations } from '@tasuki/web-kit/device';
import { DICE_MATERIALS, type DiceMaterial, type StageQuality } from '../stage/types';

export const STAGE_QUALITY_KEY = 'tasuki.dice.stage-quality';
export const STAGE_QUALITY_VERSION = 3;

/** 既定（設計 §4.7）。知らない値・読めない保存・保存先なしのとき */
const DEFAULT_QUALITY: StageQuality = { material: 'standard', lite: false };
/** 軽い表示の印（2 つ目の項） */
const LITE_MARK = 'lite';

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** 1 つ上の版への読み替え（意味は冒頭）。知らない項は触らない。形が違えば読めない保存にする */
const MIGRATIONS: Migrations = {
  1: (raw) => {
    if (!isRecord(raw) || !Array.isArray(raw.items)) return null;
    return { version: 2, items: (raw.items as unknown[]).map((item) => (item === 'crystal' ? 'standard' : item)) };
  },
  2: (raw) => {
    if (!isRecord(raw) || !Array.isArray(raw.items)) return null;
    return { version: 3, items: raw.items[0] === 'lite' ? ['standard', LITE_MARK] : (raw.items as unknown[]).slice(0, 1) };
  },
};

const isMaterial = (value: unknown): value is DiceMaterial => DICE_MATERIALS.some((m) => m === value);

/** 保存先を決める。引数が無ければ端末の localStorage（取得が投げる環境・`null` を渡したときは保存先なし） */
const storageOf = (storage: Storage | null | undefined): Storage | null => (storage === undefined ? safeLocalStorage() : storage);

/** 開いたときに読む。読めなければ（保存先が無い・壊れている・先の版・投げる）既定。材質だけが知らない値なら、軽い表示は残す */
export function loadStageQuality(storage?: Storage | null): StageQuality {
  const target = storageOf(storage);
  if (target === null) return DEFAULT_QUALITY;
  const read = readVersionedList(target, STAGE_QUALITY_KEY, STAGE_QUALITY_VERSION, MIGRATIONS);
  if (read.kind !== 'ok') return DEFAULT_QUALITY;
  const [material, mark] = read.rawItems;
  return { material: isMaterial(material) ? material : DEFAULT_QUALITY.material, lite: mark === LITE_MARK };
}

/** 書く。読めない保存（壊れている・先の版）・保存先が無い・書けないときは false（知らせない。見た目の好みで、失っても困らない） */
export function saveStageQuality(quality: StageQuality, storage?: Storage | null): boolean {
  const target = storageOf(storage);
  if (target === null) return false;
  const read = readVersionedList(target, STAGE_QUALITY_KEY, STAGE_QUALITY_VERSION, MIGRATIONS);
  if (read.kind === 'unreadable') return false;
  return writeVersionedList(target, STAGE_QUALITY_KEY, STAGE_QUALITY_VERSION, quality.lite ? [quality.material, LITE_MARK] : [quality.material]);
}
