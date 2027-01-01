/**
 * 直す時の判断（#956・純粋）。
 */
import { checkMemoText } from '@tasuki/memo-core';
import { SEPARATOR } from './copy';

/** 入力欄の 2 つの字 */
export interface Draft {
  readonly keyword: string;
  readonly body: string;
}

/** 直している 1 件。`base` は直し始めた時（または最後に保存した時）の中身 */
export interface Editing {
  readonly id: string;
  readonly base: Draft;
  readonly draft: Draft;
}

export const draftOf = ({ keyword, body }: Draft): Draft => ({ keyword, body });

export const sameText = (a: Draft, b: Draft): boolean => a.keyword === b.keyword && a.body === b.body;

/** 1 件を 1 行の字にする */
export const summaryOf = ({ keyword, body }: Draft): string =>
  [keyword, body].filter((t) => t !== '').join(` ${SEPARATOR} `);

/** 読み上げ名に使う長さ（長い内容を、操作の名前で全部読み上げさせない） */
const LABEL_LENGTH = 30;

export function labelSummaryOf(item: Draft): string {
  const chars = [...summaryOf(item)];
  return chars.length <= LABEL_LENGTH ? chars.join('') : `${chars.slice(0, LABEL_LENGTH).join('')}…`;
}

/**
 * ほかの人が先に直したか。直し始めた時から中身が変わっていて、それが自分の欄の字（整えた後）とも違う。
 */
export function changedByOther(editing: Editing, current: Draft): boolean {
  if (sameText(current, editing.base)) return false;
  const mine = checkMemoText(editing.draft.keyword, editing.draft.body);
  return mine.isErr() || !sameText(current, mine.value);
}
