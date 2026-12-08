/**
 * 保存したパターン（名前と式）を端末に置く（端末 I/O・#769 設計 §3）。
 *
 * 鍵 `tasuki.dice.patterns`・版つき。保存の形は `{ version: 1, items: [{ id, name, spec }] }`（20 件まで）。
 * あみだのテンプレート（`apps/amida-web/src/storage/templates.ts`）と同じ作法:
 * - 読み込みは決して投げない。**読めない保存（壊れた JSON・移せない版・getItem が投げる）は上書きしない**
 * - 合わない項目（別の版の画面が書いた項目など）は、読むときは使わず、書くときは消さずに生のまま書き戻す
 * - **鍵が無いあいだは初めの札（`INITIAL_PATTERNS`）を返し、端末へは書かない。** 利用者が保存・直す・消すを操作したときに初めて書く
 * - 個人情報を含まない設定として扱い、サーバーへは送らない（`docs/adr/0011` の追記・#769）
 *
 * 鍵の名前は玄関の「この端末に残るもの」（`apps/landing/src/site/device-storage.ts`）と揃える。
 */
import { readVersionedList, safeLocalStorage, writeVersionedList } from '@tasuki/web-kit/device';
import { INITIAL_PATTERNS, parsePattern, type Pattern } from '../input/patterns';

export const DICE_PATTERNS_KEY = 'tasuki.dice.patterns';
export const DICE_PATTERNS_VERSION = 1;

/** 保存先を決める。引数が無ければ端末の localStorage（取得が投げる環境・`null` を渡したときは保存先なし） */
const storageOf = (storage: Storage | null | undefined): Storage | null => (storage === undefined ? safeLocalStorage() : storage);

/** 鍵があるか（読めない保存でも「あるもの」として数える）。getItem が投げるときは、無いものとして扱う */
function hasKey(storage: Storage): boolean {
  try {
    return storage.getItem(DICE_PATTERNS_KEY) !== null;
  } catch {
    return false;
  }
}

/**
 * 開いたときに読む。鍵が無い・読めない・保存先が無いときは初めの札。
 * 鍵があるときは、合う項目だけを保存の並びで返す（全部消して保存した後は空）。
 */
export function loadPatterns(storage?: Storage | null): readonly Pattern[] {
  const target = storageOf(storage);
  if (target === null || !hasKey(target)) return INITIAL_PATTERNS;
  const read = readVersionedList(target, DICE_PATTERNS_KEY, DICE_PATTERNS_VERSION, {});
  if (read.kind === 'unreadable') return INITIAL_PATTERNS;
  return read.rawItems.flatMap((raw) => {
    const item = parsePattern(raw);
    return item === null ? [] : [item];
  });
}

/**
 * 書く。読み直して読めるときだけ書く（読めない・保存先が無い・書けないときは false で、何も書かない）。
 * 合わない項目は、書く列の後ろへ生のまま残す。
 */
export function savePatterns(items: readonly Pattern[], storage?: Storage | null): boolean {
  const target = storageOf(storage);
  if (target === null) return false;
  const read = readVersionedList(target, DICE_PATTERNS_KEY, DICE_PATTERNS_VERSION, {});
  if (read.kind === 'unreadable') return false;
  const unknown = read.rawItems.filter((raw) => parsePattern(raw) === null);
  return writeVersionedList(target, DICE_PATTERNS_KEY, DICE_PATTERNS_VERSION, [...items, ...unknown]);
}
