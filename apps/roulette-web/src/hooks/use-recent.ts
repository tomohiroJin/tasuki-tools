/**
 * 最近のメンツ（#672）の保存を React の状態に結ぶ。`localStorage` は最初の 1 度だけ取り、別のタブの変更は `storage` イベントで読み直す。
 * 保存の関数は決して投げないので、ここも投げない。失敗は結果で返し、画面が文にする。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  RECENT_KEY,
  deleteRecent,
  loadRecent,
  rememberRecent,
  safeLocalStorage,
  type RecentContent,
  type RecentGroup,
  type RecentResult,
} from '../storage/recent';

export interface UseRecent {
  groups: RecentGroup[];
  /** 回したとき。同じ中身なら先頭へ動かす */
  remember(content: RecentContent): void;
  remove(id: string): RecentResult;
}

export function useRecent(): UseRecent {
  const storageRef = useRef<Storage | null | undefined>(undefined);
  if (storageRef.current === undefined) storageRef.current = safeLocalStorage();
  const storage = storageRef.current;
  const [groups, setGroups] = useState<RecentGroup[]>(() => loadRecent(storage));

  useEffect(() => {
    if (storage === null) return;
    const onStorage = (event: StorageEvent): void => {
      if (event.key !== null && event.key !== RECENT_KEY) return;
      setGroups(loadRecent(storage));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [storage]);

  const apply = useCallback((result: RecentResult): RecentResult => {
    if (result.ok) setGroups(result.items);
    return result;
  }, []);

  const remember = useCallback<UseRecent['remember']>((content) => void apply(rememberRecent(storage, content)), [apply, storage]);
  const remove = useCallback<UseRecent['remove']>((id) => apply(deleteRecent(storage, id)), [apply, storage]);

  return { groups, remember, remove };
}
