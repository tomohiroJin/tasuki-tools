/**
 * 数字の盤の知らせ（#898）を閉じたことを端末に覚える（端末 I/O）。
 *
 * 覚えるのは **「動きを減らす」の知らせを閉じたことだけ**。自分でその設定にした人に毎回出さないため。
 * ほかの理由は障害なので覚えず、開き直したらまた知らせる。
 * 鍵 `tasuki.dice.stage-note-dismissed`・版つき `{ version: 1, items: ['reducedMotion'] }`。
 * 読み込みは投げない。**読めない保存は上書きしない**（`@tasuki/web-kit/device` の `versioned-list.ts` の契約）。
 */
import { readVersionedList, safeLocalStorage, writeVersionedList } from '@tasuki/web-kit/device';

export const STAGE_NOTE_KEY = 'tasuki.dice.stage-note-dismissed';
const STAGE_NOTE_VERSION = 1;
const REDUCED_MOTION = 'reducedMotion';

/** 保存先を決める。引数が無ければ端末の localStorage（取得が投げる環境・`null` を渡したときは保存先なし） */
const storageOf = (storage: Storage | null | undefined): Storage | null => (storage === undefined ? safeLocalStorage() : storage);

/** 読めなければ「閉じていない」（知らせを出す方へ倒す） */
export function isReducedMotionNoteDismissed(storage?: Storage | null): boolean {
  const target = storageOf(storage);
  if (target === null) return false;
  const read = readVersionedList(target, STAGE_NOTE_KEY, STAGE_NOTE_VERSION, {});
  return read.kind === 'ok' && read.rawItems.includes(REDUCED_MOTION);
}

/** 書く。読めない保存・保存先が無い・書けないときは false（知らせない。開き直したときに知らせがまた出るだけ） */
export function saveReducedMotionNoteDismissed(storage?: Storage | null): boolean {
  const target = storageOf(storage);
  if (target === null) return false;
  const read = readVersionedList(target, STAGE_NOTE_KEY, STAGE_NOTE_VERSION, {});
  if (read.kind === 'unreadable') return false;
  const others = read.rawItems.filter((item) => item !== REDUCED_MOTION);
  return writeVersionedList(target, STAGE_NOTE_KEY, STAGE_NOTE_VERSION, [...others, REDUCED_MOTION]);
}
