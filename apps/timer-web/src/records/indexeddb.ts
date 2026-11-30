/**
 * IndexedDB を使った完成記録の永続化
 * 要件（`docs/plans/tdd-mob-pro-timer/spec.md`）: FR-028
 */

import type { CompletionRecord } from "@tasuki/timer-core";
import { recordsFromStore } from "./stored-record.js";

const DB_NAME = "tdd-mob-pro-timer";
const DB_VERSION = 1;
const STORE_NAME = "completion-records";

/** IndexedDB を開く */
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("completedAt", "completedAt", { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * 完成記録を保存する（FR-028）
 */
export async function saveRecord(record: CompletionRecord): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const request = store.put(record);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => db.close();
  });
}

/**
 * 全完成記録を取得する
 *
 * 読んだ値は {@link recordsFromStore} でいまの形へ畳み、読めない値は一覧から外す（#91・E18）。
 * **`DB_VERSION` は変えない** —— 形の移行は読むときに行い、保存し直さない。
 */
export async function loadRecords(): Promise<CompletionRecord[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const index = store.index("completedAt");
    const request = index.getAll();
    request.onsuccess = () => resolve(recordsFromStore(request.result as unknown[]));
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => db.close();
  });
}

/**
 * この端末の完成記録をすべて消す（#671）。端末の外には何も送らない。
 */
export async function clearRecords(): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const request = store.clear();
    // 消したと言えるのは transaction が確定してから（request の成功だけでは、確定前に中断し得る）
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => reject(tx.error ?? new Error("記録の全削除が失敗しました"));
    tx.onabort = () => reject(tx.error ?? new Error("記録の全削除が中断されました"));
  });
}

/**
 * 特定の記録を削除する
 */
export async function deleteRecord(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const request = store.delete(id);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => db.close();
  });
}
