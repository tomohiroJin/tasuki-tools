/**
 * 端末（IndexedDB）に残した記録の出し入れ（#476 第 2 段・設計 §3 B7）。
 *
 * DB を開く・取引を 1 つ開いて要求の成功で解決する（読むとき）、の 2 つは timer の完成記録と同じ知識なので、
 * `@tasuki/web-kit/device` に置いてある（#723。`docs/adr/0015` の追記（2026-11-30・#723）。#476 第 2 段では timer の写しにしていた）。
 * 書き込み（下の `write`）は寄せていない: 取引の確定を待って解決し、上限を超えた分を同じ取引で消すのは track だけで、
 * timer の保存は要求の成功で解決する（揃えると、保存が終わったと言える時点が変わる）。
 * DB 名 `tasuki-track`・ストア 1 つ。ブラウザの API は、このファイルと寄せた先に閉じる（原則 VI）。
 * 読んだ値は {@link recordsFromStore} で検証し、読めない値は一覧から外す。**`DB_VERSION` は変えない**（形の移行は読むときに行う）。
 */
import { openDatabase, requestInStore } from '@tasuki/web-kit/device';
import { evictedIds, newestFirst, recordsFromStore, type SavedRecord } from './saved-record';

const DB_NAME = 'tasuki-track';
const DB_VERSION = 1;
const STORE_NAME = 'saved-records';

function openDb(): Promise<IDBDatabase> {
  return openDatabase(DB_NAME, DB_VERSION, (db) => {
    if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: 'id' });
  });
}

/** 書き込みの取引を 1 つ開き、取引が確定したら解決する。 */
async function write(run: (store: IDBObjectStore) => void): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
    run(tx.objectStore(STORE_NAME));
  });
}

/** 残した記録を新しい順に読む。読めない値は外す。 */
export async function loadSaved(): Promise<SavedRecord[]> {
  const db = await openDb();
  return requestInStore(
    db,
    STORE_NAME,
    'readonly',
    (store) => store.getAll(),
    (request) => newestFirst(recordsFromStore(request.result as unknown[])),
  );
}

/**
 * 1 件を残す。上限（`MAX_SAVED_RECORDS`）を超えたら、同じ取引の中で、いちばん古い記録から消す。
 * 数えるのは読める記録だけ（読めない値は一覧に出ないので、数にも入れない）。
 */
export function saveRecord(record: SavedRecord): Promise<void> {
  return write((store) => {
    store.put(record);
    const all = store.getAll();
    all.onsuccess = () => {
      for (const id of evictedIds(recordsFromStore(all.result as unknown[]), record.id)) store.delete(id);
    };
  });
}

/** 1 件を消す。 */
export function deleteSaved(id: string): Promise<void> {
  return write((store) => {
    store.delete(id);
  });
}

/**
 * 渡した ID の記録を消す（「全部消す」: 一覧に見えていた記録だけ。押した時点のストアは読み直さない）。
 * 一覧に出ない記録（新しい版・壊れた値）と、一覧を読んだ後に別のタブで残した記録は消さない（B5・B7）。
 */
export function deleteMany(ids: readonly string[]): Promise<void> {
  return write((store) => {
    for (const id of ids) store.delete(id);
  });
}
