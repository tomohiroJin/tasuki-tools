/**
 * 保存したパターンの一覧と、足す・直す・消す（#769 設計 §3）。純粋な判断は `input/patterns.ts`、端末への書き込みは `storage/dice-patterns.ts`。
 *
 * 開いたときに端末から 1 回だけ読む（鍵が無ければ初めの札）。操作のたびに、画面の一覧を替え、端末へ書く。
 * 書けなかったとき（保存禁止・読めない保存）も画面の一覧は替える（この画面を開いている間は使える）。結果は {@link PatternOutcome} で返す。
 */
import { useState } from 'react';
import type { RollSpec } from '@tasuki/dice-core';
import { addPattern, removePattern, updatePattern, type Pattern } from '../input/patterns';
import { loadPatterns, savePatterns } from '../storage/dice-patterns';

export type PatternOutcome = 'saved' | 'updated' | 'deleted' | 'invalid' | 'full' | 'missing' | 'write-failed';

export interface SavedPatterns {
  readonly items: readonly Pattern[];
  /** 末尾に足す。新しい ID を `id` に載せる */
  readonly add: (name: string, spec: RollSpec) => { readonly outcome: PatternOutcome; readonly id?: string };
  readonly update: (id: string, name: string, spec: RollSpec) => PatternOutcome;
  readonly remove: (id: string) => PatternOutcome;
}

/** パターンの ID。`crypto.randomUUID` が無い文脈（http の LAN など）では時刻と乱数から作る */
export function newPatternId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function useSavedPatterns(): SavedPatterns {
  const [items, setItems] = useState<readonly Pattern[]>(() => loadPatterns());

  /** 替えた一覧を画面へ置き、端末へ書く */
  const commit = (next: readonly Pattern[], done: 'saved' | 'updated' | 'deleted'): PatternOutcome => {
    setItems(next);
    return savePatterns(next) ? done : 'write-failed';
  };

  return {
    items,
    add: (name, spec) => {
      const id = newPatternId();
      const result = addPattern(items, { name, spec }, () => id);
      if (!result.ok) return { outcome: result.reason };
      return { outcome: commit(result.items, 'saved'), id };
    },
    update: (id, name, spec) => {
      const result = updatePattern(items, id, { name, spec });
      return result.ok ? commit(result.items, 'updated') : result.reason;
    },
    remove: (id) => {
      const next = removePattern(items, id);
      return next === items ? 'missing' : commit(next, 'deleted');
    },
  };
}
