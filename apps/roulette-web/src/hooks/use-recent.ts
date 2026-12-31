/**
 * 最近のメンツ（#672）の保存を React の状態に結ぶ。`localStorage` は最初の 1 度だけ取り、別のタブの変更は `storage` イベントで読み直す。
 * 保存の関数は決して投げないので、ここも投げない。失敗は結果で返し、画面が文にする。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { RouletteView } from '@tasuki/roulette-core';
import { recentContentOf, startedGroupSeq, startedSpinSeq } from '../recent-view';
import {
  RECENT_KEY,
  deleteAllRecent,
  deleteRecent,
  loadRecent,
  recentReadable,
  rememberRecent,
  safeLocalStorage,
  type RecentContent,
  type RecentGroup,
  type RecentResult,
} from '../storage/recent';

export interface UseRecent {
  groups: RecentGroup[];
  /** 端末の保存が使えない（取れない・読めない）。残せないので画面が知らせる */
  unavailable: boolean;
  /** 回したとき。同じ中身なら先頭へ動かす */
  remember(content: RecentContent): void;
  remove(id: string): RecentResult;
  removeAll(): RecentResult;
}

export function useRecent(): UseRecent {
  const storageRef = useRef<Storage | null | undefined>(undefined);
  if (storageRef.current === undefined) storageRef.current = safeLocalStorage();
  const storage = storageRef.current;
  const [groups, setGroups] = useState<RecentGroup[]>(() => loadRecent(storage));
  const [unavailable, setUnavailable] = useState<boolean>(() => !recentReadable(storage));

  useEffect(() => {
    if (storage === null) return;
    const onStorage = (event: StorageEvent): void => {
      if (event.key !== null && event.key !== RECENT_KEY) return;
      setGroups(loadRecent(storage));
      setUnavailable(!recentReadable(storage));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [storage]);

  const apply = useCallback((result: RecentResult): RecentResult => {
    if (result.ok) setGroups(result.items);
    return result;
  }, []);

  const remember = useCallback<UseRecent['remember']>(
    (content) => {
      const result = apply(rememberRecent(storage, content));
      if (!result.ok) setUnavailable(true);
    },
    [apply, storage],
  );
  const remove = useCallback<UseRecent['remove']>((id) => apply(deleteRecent(storage, id)), [apply, storage]);
  const removeAll = useCallback<UseRecent['removeAll']>(() => apply(deleteAllRecent(storage)), [apply, storage]);

  return { groups, unavailable, remember, remove, removeAll };
}

/** 始まりを見た回の通し番号（回転と、組に分けるは別々に数える） */
export interface StartedSeqs {
  readonly spins: ReadonlySet<number>;
  readonly groups: ReadonlySet<number>;
}

/**
 * 新しい回転が始まったのを見たとき、その場の名前・決め方・選ぶ人数を残す。**回した端末に限らず、その場にいた各端末が残す**
 * （次にその場を組み直すのは誰でもありうる）。入った直後にもう終わっている回転は残さない（`startedSpinSeq`）。
 *
 * 組に分ける（#940）も同じ扱いにする（回転の代わりに、新しく分けた組を見たとき）。
 *
 * 戻り値は、この端末が**始まりを見た**回転の通し番号の集まり。結果の記録（#671）も、始まりを見ていた回だけ残す
 * （入った時点でもう結果が出揃っている回は残さない。消した記録が、同じ回へ入り直す・再読み込みすると戻らない）。
 */
export function useRememberSpin(view: RouletteView | null, remember: UseRecent['remember']): StartedSeqs {
  const handled = useRef<number | null | undefined>(undefined);
  const handledGroup = useRef<number | null | undefined>(undefined);
  const [started, setStarted] = useState<StartedSeqs>(() => ({ spins: new Set(), groups: new Set() }));
  useEffect(() => {
    if (view === null) return;
    const seq = startedSpinSeq(view, handled.current);
    // 最初の状態を見たら、残す・残さないにかかわらず「見た」ことにする
    handled.current = seq ?? view.spin?.seq ?? null;
    const groupSeq = startedGroupSeq(view, handledGroup.current);
    if (view.grouping !== undefined) handledGroup.current = view.grouping.result?.seq ?? handledGroup.current ?? null;
    if (seq === null && groupSeq === null) return;
    setStarted((prev) => ({
      spins: seq === null ? prev.spins : new Set(prev.spins).add(seq),
      groups: groupSeq === null ? prev.groups : new Set(prev.groups).add(groupSeq),
    }));
    const content = recentContentOf(view);
    if (content !== null) remember(content);
  }, [view, remember]);
  return started;
}
