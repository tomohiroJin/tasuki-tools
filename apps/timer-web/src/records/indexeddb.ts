/**
 * IndexedDB を使った完成記録の永続化
 * 要件（`docs/plans/tdd-mob-pro-timer/spec.md`）: FR-028
 *
 * DB を開く・取引を 1 つ開いて要求の成功で解決する、の 2 つは track の端末の保存と同じ知識なので、
 * `@tasuki/web-kit/device` に置いてある（#723。`docs/adr/0015` の追記（2026-11-30・#723））。
 * ここに残るのは timer だけが持つもの（DB 名・ストアと `completedAt` の索引・読んだ値の畳み方・確定を待つ全削除）。
 * **保存と 1 件の削除は、取引の確定でなく要求の成功で解決する**（track の書き込みは確定を待つ。揃えていない）。
 */

import type { CompletionRecord } from "@tasuki/timer-core";
import { openDatabase, requestInStore } from "@tasuki/web-kit/device";
import { recordsFromStore } from "./stored-record.js";

const DB_NAME = "tdd-mob-pro-timer";
const DB_VERSION = 1;
const STORE_NAME = "completion-records";

/** IndexedDB を開く */
function openDb(): Promise<IDBDatabase> {
  return openDatabase(DB_NAME, DB_VERSION, (db) => {
    if (!db.objectStoreNames.contains(STORE_NAME)) {
      const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
      store.createIndex("completedAt", "completedAt", { unique: false });
    }
  });
}

/**
 * 完成記録を保存する（FR-028）
 */
export async function saveRecord(record: CompletionRecord): Promise<void> {
  const db = await openDb();
  return requestInStore(db, STORE_NAME, "readwrite", (store) => store.put(record), () => undefined);
}

/**
 * 全完成記録を取得する
 *
 * 読んだ値は {@link recordsFromStore} でいまの形へ畳み、読めない値は一覧から外す（#91・E18）。
 * **`DB_VERSION` は変えない** —— 形の移行は読むときに行い、保存し直さない。
 */
export async function loadRecords(): Promise<CompletionRecord[]> {
  const db = await openDb();
  return requestInStore(
    db,
    STORE_NAME,
    "readonly",
    (store) => store.index("completedAt").getAll(),
    (request) => recordsFromStore(request.result as unknown[]),
  );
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
  return requestInStore(db, STORE_NAME, "readwrite", (store) => store.delete(id), () => undefined);
}
