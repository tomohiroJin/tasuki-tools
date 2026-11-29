/**
 * 結果の記録（#671）の保存を React の状態に結ぶ。
 * - `useSaveRecord`: 結果の札が出たとき 1 度だけ残す（同じ結果は保存の側で増えない）
 * - `useRecords`: 記録の画面の一覧・消す。別のタブの変更は `storage` イベントで読み直す
 * 保存の関数は決して投げないので、ここも投げない。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  RECORDS_KEY,
  addRecord,
  deleteAllRecords,
  deleteRecord,
  loadRecords,
  safeLocalStorage,
  type RecordsResult,
  type ResultRecord,
} from '../storage/records';

/** 結果の札が出ている間、その結果を 1 度だけ端末に残す。残せなくても画面は変えない（コピーは別に使える） */
export function useSaveRecord(record: ResultRecord): void {
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    addRecord(safeLocalStorage(), record);
    // 部品は結果ごとに key で作り直される。時刻は最初に出したときのまま 1 度だけ使う
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

export interface UseRecords {
  records: ResultRecord[];
  remove(id: string): RecordsResult;
  removeAll(): RecordsResult;
}

export function useRecords(): UseRecords {
  const storageRef = useRef<Storage | null | undefined>(undefined);
  if (storageRef.current === undefined) storageRef.current = safeLocalStorage();
  const storage = storageRef.current;
  const [records, setRecords] = useState<ResultRecord[]>(() => loadRecords(storage));

  useEffect(() => {
    if (storage === null) return;
    const onStorage = (event: StorageEvent): void => {
      if (event.key !== null && event.key !== RECORDS_KEY) return;
      setRecords(loadRecords(storage));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [storage]);

  const apply = useCallback((result: RecordsResult): RecordsResult => {
    if (result.ok) setRecords(result.items);
    return result;
  }, []);
  const remove = useCallback<UseRecords['remove']>((id) => apply(deleteRecord(storage, id)), [apply, storage]);
  const removeAll = useCallback<UseRecords['removeAll']>(() => apply(deleteAllRecords(storage)), [apply, storage]);

  return { records, remove, removeAll };
}
