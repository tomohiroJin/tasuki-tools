/**
 * 保存したパターンの一覧と、足す・直す・消す（#769 設計 §3）。純粋な判断は `input/patterns.ts`、端末への書き込みは `storage/dice-patterns.ts`。
 *
 * 開いたときに端末から読む（鍵が無ければ初めの札）。操作のたびに、書く直前に端末の最新を読み直して操作を当て（別のタブの保存を消さない）、画面の一覧を端末の最新へ揃える。
別のタブの保存は `storage` イベントで画面へ映す。
 * 書けなかったとき（保存禁止・読めない保存）も画面の一覧は替える（この画面を開いている間は使える）。結果は {@link PatternOutcome} で返す。
 */
import { useEffect, useState } from 'react';
import type { RollSpec } from '@tasuki/dice-core';
import { addPattern, removePattern, updatePattern, type Pattern, type PatternsResult } from '../input/patterns';
import { DICE_PATTERNS_KEY, changePatterns, loadPatterns, type PatternChange } from '../storage/dice-patterns';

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

  // 別のタブが保存したら、この画面にも映す
  useEffect(() => {
    const onStorage = (event: StorageEvent): void => {
      if (event.key === null || event.key === DICE_PATTERNS_KEY) setItems(loadPatterns());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  /**
   * 操作を、端末の最新の一覧へ当てて書く（別のタブの保存を消さない）。端末へ書けないとき（保存禁止・読めない保存）は、画面の一覧にだけ当てる。
   * `local` は画面の一覧へ当てる純粋な判断（端末へ書けないときだけ使う）
   */
  const apply = (
    change: PatternChange,
    local: () => PatternsResult,
    done: 'saved' | 'updated' | 'deleted',
  ): PatternOutcome => {
    const result = changePatterns(change);
    if (result.status === 'written') {
      setItems(result.items);
      return done;
    }
    if (result.status !== 'not-saved') {
      setItems(result.items);
      return result.status;
    }
    const fallback = local();
    if (!fallback.ok) return fallback.reason;
    setItems(fallback.items);
    return 'write-failed';
  };

  return {
    items,
    add: (name, spec) => {
      const id = newPatternId();
      return { outcome: apply({ kind: 'add', id, name, spec }, () => addPattern(items, { name, spec }, () => id), 'saved'), id };
    },
    update: (id, name, spec) => apply({ kind: 'update', id, name, spec }, () => updatePattern(items, id, { name, spec }), 'updated'),
    remove: (id) =>
      apply(
        { kind: 'remove', id },
        () => {
          const next = removePattern(items, id);
          return next === items ? { ok: false, reason: 'missing' } : { ok: true, items: next };
        },
        'deleted',
      ),
  };
}
