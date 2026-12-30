/**
 * 保存したパターン（名前と式）を端末に置く（端末 I/O・#769 設計 §3）。
 *
 * 鍵 `tasuki.dice.patterns`・版つき。保存の形は `{ version: 1, items: [{ id, name, spec }] }`（20 件まで）。
 * あみだのテンプレート（`apps/amida-web/src/storage/templates.ts`）と同じ作法:
 * - 読み込みは決して投げない。**読めない保存（壊れた JSON・移せない版・getItem が投げる）は上書きしない**
 * - 合わない項目（別の版の画面が書いた項目など）は、読むときは使わず、書くときは消さずに生のまま書き戻す
 * - **鍵が無いあいだは初めの札（`INITIAL_PATTERNS`）を返し、端末へは書かない。** 利用者が保存・直す・消すを操作したときに初めて書く
 * - 個人情報を含まない設定として扱い、保存そのものはサーバーへ送らない（`docs/adr/0011` の追記・#769）。
 *   名前のあるパターンで振ったときだけ、その名前が振りに載る（同じく #919 の追記）
 *
 * 鍵の名前は玄関の「この端末に残るもの」（`apps/landing/src/site/device-storage.ts`）と揃える。
 */
import { readVersionedList, safeLocalStorage, writeVersionedList } from '@tasuki/web-kit/device';
import type { RollSpec } from '@tasuki/dice-core';
import { INITIAL_PATTERNS, MAX_PATTERNS, addPattern, parsePattern, removePattern, updatePattern, type Pattern } from '../input/patterns';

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
 * 保存の項目を、画面に出すもの（合う項目の先頭から {@link MAX_PATTERNS} 件）と、画面に出さず生のまま残すもの（合わない項目・上限を超えた 21 件目以降）に分ける。
 * 上限を超えた分は黙って捨てない（別の版・別の端末の保存を壊さない）。消して空きができれば、次に読むとき画面に出る。
 */
function splitStored(rawItems: readonly unknown[]): { readonly shown: readonly Pattern[]; readonly kept: readonly unknown[] } {
  const shown: Pattern[] = [];
  const kept: unknown[] = [];
  for (const raw of rawItems) {
    const item = parsePattern(raw);
    if (item !== null && shown.length < MAX_PATTERNS) shown.push(item);
    else kept.push(raw);
  }
  return { shown, kept };
}

/** 画面に出す一覧と、画面に出さず端末に残している件数（合わない項目・上限を超えた分） */
export interface PatternsState {
  readonly items: readonly Pattern[];
  readonly hidden: number;
}

/**
 * 開いたときに読む。鍵が無い・読めない・保存先が無いときは初めの札（出さない件数は 0）。
 * 鍵があるときは、合う項目だけを保存の並びで返す（全部消して保存した後は空）。出さない件数は、画面の説明に使う。
 */
export function loadPatternsState(storage?: Storage | null): PatternsState {
  const target = storageOf(storage);
  if (target === null || !hasKey(target)) return { items: INITIAL_PATTERNS, hidden: 0 };
  const read = readVersionedList(target, DICE_PATTERNS_KEY, DICE_PATTERNS_VERSION, {});
  if (read.kind === 'unreadable') return { items: INITIAL_PATTERNS, hidden: 0 };
  const { shown, kept } = splitStored(read.rawItems);
  return { items: shown, hidden: kept.length };
}

/** {@link loadPatternsState} の一覧だけ */
export function loadPatterns(storage?: Storage | null): readonly Pattern[] {
  return loadPatternsState(storage).items;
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
  const { kept } = splitStored(read.rawItems);
  return writeVersionedList(target, DICE_PATTERNS_KEY, DICE_PATTERNS_VERSION, [...items, ...kept]);
}

/** 画面の操作 1 つ（足す・直す・消す）。端末の最新の一覧へ id で当てる */
export type PatternChange =
  | { readonly kind: 'add'; readonly id: string; readonly name: string; readonly spec: RollSpec }
  | { readonly kind: 'update'; readonly id: string; readonly name: string; readonly spec: RollSpec }
  | { readonly kind: 'remove'; readonly id: string };

/**
 * `written`: 書いた（`items` は書いた後に画面に出す一覧。上限を超えていた分は、空きができたぶん出る）。`invalid`・`full`・`missing`: 当てられなかった（`items` は端末の最新の一覧で、画面へ映す）。
 * `hidden` は、画面に出さず端末に残している件数（合わない項目・上限を超えた分）。
 * `not-saved`: 保存先が無い・読めない保存・書けない（端末は変えていない。呼ぶ側は画面の一覧にだけ当てる）。
 */
export type PatternChangeResult =
  | { readonly status: 'written' | 'invalid' | 'full' | 'missing'; readonly items: readonly Pattern[]; readonly hidden: number }
  | { readonly status: 'not-saved' };

/**
 * 画面の操作を、**書く直前に読み直した端末の最新**へ当てて書く（別のタブで先に保存した札を消さない）。
 * 件数の上限 {@link MAX_PATTERNS} は、書く結果の件数（合う項目＋合わない項目）で守る。
 */
export function changePatterns(change: PatternChange, storage?: Storage | null): PatternChangeResult {
  const target = storageOf(storage);
  if (target === null) return { status: 'not-saved' };
  const read = readVersionedList(target, DICE_PATTERNS_KEY, DICE_PATTERNS_VERSION, {});
  if (read.kind === 'unreadable') return { status: 'not-saved' };
  const split = hasKey(target) ? splitStored(read.rawItems) : { shown: INITIAL_PATTERNS, kept: [] as readonly unknown[] };
  const latest = split.shown;
  const unknown = split.kept;
  let next: readonly Pattern[];
  if (change.kind === 'remove') {
    next = removePattern(latest, change.id);
    if (next === latest) return { status: 'missing', items: latest, hidden: unknown.length };
  } else {
    const result =
      change.kind === 'add'
        ? addPattern(latest, { name: change.name, spec: change.spec }, () => change.id)
        : updatePattern(latest, change.id, { name: change.name, spec: change.spec });
    if (!result.ok) return { status: result.reason, items: latest, hidden: unknown.length };
    next = result.items;
  }
  if (change.kind === 'add' && next.length + unknown.length > MAX_PATTERNS) return { status: 'full', items: latest, hidden: unknown.length };
  const merged = [...next, ...unknown];
  if (!writeVersionedList(target, DICE_PATTERNS_KEY, DICE_PATTERNS_VERSION, merged)) return { status: 'not-saved' };
  // 書いた後の画面の一覧は、書いた列を読み直した形（消して空きができたら、上限を超えていた分が次の札として出る）
  const after = splitStored(merged);
  return { status: 'written', items: after.shown, hidden: after.kept.length };
}
