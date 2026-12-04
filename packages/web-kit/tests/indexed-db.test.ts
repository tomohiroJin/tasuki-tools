import { afterEach, describe, expect, it, vi } from 'vitest';
import { openDatabase, requestInStore } from '../src/device/index.js';

/**
 * `@tasuki/web-kit/device` の IndexedDB の土台（#723）。timer の完成記録と track の端末の保存が使う。
 * 期待値は、寄せる前の 2 本の実装が行っていたこと（要求の成功で解決する・取引の確定で DB を閉じる）を写した。
 * IndexedDB は jsdom に無いので、各アプリのテストと同じく手書きの代役を置く（依存の fake-indexeddb は足さない）。
 * 代役は通知を自分では起こさない。テストが `onsuccess`・`onerror`・`oncomplete` を呼んで、決着の時点を見る。
 */

type Handler = (() => void) | null;
interface FakeRequest {
  result: unknown;
  error: unknown;
  onsuccess: Handler;
  onerror: Handler;
  onupgradeneeded?: Handler;
}

const fakeRequest = (): FakeRequest => ({ result: undefined, error: null, onsuccess: null, onerror: null });

/** 決着したか・その値を、待たずに見られるようにする */
function watch<T>(promise: Promise<T>): { state: 'pending' | 'resolved' | 'rejected'; value?: unknown } {
  const seen: { state: 'pending' | 'resolved' | 'rejected'; value?: unknown } = { state: 'pending' };
  promise.then(
    (value) => Object.assign(seen, { state: 'resolved', value }),
    (error: unknown) => Object.assign(seen, { state: 'rejected', value: error }),
  );
  return seen;
}

const settle = async (): Promise<void> => {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('openDatabase', () => {
  function stubOpen(): { request: FakeRequest; open: ReturnType<typeof vi.fn> } {
    const request: FakeRequest = { ...fakeRequest(), onupgradeneeded: null };
    const open = vi.fn(() => request);
    vi.stubGlobal('indexedDB', { open });
    return { request, open };
  }

  it('渡した名前と版で開き、開けたら（onsuccess）その DB で解決する', async () => {
    // Given
    const { request, open } = stubOpen();
    const upgrade = vi.fn();
    // When
    const seen = watch(openDatabase('tasuki-test', 3, upgrade));
    // Then
    expect(open).toHaveBeenCalledWith('tasuki-test', 3);
    await settle();
    expect(seen.state).toBe('pending');
    // When 2
    const db = { name: 'db' };
    request.result = db;
    request.onsuccess?.();
    await settle();
    // Then 2
    expect(seen).toEqual({ state: 'resolved', value: db });
    expect(upgrade).not.toHaveBeenCalled();
  });

  it('版が上がるとき（onupgradeneeded）は、開けたと知らせる前に、その DB を upgrade に渡す', async () => {
    // Given
    const { request } = stubOpen();
    const order: string[] = [];
    const db = { name: 'db' };
    // When
    const seen = watch(
      openDatabase('tasuki-test', 1, (given) => {
        order.push(given === db ? 'upgrade(db)' : 'upgrade(other)');
      }),
    );
    request.result = db;
    request.onupgradeneeded?.();
    order.push(`state=${seen.state}`);
    request.onsuccess?.();
    await settle();
    // Then
    expect(order).toEqual(['upgrade(db)', 'state=pending']);
    expect(seen.state).toBe('resolved');
  });

  it('開けなかったら（onerror）、要求の error で拒否する', async () => {
    // Given
    const { request } = stubOpen();
    const upgrade = vi.fn();
    // When
    const seen = watch(openDatabase('tasuki-test', 1, upgrade));
    const error = new Error('VersionError');
    request.error = error;
    request.onerror?.();
    await settle();
    // Then
    expect(seen).toEqual({ state: 'rejected', value: error });
    expect(upgrade).not.toHaveBeenCalled();
  });

  it('indexedDB が無い環境では、投げずに拒否する', async () => {
    // Given
    vi.stubGlobal('indexedDB', undefined);
    let promise: Promise<IDBDatabase> | undefined;
    // When / Then（投げないことを見るため、呼び出しを expect で包む。操作と検証が同じ式になる）
    expect(() => {
      promise = openDatabase('tasuki-test', 1, () => {});
    }).not.toThrow();
    await expect(promise).rejects.toBeInstanceOf(TypeError);
  });

  it('open が投げたら（保存禁止の環境）、投げずにその例外で拒否する', async () => {
    // Given
    const error = new Error('SecurityError');
    vi.stubGlobal('indexedDB', {
      open: () => {
        throw error;
      },
    });
    // When / Then（拒否を rejects で見るので、操作と検証が同じ式になる）
    await expect(openDatabase('tasuki-test', 1, () => {})).rejects.toBe(error);
  });
});

describe('requestInStore', () => {
  function fakeDb() {
    const calls: unknown[][] = [];
    const request = fakeRequest();
    const store = { name: 'store' };
    const tx = {
      oncomplete: null as Handler,
      onerror: null as Handler,
      onabort: null as Handler,
      objectStore: (name: string) => {
        calls.push(['objectStore', name]);
        return store;
      },
    };
    const db = {
      transaction: (name: string, mode: string) => {
        calls.push(['transaction', name, mode]);
        return tx;
      },
      close: () => calls.push(['close']),
    };
    return { db: db as unknown as IDBDatabase, calls, request, store, tx };
  }

  it('渡したストアと種類で取引を 1 つ開き、そのストアを ask に渡す', () => {
    // Given
    const { db, calls, request, store } = fakeDb();
    const ask = vi.fn(() => request as unknown as IDBRequest<unknown>);
    // When
    void requestInStore(db, 'records', 'readwrite', ask, () => undefined);
    // Then
    expect(calls).toEqual([
      ['transaction', 'records', 'readwrite'],
      ['objectStore', 'records'],
    ]);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask).toHaveBeenCalledWith(store);
  });

  it('要求が成功したら（取引の確定を待たずに）、onSuccess が返した値で解決する', async () => {
    // Given
    const { db, calls, request } = fakeDb();
    // When
    const seen = watch(
      requestInStore(
        db,
        'records',
        'readonly',
        () => request as unknown as IDBRequest<number[]>,
        (done) => done.result.map((n) => n * 2),
      ),
    );
    // Then
    await settle();
    expect(seen.state).toBe('pending');
    // When 2
    request.result = [1, 2];
    request.onsuccess?.();
    await settle();
    // Then 2
    expect(seen).toEqual({ state: 'resolved', value: [2, 4] });
    expect(calls).not.toContainEqual(['close']);
  });

  it('DB を閉じるのは、取引が確定したとき（要求の成功では閉じない）', () => {
    // Given
    const { db, calls, request, tx } = fakeDb();
    // When
    void requestInStore(db, 'records', 'readonly', () => request as unknown as IDBRequest<unknown>, () => undefined);
    // Then
    expect(calls).not.toContainEqual(['close']);
    // When 2
    request.onsuccess?.();
    // Then 2
    expect(calls).not.toContainEqual(['close']);
    // When 3
    tx.oncomplete?.();
    // Then 3
    expect(calls.filter((c) => c[0] === 'close')).toHaveLength(1);
  });

  it('要求が失敗したら、要求の error で拒否する', async () => {
    // Given
    const { db, request } = fakeDb();
    const onSuccess = vi.fn();
    // When
    const seen = watch(requestInStore(db, 'records', 'readwrite', () => request as unknown as IDBRequest<unknown>, onSuccess));
    const error = new Error('QuotaExceededError');
    request.error = error;
    request.onerror?.();
    await settle();
    // Then
    expect(seen).toEqual({ state: 'rejected', value: error });
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('取引の失敗・中断は聞かない（確定を待つ書き込みは、使う側が取引を自分で開く）', () => {
    // Given
    const { db, request, tx } = fakeDb();
    // When
    void requestInStore(db, 'records', 'readwrite', () => request as unknown as IDBRequest<unknown>, () => undefined);
    // Then
    expect(tx.onerror).toBe(null);
    expect(tx.onabort).toBe(null);
    expect(typeof tx.oncomplete).toBe('function');
  });

  it('取引を開けなかったら（ストアが無い・DB が閉じている）、投げずにその例外で拒否し、ask を呼ばない', async () => {
    // Given
    const error = new Error('NotFoundError');
    const db = {
      transaction: () => {
        throw error;
      },
      close: vi.fn(),
    } as unknown as IDBDatabase;
    const ask = vi.fn();
    // When / Then（拒否を rejects で見るので、操作と検証が同じ式になる）
    await expect(requestInStore(db, 'missing', 'readonly', ask, () => undefined)).rejects.toBe(error);
    expect(ask).not.toHaveBeenCalled();
  });

  it('ask が投げたら（索引が無いなど）、投げずにその例外で拒否する', async () => {
    // Given
    const { db } = fakeDb();
    const error = new Error('NotFoundError');
    // When
    const promise = requestInStore(
      db,
      'records',
      'readonly',
      () => {
        throw error;
      },
      () => undefined,
    );
    // Then
    await expect(promise).rejects.toBe(error);
  });
});
