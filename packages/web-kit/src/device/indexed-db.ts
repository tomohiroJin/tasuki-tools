/**
 * IndexedDB の土台（端末 I/O・#723）: DB を開く・取引を 1 つ開いて要求を 1 つ出す、を Promise にする。
 * timer の完成記録（`apps/timer-web/src/records/indexeddb.ts`）と track の端末の保存（`apps/track-web/src/storage/saved-store.ts`）が使う
 * （寄せる前は track が timer の写しを持っていた）。
 *
 * - DB 名・版・ストアと索引の作り方・読んだ値の検証は、使う側が引数で渡す（ここはドメインの語彙を持たない）
 * - **投げない。** `indexedDB` が無い・`open` や `transaction` が投げたときも、返した Promise の拒否になる
 * - **ここにあるのは「要求の成功で解決する」形だけ。** 取引の確定（`oncomplete`）を待って解決する書き込みは置いていない。
 *   timer の全削除と track の書き込みがその形だが、失敗の伝え方（要求の失敗も聞くか・`tx.error` が無いときに代わりの例外を作るか）が
 *   道具ごとに違うので、各アプリが取引を自分で開く（揃えると、拒否の値が変わる）
 */

/** DB を開く。版が上がるとき（最初に開いたときを含む）は、開けたと知らせる前に `upgrade` へその DB を渡す */
export function openDatabase(name: string, version: number, upgrade: (db: IDBDatabase) => void): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, version);
    request.onupgradeneeded = () => upgrade(request.result);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * 取引を 1 つ開き、`ask` がストアへ出した要求の成功で解決する（値は `onSuccess` が要求から作る）。
 * 要求が失敗したら、その `error` で拒否する。取引が確定したら DB を閉じる。
 * **取引の失敗・中断は聞かない**（要求が成功したあとに取引が中断しても、解決済みのまま）。
 */
export function requestInStore<R, T>(
  db: IDBDatabase,
  storeName: string,
  mode: IDBTransactionMode,
  ask: (store: IDBObjectStore) => IDBRequest<R>,
  onSuccess: (request: IDBRequest<R>) => T,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const request = ask(tx.objectStore(storeName));
    request.onsuccess = () => resolve(onSuccess(request));
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => db.close();
  });
}
