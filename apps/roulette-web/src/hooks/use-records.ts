/**
 * 結果の記録（#671）の保存を React の状態に結ぶ。
 * - `useSaveRecord`: 残してよい結果の札が出たとき 1 度だけ残す（同じ結果は保存の側で増えない）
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
  recordsReadable,
  safeLocalStorage,
  type RecordsResult,
  type ResultRecord,
} from '../storage/records';

/**
 * `enabled` になったとき 1 度だけ、その結果を端末に残す。残せなかったら true を返す（画面が「残せません」を出す）。
 * 残せなくても画面は変えない（コピーは別に使える）。部品は結果ごとに key で作り直される。時刻は最初に出したときのまま 1 度だけ使う。
 */
export function useSaveRecord(record: ResultRecord, enabled: boolean, onSaved?: () => void): boolean {
  const done = useRef(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!enabled || done.current) return;
    done.current = true;
    const saved = addRecord(safeLocalStorage(), record).ok;
    if (saved) onSaved?.();
    setFailed(!saved);
    // 記録は最初に出したときの 1 度だけ使う
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);
  return failed;
}

export interface UseRecords {
  records: ResultRecord[];
  /** 端末の保存が使えない（取れない・読めない）。残せないので画面が知らせる */
  unavailable: boolean;
  remove(id: string): RecordsResult;
  removeAll(): RecordsResult;
}

export function useRecords(): UseRecords {
  const storageRef = useRef<Storage | null | undefined>(undefined);
  if (storageRef.current === undefined) storageRef.current = safeLocalStorage();
  const storage = storageRef.current;
  const [records, setRecords] = useState<ResultRecord[]>(() => loadRecords(storage));
  const [unavailable, setUnavailable] = useState<boolean>(() => !recordsReadable(storage));

  useEffect(() => {
    if (storage === null) return;
    const onStorage = (event: StorageEvent): void => {
      if (event.key !== null && event.key !== RECORDS_KEY) return;
      setRecords(loadRecords(storage));
      setUnavailable(!recordsReadable(storage));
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

  return { records, unavailable, remove, removeAll };
}
