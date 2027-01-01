/**
 * 描き方の倒し方と、Worker への送り方の状態遷移（ADR 0044 決定 2・3・計画の「倒し方」「送り方」）。純粋判断なので、偽の送り口で回す。
 */
import { describe, expect, it, vi } from 'vitest';
import { atlasKeyOf } from '../src/stage/face-atlas';
import { atlasRequestsOf, createMainPaint, createSender, fallbackFor, initialRenderMode, type AtlasRequest, type SenderDeps } from '../src/stage/render-mode';
import type { DieBuild, TrayDraw } from '../src/stage/stage-scene';
import type { TokenColor } from '../src/stage/stage-colors';
import type { DrawMessage } from '../src/stage/worker-protocol';

describe('倒し方（fallbackFor・initialRenderMode）', () => {
  it('Given Worker か transferControlToOffscreen の型が無い / When 初めの描き方を決める / Then main', () => {
    expect(initialRenderMode({ worker: false, transferControl: true })).toBe('main');
    expect(initialRenderMode({ worker: true, transferControl: false })).toBe('main');
    expect(initialRenderMode({ worker: true, transferControl: true })).toBe('worker');
  });

  it('Given ready の前 / When new Worker が投げた・error・unavailable・failed・契約違反・文脈の喪失 / Then main へ倒れる', () => {
    for (const event of ['constructorThrew', 'workerError', 'unavailable', 'failed', 'invalidReply', 'contextLost'] as const) {
      expect(fallbackFor(event, 'beforeReady'), event).toEqual({ to: 'main' });
    }
  });

  it('Given ready の後 / When error・failed・契約違反・（来ないはずの）unavailable / Then 数字の盤（importFailed）', () => {
    for (const event of ['workerError', 'failed', 'invalidReply', 'unavailable'] as const) {
      expect(fallbackFor(event, 'afterReady'), event).toEqual({ to: 'numbers', via: 'importFailed' });
    }
  });

  it('Given ready の後 / When 文脈を失った / Then 数字の盤（contextLost）', () => {
    expect(fallbackFor('contextLost', 'afterReady')).toEqual({ to: 'numbers', via: 'contextLost' });
  });

  it('Given 主スレッド用の描画器 / When 塊が読めない / Then 数字の盤（importFailed）。作れない / Then 数字の盤（webgl2）。ready の前後を問わない', () => {
    for (const phase of ['beforeReady', 'afterReady'] as const) {
      expect(fallbackFor('mainImportRejected', phase)).toEqual({ to: 'numbers', via: 'importFailed' });
      expect(fallbackFor('mainUnavailable', phase)).toEqual({ to: 'numbers', via: 'webgl2' });
    }
  });

});

describe('格子の鍵（atlasKeyOf）', () => {
  const color: TokenColor = { css: '#aa0000', value: 0xaa0000 };
  const base = { kind: 'd6', texts: [{ text: '3', underline: false }], color, cellPx: 256, plate: false } as const;

  it('Given 形・字・色・マスの大きさ・札かどうか / When 鍵を作る / Then どれが違っても鍵が違い、同じなら同じ', () => {
    const key = atlasKeyOf(base);
    expect(atlasKeyOf({ ...base })).toBe(key);
    expect(atlasKeyOf({ ...base, kind: 'd8' })).not.toBe(key);
    expect(atlasKeyOf({ ...base, texts: [{ text: '4', underline: false }] })).not.toBe(key);
    expect(atlasKeyOf({ ...base, texts: [{ text: '3', underline: true }] })).not.toBe(key);
    expect(atlasKeyOf({ ...base, color: { css: '#00aa00', value: 0x00aa00 } })).not.toBe(key);
    expect(atlasKeyOf({ ...base, cellPx: 128 })).not.toBe(key);
    const plate = atlasKeyOf({ ...base, plate: true });
    expect(plate).not.toBe(key);
    expect(atlasKeyOf({ ...base, plate: true, ink: 'dark' }), '字の濃淡').not.toBe(plate);
    expect(atlasKeyOf({ ...base, plate: true, ink: 'light' }), '省けば象牙').toBe(plate);
    expect(new Set((['light', 'dark', 'bare'] as const).map((ink) => atlasKeyOf({ ...base, plate: true, ink }))).size, '縁の有無').toBe(3);
  });
});

// ---- 送り方 ----

const RED: TokenColor = { css: '#aa0000', value: 0xaa0000 };
const SETTINGS = { labelPx: 256, plate: false, material: 'standard' } as const;

function dieBuild(texts: string): DieBuild {
  return {
    physical: [{ kind: 'd6', source: 0, role: 'single' }],
    colors: ['ruby'],
    labels: { kind: 'labels', perDie: [[{ text: texts, underline: false }]] },
    atlasFor: () => {
      throw new Error('主スレッドでは引かない');
    },
  };
}

const noneBuild: DieBuild = { physical: [{ kind: 'd6', source: 0, role: 'single' }], colors: ['ruby'], labels: { kind: 'none' }, atlasFor: dieBuild('1').atlasFor };

function frame(key: string, build: DieBuild | null, poseValue = 0): TrayDraw {
  return { key, slot: 0, board: { width: 16, depth: 12 }, build, pose: build === null ? null : new Float32Array([poseValue]) };
}

interface Deferred {
  readonly request: AtlasRequest;
  readonly resolve: () => void;
  readonly reject: () => void;
  readonly bitmap: ImageBitmap;
}

function harness(initial: () => readonly TrayDraw[] = () => [frame('a', dieBuild('3'))]) {
  let composer = initial;
  const posts: { message: DrawMessage; transfer: readonly ImageBitmap[] }[] = [];
  const painted: boolean[] = [];
  const deferreds: Deferred[] = [];
  const failures = vi.fn();
  const compose = vi.fn(() => composer());
  const deps: SenderDeps = {
    compose,
    rects: () => [{ slot: 0, x: 0, y: 0, width: 100, height: 100 }],
    atlasRequestsOf: (build) => atlasRequestsOf(build, SETTINGS, () => RED),
    makeBitmap: (request) =>
      new Promise<ImageBitmap>((resolve, reject) => {
        const bitmap = { request } as unknown as ImageBitmap;
        deferreds.push({ request, bitmap, resolve: () => resolve(bitmap), reject: () => reject(new Error('作れない')) });
      }),
    post: (message, transfer) => posts.push({ message, transfer }),
    onFailure: failures,
    onPainted: (value) => painted.push(value),
  };
  const sender = createSender(deps);
  return {
    sender,
    posts,
    painted,
    deferreds,
    failures,
    compose,
    setComposer(next: () => readonly TrayDraw[]) {
      composer = next;
    },
    /** 作りかけの画像を全部解く（`createImageBitmap` が終わる） */
    async settleImages() {
      for (const d of deferreds.splice(0)) d.resolve();
      await Promise.resolve();
      await Promise.resolve();
    },
    last() {
      return posts[posts.length - 1] as (typeof posts)[number];
    },
  };
}

/** 世代 1 を始めて ready まで進める。画像は呼び出し側が解く */
function started(h = harness()) {
  h.sender.reset(1);
  h.sender.ready(1);
  return h;
}

describe('送り方: 1 つまで', () => {
  it('Given 送った後 / When 返事が来る前に次の要りが 2 回来る / Then 2 つ目は送らず、drawn の後に 1 回だけ送る', async () => {
    const h = started();
    h.sender.draw();
    await h.settleImages();
    expect(h.posts).toHaveLength(1);
    h.sender.draw();
    h.sender.draw();
    expect(h.posts).toHaveLength(1);
    h.sender.onDrawn(1, h.posts[0]!.message.seq);
    expect(h.posts).toHaveLength(2);
    h.sender.onDrawn(1, h.posts[1]!.message.seq);
    expect(h.posts).toHaveLength(2);
  });

  it('Given 要りが無い / When drawn が来る / Then 送らない', async () => {
    const h = started(harness(() => [frame('a', noneBuild)]));
    h.sender.draw();
    await h.settleImages();
    h.sender.onDrawn(1, 1);
    expect(h.posts).toHaveLength(1);
  });

  it('Given ready の前 / When 要りが来る / Then 送らず、ready で送る', () => {
    const h = harness();
    h.sender.reset(1);
    h.sender.draw();
    expect(h.posts).toHaveLength(0);
    h.sender.ready(1);
    expect(h.posts).toHaveLength(1);
  });

  it('Given 世代が違う ready・drawn / When 来る / Then 捨てる', () => {
    const h = harness();
    h.sender.reset(2);
    h.sender.draw();
    h.sender.ready(1);
    expect(h.posts).toHaveLength(0);
    h.sender.ready(2);
    expect(h.posts).toHaveLength(1);
    h.sender.draw();
    h.sender.onDrawn(1, h.posts[0]!.message.seq);
    expect(h.posts).toHaveLength(1);
  });
});

describe('送り方: 姿と載せ物は送る瞬間に決める', () => {
  it('Given 送っている間に、新しい鍵の盤の要りが 2 回来る / When 返事が来る / Then 次の 1 回の送りに、その盤の組み立てが載る（上書きで消えない）', () => {
    const h = started(harness(() => [frame('a', noneBuild)]));
    h.sender.draw();
    h.setComposer(() => [frame('a', noneBuild), frame('b', noneBuild)]);
    h.sender.draw();
    h.sender.draw();
    expect(h.posts).toHaveLength(1);
    h.sender.onDrawn(1, 1);
    expect(h.posts).toHaveLength(2);
    expect(h.last().message.builds.map((b) => b.key)).toEqual(['b']);
    h.sender.onDrawn(1, 2);
    expect(h.posts).toHaveLength(2);
  });

  it('Given 送っている間に、新しい鍵の盤（格子つき）の要りが 2 回来る / When 返事が来て画像が揃う / Then 組み立てと格子が 1 度ずつ載る', async () => {
    const h = started(harness(() => [frame('a', noneBuild)]));
    h.sender.draw();
    h.setComposer(() => [frame('a', noneBuild), frame('b', dieBuild('5'))]);
    h.sender.draw();
    h.sender.draw();
    h.sender.onDrawn(1, 1);
    await h.settleImages();
    h.sender.onDrawn(1, 2);
    expect(h.last().message.builds.map((b) => b.key)).toEqual(['b']);
    expect(h.last().message.atlases).toHaveLength(1);
    expect(h.posts.flatMap((p) => p.message.builds.map((b) => b.key))).toEqual(['a', 'b']);
  });

  it('Given 載せた鍵 / When 次に送る / Then 同じ組み立て・格子を載せない', async () => {
    const h = started();
    h.sender.draw();
    h.sender.onDrawn(1, 1);
    await h.settleImages();
    expect(h.last().message.builds).toHaveLength(1);
    expect(h.last().message.atlases).toHaveLength(1);
    h.sender.onDrawn(1, h.last().message.seq);
    h.sender.draw();
    expect(h.last().message.builds).toHaveLength(0);
    expect(h.last().message.atlases).toHaveLength(0);
  });

  it('Given 数字なしで載せた盤 / When 同じ鍵が数字つきの組み立てになる / Then 画像が揃ってから、組み立てと格子を載せ直す', async () => {
    // Given
    const h = started(harness(() => [frame('a', noneBuild)]));
    h.sender.draw();
    h.sender.onDrawn(1, 1);
    h.setComposer(() => [frame('a', dieBuild('5'))]);

    // When
    h.sender.draw();
    const waiting = h.last().message;
    h.sender.onDrawn(1, waiting.seq);
    await h.settleImages();

    // Then
    expect(waiting.builds).toHaveLength(0);
    expect(h.last().message.builds.map((b) => [b.key, b.labels.kind])).toEqual([['a', 'labels']]);
    expect(h.last().message.atlases).toHaveLength(1);
    expect(h.last().message.frames[0]?.pose).not.toBeNull();
  });

  it('Given 盤が画面から外れた（Worker が組み立てを解く） / When その盤が戻る / Then 組み立てを載せ直す（外れた盤の鍵を覚えない）', () => {
    const h = started(harness(() => [frame('a', noneBuild), frame('b', noneBuild)]));
    h.sender.draw();
    expect(h.last().message.builds.map((b) => b.key)).toEqual(['a', 'b']);
    h.sender.onDrawn(1, 1);
    // b が外れる
    h.setComposer(() => [frame('a', noneBuild)]);
    h.sender.draw();
    expect(h.last().message.builds).toHaveLength(0);
    h.sender.onDrawn(1, 2);
    // b が戻る
    h.setComposer(() => [frame('a', noneBuild), frame('b', noneBuild)]);
    h.sender.draw();
    expect(h.last().message.builds.map((b) => b.key)).toEqual(['b']);
  });

  it('Given 2 度目の init（世代が替わる） / When 次に送る / Then 全部の組み立てと格子が載り直る', async () => {
    const h = started();
    h.sender.draw();
    h.sender.onDrawn(1, 1);
    await h.settleImages();
    h.sender.onDrawn(1, h.last().message.seq);
    h.sender.reset(2);
    h.sender.ready(2);
    h.sender.draw();
    h.sender.onDrawn(2, h.last().message.seq);
    await h.settleImages();
    const message = h.last().message;
    expect(message.gen).toBe(2);
    expect(message.builds.map((b) => b.key)).toEqual(['a']);
    expect(message.atlases).toHaveLength(1);
  });

  it('Given 返事の時刻の姿 / When 返事の後に送る / Then 覚えた古い姿でなく、その時の composeNow の姿', () => {
    let pose = 1;
    const h = started(harness(() => [frame('a', noneBuild, pose)]));
    h.sender.draw();
    pose = 2;
    h.sender.draw();
    pose = 7;
    h.sender.onDrawn(1, 1);
    expect(Array.from(h.last().message.frames[0]!.pose as Float32Array)).toEqual([7]);
  });

  it('Given 送れる状態 / When draw に渡った姿で送る / Then その姿を使い、composeNow を呼ばない。返事の後は composeNow を呼ぶ', () => {
    const h = started();
    h.sender.draw([frame('a', noneBuild, 9)]);
    expect(h.compose).not.toHaveBeenCalled();
    expect(Array.from(h.last().message.frames[0]!.pose as Float32Array)).toEqual([9]);
    h.sender.draw();
    h.sender.onDrawn(1, 1);
    expect(h.compose).toHaveBeenCalledTimes(1);
  });

  it('Given 同じ格子を使う盤が 2 つ / When 送る / Then 画像は 1 回だけ作り、1 回だけ載せる', async () => {
    const h = started(harness(() => [frame('a', dieBuild('3')), frame('b', dieBuild('3'))]));
    h.sender.draw();
    expect(h.deferreds).toHaveLength(1);
    h.sender.onDrawn(1, 1);
    await h.settleImages();
    expect(h.last().message.atlases).toHaveLength(1);
    expect(h.last().message.builds.map((b) => b.key)).toEqual(['a', 'b']);
  });

  it('Given 数字を貼らない盤（伏せた札） / When 送る / Then 格子を作らず、組み立てはすぐ載る', () => {
    const h = started(harness(() => [frame('a', noneBuild)]));
    h.sender.draw();
    expect(h.deferreds).toHaveLength(0);
    expect(h.last().message.builds.map((b) => b.key)).toEqual(['a']);
    expect(h.last().message.atlases).toHaveLength(0);
  });

  it('Given 載せる送り / When 通信の本文を見る / Then 移す画像は転送の一覧にも入り、姿は複製で（移さない）送る', async () => {
    const pose = new Float32Array([1, 2, 3]);
    const h = started(harness(() => [{ ...frame('a', dieBuild('3')), pose }]));
    h.sender.draw();
    h.sender.onDrawn(1, 1);
    await h.settleImages();
    const { message, transfer } = h.last();
    expect(transfer).toEqual(message.atlases.map((a) => a.bitmap));
    expect(message.frames[0]!.pose).toBe(pose);
    expect(transfer.includes(pose as unknown as ImageBitmap)).toBe(false);
  });
});

describe('送り方: 格子の画像を待つ', () => {
  it('Given 画像が揃っていない / When 送る / Then 組み立てを載せず空の盤（pose も null）で送る', () => {
    const h = started();
    h.sender.draw();
    expect(h.posts).toHaveLength(1);
    const message = h.last().message;
    expect(message.builds).toHaveLength(0);
    expect(message.atlases).toHaveLength(0);
    expect(message.frames[0]!.pose).toBeNull();
  });

  it('Given 画像を待っている間 / When data-painted を見る / Then false', async () => {
    const h = started();
    h.sender.draw();
    h.sender.onDrawn(1, 1);
    h.sender.onPresented(1, 1);
    expect(h.painted.at(-1) ?? false).toBe(false);
    await h.settleImages();
    h.sender.onDrawn(1, h.last().message.seq);
    h.sender.onPresented(1, h.last().message.seq);
    expect(h.painted.at(-1)).toBe(true);
  });

  it('Given 送っていない / When 画像が揃う / Then その場で組み立てと格子を同じ送りに載せる', async () => {
    const h = started();
    h.sender.draw();
    h.sender.onDrawn(1, 1);
    expect(h.posts).toHaveLength(1);
    await h.settleImages();
    expect(h.posts).toHaveLength(2);
    expect(h.last().message.builds.map((b) => b.key)).toEqual(['a']);
    expect(h.last().message.atlases).toHaveLength(1);
  });

  it('Given 送っている最中に画像が揃う / When drawn が来る / Then その後に載せる', async () => {
    const h = started(harness(() => [frame('a', dieBuild('3'))]));
    h.sender.draw();
    expect(h.posts).toHaveLength(1);
    await h.settleImages();
    expect(h.posts).toHaveLength(1);
    h.sender.onDrawn(1, 1);
    expect(h.posts).toHaveLength(2);
    expect(h.last().message.builds.map((b) => b.key)).toEqual(['a']);
  });

  it('Given 画像の作成が reject / When 起きる / Then onFailure を 1 度だけ', async () => {
    const h = started(harness(() => [frame('a', dieBuild('3')), frame('b', dieBuild('4'))]));
    h.sender.draw();
    for (const d of h.deferreds.splice(0)) d.reject();
    await Promise.resolve();
    await Promise.resolve();
    expect(h.failures).toHaveBeenCalledTimes(1);
  });

  it('Given 世代が替わった後に前の世代の画像が揃う / When 起きる / Then 載せない', async () => {
    const h = started();
    h.sender.draw();
    h.sender.reset(2);
    h.sender.ready(2);
    await h.settleImages();
    expect(h.posts.filter((p) => p.message.gen === 1).every((p) => p.message.builds.length === 0)).toBe(true);
  });
});

describe('送り方: data-painted', () => {
  it('Given 初め / When ready が来ない・来ても 1 度も送っていない / Then false のまま（どちらの seq も 0 で等しいことから立てない）', () => {
    const h = harness();
    h.sender.reset(1);
    h.sender.onPresented(1, 0);
    expect(h.painted.at(-1) ?? false).toBe(false);
    h.sender.ready(1);
    h.sender.onPresented(1, 0);
    expect(h.painted.at(-1) ?? false).toBe(false);
  });

  it('Given 最後に送った seq の presented / When 来る / Then true。drawn だけでは立てない', () => {
    const h = started(harness(() => [frame('a', noneBuild)]));
    h.sender.draw();
    h.sender.onDrawn(1, 1);
    expect(h.painted.at(-1) ?? false).toBe(false);
    h.sender.onPresented(1, 1);
    expect(h.painted.at(-1)).toBe(true);
  });

  it('Given 古い seq・古い世代の presented / When 来る / Then 立てない', () => {
    const h = started(harness(() => [frame('a', noneBuild)]));
    h.sender.draw();
    h.sender.onDrawn(1, 1);
    h.sender.draw();
    h.sender.onPresented(1, 1);
    expect(h.painted.at(-1) ?? false).toBe(false);
    h.sender.onDrawn(1, 2);
    h.sender.onPresented(9, 2);
    expect(h.painted.at(-1) ?? false).toBe(false);
  });

  it('Given 要りが残っている / When presented が来る / Then 立てない。要りが立つと false に戻る', () => {
    const h = started(harness(() => [frame('a', noneBuild)]));
    h.sender.draw();
    h.sender.draw();
    expect(h.painted.at(-1) ?? false).toBe(false);
    h.sender.onPresented(1, 1);
    expect(h.painted.at(-1) ?? false).toBe(false);
    h.sender.onDrawn(1, 1);
    h.sender.onPresented(1, 2);
    expect(h.painted.at(-1)).toBe(true);
    h.sender.draw();
    expect(h.painted.at(-1)).toBe(false);
  });
});

describe('送り方: composeNow', () => {
  it('Given composeNow が投げる / When 返事の後に送ろうとする / Then onFailure を 1 度だけ呼び、以後は送らない', () => {
    const h = started(harness(() => [frame('a', noneBuild)]));
    h.sender.draw();
    h.setComposer(() => {
      throw new Error('姿を組めない');
    });
    h.sender.draw();
    h.sender.onDrawn(1, 1);
    h.sender.draw();
    h.sender.onDrawn(1, 1);
    expect(h.failures).toHaveBeenCalledTimes(1);
    expect(h.posts).toHaveLength(1);
  });

  it('Given stop の後 / When 要りや返事が来る / Then 送らない', () => {
    const h = started();
    h.sender.stop();
    h.sender.draw();
    expect(h.posts).toHaveLength(0);
  });
});

describe('主スレッドで描く道の data-painted（createMainPaint）', () => {
  it('Given 初め / When 何も描いていない / Then false（通知もしない）', () => {
    const seen: boolean[] = [];
    createMainPaint((value) => seen.push(value));
    expect(seen).toEqual([]);
  });

  it('Given 描いた / When drew / Then true（転がりが続いていても、描いた絵が撮る絵）。描き直しの要りが立つ（requested）と false に戻り、描くと true。同じ値は 2 度知らせない', () => {
    const seen: boolean[] = [];
    const paint = createMainPaint((value) => seen.push(value));
    paint.requested();
    expect(seen, '初めから偽なので、要りが立っても知らせない').toEqual([]);
    paint.drew();
    expect(seen).toEqual([true]);
    paint.drew();
    expect(seen).toEqual([true]);
    paint.requested();
    expect(seen).toEqual([true, false]);
    paint.drew();
    expect(seen).toEqual([true, false, true]);
  });
});

describe('atlasRequestsOf', () => {
  it('Given 数字を貼る組み立て / When 要る格子を引く / Then ダイスごとの形・字・色・マスの大きさ・札かどうかの鍵を返す', () => {
    const requests = atlasRequestsOf(dieBuild('3'), { labelPx: 128, plate: true, material: 'crystal' }, () => RED);
    expect(requests).toEqual([
      {
        key: atlasKeyOf({ kind: 'd6', texts: [{ text: '3', underline: false }], color: RED, cellPx: 128, plate: true }),
        kind: 'd6',
        texts: [{ text: '3', underline: false }],
        color: RED,
        ink: 'light',
      },
    ]);
  });

  it('Given 数字の無い組み立て / When 引く / Then 空', () => {
    expect(atlasRequestsOf(noneBuild, SETTINGS, () => RED)).toEqual([]);
  });

  it('Given 金属の銀（無色） / When 引く / Then 暗い字の格子を頼む（鍵にも入る）', () => {
    const [request] = atlasRequestsOf({ ...dieBuild('3'), colors: ['clear'] }, { labelPx: 256, plate: true, material: 'metal' }, () => RED);
    expect(request?.ink).toBe('dark');
    expect(request?.key).toBe(atlasKeyOf({ kind: 'd6', texts: [{ text: '3', underline: false }], color: RED, cellPx: 256, plate: true, ink: 'dark' }));
  });
});

describe('送り方: 字だけが替わる（表記の切り替え。#914）', () => {
  /** 載せ終えて、画像も届いた状態まで進める */
  async function sentAll(initial: () => readonly TrayDraw[]) {
    const h = started(harness(initial));
    h.sender.draw();
    h.sender.onDrawn(1, 1);
    await h.settleImages();
    h.sender.onDrawn(1, h.last().message.seq);
    return h;
  }

  it('Given 数字で載せた盤 / When 同じ鍵の字が替わる / Then 画像が揃うまで今の組み立てのまま姿を送り、揃ったら組み立てと格子を載せ直す', async () => {
    const pose = new Float32Array([1]);
    const h = await sentAll(() => [{ ...frame('a', dieBuild('3')), pose }]);
    h.setComposer(() => [{ ...frame('a', dieBuild('三')), pose }]);

    h.sender.draw();
    const waiting = h.last().message;
    expect(waiting.builds).toHaveLength(0);
    expect(waiting.frames[0]!.pose).toBe(pose);
    h.sender.onDrawn(1, waiting.seq);
    await h.settleImages();

    expect(h.last().message.builds.map((b) => b.key)).toEqual(['a']);
    expect(h.last().message.atlases).toHaveLength(1);
  });
});
