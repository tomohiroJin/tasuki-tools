/**
 * 直す時の判断（#956・純粋）。
 */
import { checkMemoText, memoErrorMessageFor, type MemoItem, type MemoRejectedOutcome } from '@tasuki/memo-core';
import {
  BUSY,
  NOTHING_WRITTEN,
  SEPARATOR,
  UNDO_FAILED,
  UNDO_FAILED_BUSY,
  UNDO_FAILED_FULL,
  UNDO_FAILED_GONE,
} from './copy';
import type { MoveAction } from './move';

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

/** 直している間の理由。状態の行で「このメモを消す」と並ぶので、長いものは短く言う */
export function editReason(code: MemoRejectedOutcome): string {
  if (code === 'RATE_LIMITED') return BUSY;
  return code === 'MEMO_EMPTY' ? NOTHING_WRITTEN : memoErrorMessageFor(code);
}

const UNDO_FAILURES: Partial<Record<MemoRejectedOutcome, string>> = {
  MEMO_GONE: UNDO_FAILED_GONE,
  MEMO_FULL: UNDO_FAILED_FULL,
  RATE_LIMITED: UNDO_FAILED_BUSY,
};

export const undoFailed = (code: MemoRejectedOutcome): string => UNDO_FAILURES[code] ?? UNDO_FAILED;

interface Sent {
  readonly seq: number;
  /** 相手の 1 件 */
  readonly id: string;
  /** 押した場所。返事の時にフォーカスがここ（か body）にある時だけ、移す */
  readonly from: Element | null;
}

/** 返事を待っている操作。**返事はこの `id` にだけ当てる**（遅れて届いた返事が、別の 1 件に当たらない） */
export type Waiting =
  | (Sent & {
      readonly kind: 'save';
      /** 送った時の編集の、比べる元（開き直した 1 件かを見分ける） */
      readonly base: Draft;
      /** 送った時の欄の字 */
      readonly sent: Draft;
      /** サーバーに残る字（整えた後） */
      readonly text: Draft;
      /** 返事が分からなくなった時の一覧。待っている間は null */
      readonly since: readonly MemoItem[] | null;
    })
  | (Sent & { readonly kind: 'remove'; readonly content: Draft })
  | (Sent & { readonly kind: 'restore' })
  | (Sent & {
      readonly kind: 'move';
      /** 返事の後に、最新の一覧から数えて送る続き */
      readonly queue: readonly QueuedMove[];
    })
  /** 並べ直し・直前の並びに戻す。相手は一覧の全部なので `id` は空 */
  | (Sent & { readonly kind: 'sort' | 'unsort' });

/** 動かす・並べ直すの返事待ち */
export type Arranging = Extract<Waiting, { kind: 'move' | 'sort' | 'unsort' }>;

export interface QueuedMove {
  readonly id: string;
  readonly action: MoveAction;
}

export type WaitingSave = Extract<Waiting, { kind: 'save' }>;

/** その 1 件の保存・消すの返事を待っている（もう一度は送らない） */
export function isBusy(waiting: readonly Waiting[], id: string): boolean {
  return waiting.some((op) => op.id === id && (op.kind === 'remove' || (op.kind === 'save' && op.since === null)));
}

export type AfterSaved =
  | { readonly kind: 'ignore' }
  | { readonly kind: 'close' }
  | { readonly kind: 'keep'; readonly editing: Editing };

/** 保存が通った後の、いまの編集。別の 1 件なら触らない。送った後に書き足していれば、開いたまま比べる元を替える */
export function afterSaved(editing: Editing | null, save: WaitingSave): AfterSaved {
  if (editing === null || editing.id !== save.id) return { kind: 'ignore' };
  if (sameText(editing.draft, save.sent)) return { kind: 'close' };
  // 返事の前に開き直して、まだ何も打っていなければ、欄も保存された字にする（古い字で上書きしない）
  const reopened = editing.base !== save.base && sameText(editing.draft, editing.base);
  return { kind: 'keep', editing: { ...editing, base: save.text, draft: reopened ? save.text : editing.draft } };
}

/** 返事の分からなくなった保存を、後から届いた一覧で確かめる。送った字になっていれば、通ったとみなす */
export function lostSaveResult(save: WaitingSave, items: readonly MemoItem[]): 'wait' | 'saved' | 'unknown' {
  if (items === save.since) return 'wait';
  const current = items.find((item) => item.id === save.id);
  return current !== undefined && sameText(current, save.text) ? 'saved' : 'unknown';
}
