/**
 * 描き方の倒し方と、Worker への送り方の状態遷移（ADR 0044 決定 1〜3・計画の「倒し方」「送り方」）。純粋判断。
 * 大域（`Worker`・canvas・時計）には触れない。触るものは引数で受ける（`SenderDeps`）。
 *
 * - 倒し方: 3 段（Worker → 主スレッドの描画 → 数字の盤）。**`ready` を待つ期限では倒さない**（固まりは E2E の待ちで赤に見る。決定 2）
 * - 送り方（不変条件）:
 *   1. 送るのは 1 つまで（`drawn` が来るまで次の `draw` を送らない。`presented` は待たない）
 *   2. 姿と載せ物は、送る瞬間に決める。送れない間は「要り」だけを覚える（フレームの中身は覚えない）
 *   3. 世代が替わったら、送った鍵の集合を空にする（次の送りで全部載せ直す）
 *   4. `data-painted` は、最後に送った `seq` の `presented` が届き、要りが無く、格子の画像を待っていないときだけ真
 *   5. 格子の画像が揃っていない組み立ては載せない（空の盤で送り、揃ったらその場で送る）。ただし、数字つきで載せ済みの盤の字だけが替わる間（#914）は、載せ済みの組み立てのまま姿を送る
 *   6. `composeNow`（姿の組み立て）が投げたら `onFailure` を 1 度だけ呼び、以後は送らない
 */
import type { DiceColor } from '@tasuki/dice-core';
import type { SlotRect } from './camera-fit';
import { atlasKeyOf, type PlateInk } from './face-atlas';
import { plateInkOf, type RenderSettings } from './quality-settings';
import { labelsSignatureOf, type FaceText } from './face-labels';
import type { ShapeKind } from './shapes';
import type { TokenColor } from './stage-colors';
import type { DieBuild, TrayDraw } from './stage-scene';
import type { DrawAtlas, DrawBuild, DrawFrame, DrawMessage } from './worker-protocol';

// ---- 倒し方 ----

export type RenderMode = 'worker' | 'main';

/** 初めの描き方。`Worker` か `transferControlToOffscreen` の型が無い端末は、初めから主スレッドで描く（型の有無だけ見る。文脈は作らない） */
export function initialRenderMode(support: { readonly worker: boolean; readonly transferControl: boolean }): RenderMode {
  return support.worker && support.transferControl ? 'worker' : 'main';
}

/** 描画器が `ready`（作れた）の返事を返す前か後か */
export type Phase = 'beforeReady' | 'afterReady';

export type FailureEvent =
  /** `new Worker` が同期で投げた（canvas はまだ移していない） */
  | 'constructorThrew'
  /** Worker の `error`・`messageerror`（束が読めない・束の評価の例外） */
  | 'workerError'
  | 'unavailable'
  | 'failed'
  /** 契約に合わない返事 */
  | 'invalidReply'
  | 'contextLost'
  /** 主スレッドで描くための描画器の塊が読めない */
  | 'mainImportRejected'
  /** 主スレッドでも描画器を作れない */
  | 'mainUnavailable';

export type Fallback =
  | { readonly to: 'main' }
  /** `via` は `StageHost` の知らせの種類（`importFailed`＝`onRenderFailed`・`contextLost`・`webgl2`＝`onRendererUnavailable`） */
  | { readonly to: 'numbers'; readonly via: 'importFailed' | 'contextLost' | 'webgl2' };

const NUMBERS_FAILED: Fallback = { to: 'numbers', via: 'importFailed' };

/** 起きたことと段階から、倒し先を決める（計画の「倒し方」の表） */
export function fallbackFor(event: FailureEvent, phase: Phase): Fallback {
  switch (event) {
    case 'mainImportRejected':
      return NUMBERS_FAILED;
    case 'mainUnavailable':
      return { to: 'numbers', via: 'webgl2' };
    case 'contextLost':
      return phase === 'beforeReady' ? { to: 'main' } : { to: 'numbers', via: 'contextLost' };
    default:
      return phase === 'beforeReady' ? { to: 'main' } : NUMBERS_FAILED;
  }
}

/**
 * 主スレッドで描く道（`data-renderer="main"`）の `data-painted`。この道には `presented` が無いので、描くループがその `tick` で描き、
 * 描き終えて（`drew`）、その後に描き直しの要り（`requested`）が立っていないときに真、要りが立てば偽。初めは偽（通知もしない）。
 * 転がりが続くかは見ない（時計を止めた画面では、次の `tick` は来ず、最後に描いた絵が撮る絵になる）。
 * 前提: 主スレッドの canvas は、同じタスクで描いた絵が撮る絵に出る。
 */
export function createMainPaint(onPainted: (painted: boolean) => void): { drew(): void; requested(): void } {
  let painted = false;
  const set = (value: boolean): void => {
    if (value === painted) return;
    painted = value;
    onPainted(value);
  };
  return {
    drew: () => set(true),
    requested: () => set(false),
  };
}

// ---- 送り方 ----

/** 数字の格子 1 枚の注文 */
export interface AtlasRequest {
  readonly key: string;
  readonly kind: ShapeKind;
  readonly texts: readonly FaceText[];
  readonly color: TokenColor;
  readonly ink: PlateInk;
}

/** 組み立てに要る格子（数字を貼らない組み立ては空）。鍵は主スレッドと Worker で同じ `atlasKeyOf` */
export function atlasRequestsOf(build: Pick<DieBuild, 'physical' | 'colors' | 'labels'>, settings: Pick<RenderSettings, 'labelPx' | 'plate' | 'material'>, colorOf: (color: DiceColor) => TokenColor): readonly AtlasRequest[] {
  if (build.labels.kind !== 'labels') return [];
  const requests: AtlasRequest[] = [];
  build.physical.forEach((die, i) => {
    const texts = (build.labels as { readonly perDie: readonly (readonly FaceText[])[] }).perDie[i];
    if (texts === undefined) return;
    const name = build.colors[i] as DiceColor;
    const color = colorOf(name);
    const ink = plateInkOf(settings.material, name, die.kind);
    requests.push({ key: atlasKeyOf({ kind: die.kind, texts, color, cellPx: settings.labelPx, plate: settings.plate, ink }), kind: die.kind, texts, color, ink });
  });
  return requests;
}

export interface SenderDeps {
  /** 今の時刻で、全部の盤の姿を組む（選ぶ計算は進めない）。投げうる */
  readonly compose: () => readonly TrayDraw[];
  readonly rects: () => readonly SlotRect[];
  readonly atlasRequestsOf: (build: DieBuild) => readonly AtlasRequest[];
  /** 格子の画像を作る（非同期。reject したら `onFailure`） */
  readonly makeBitmap: (request: AtlasRequest) => Promise<ImageBitmap>;
  /** 送る。`transfer` は移す画像（姿は移さず複製） */
  readonly post: (message: DrawMessage, transfer: readonly ImageBitmap[]) => void;
  /** 姿の組み立て・格子の画像の作成が投げた（数字の盤へ退避する。1 度だけ） */
  readonly onFailure: () => void;
  /** `data-painted` の値が変わった */
  readonly onPainted: (painted: boolean) => void;
}

export interface Sender {
  /** 新しい世代を始める（2 度目の `init` の直前）。送った鍵・画像・要りを捨てる */
  reset(gen: number): void;
  ready(gen: number): void;
  /** 描き直しの要り。`frames` は、この瞬間に組んだもの（送れるときだけ使い、送れないときは捨てる） */
  draw(frames?: readonly TrayDraw[]): void;
  onDrawn(gen: number, seq: number): void;
  onPresented(gen: number, seq: number): void;
  /** 以後は送らない（部品が外れる） */
  stop(): void;
}

interface ImageEntry {
  state: 'pending' | 'ready';
  bitmap?: ImageBitmap;
}

function drawBuildOf(frame: TrayDraw): DrawBuild | null {
  const build = frame.build;
  if (build === null || build.labels.kind === 'failed') return null;
  return { key: frame.key, physical: build.physical.map((d) => ({ kind: d.kind, source: d.source, role: d.role })), colors: [...build.colors], labels: build.labels.kind === 'none' ? { kind: 'none' } : { kind: 'labels', perDie: build.labels.perDie.map((faces) => faces.map((f) => ({ text: f.text, underline: f.underline }))) } };
}

export function createSender(deps: SenderDeps): Sender {
  let gen = 0;
  let isReady = false;
  let inFlight = false;
  let dirty = false;
  let stopped = false;
  let seq = 0;
  let lastSent = 0;
  let presented = -1;
  /** 送った組み立ての、鍵ごとの字の鍵（`labelsSignatureOf`。数字なし → 数字つき・表記の切り替えで変わったら載せ直す） */
  let sentBuilds = new Map<string, string>();
  let sentAtlases = new Set<string>();
  let images = new Map<string, ImageEntry>();
  let lastPainted = false;

  const pending = (): number => [...images.values()].filter((entry) => entry.state === 'pending').length;

  function updatePainted(): void {
    const painted = !stopped && isReady && lastSent > 0 && presented === lastSent && !dirty && pending() === 0;
    if (painted === lastPainted) return;
    lastPainted = painted;
    deps.onPainted(painted);
  }

  function fail(): void {
    if (stopped) return;
    stopped = true;
    deps.onFailure();
    updatePainted();
  }

  function startImage(request: AtlasRequest): void {
    const mine = gen;
    const entry: ImageEntry = { state: 'pending' };
    images.set(request.key, entry);
    deps.makeBitmap(request).then(
      (bitmap) => {
        if (mine !== gen || stopped) {
          bitmap.close?.();
          return;
        }
        entry.state = 'ready';
        entry.bitmap = bitmap;
        dirty = true;
        updatePainted();
        flush();
      },
      () => {
        if (mine === gen) fail();
      },
    );
  }

  function flush(given?: readonly TrayDraw[]): void {
    if (stopped || !isReady || inFlight || !dirty) return;
    let frames: readonly TrayDraw[];
    try {
      frames = given ?? deps.compose();
    } catch {
      fail();
      return;
    }
    const builds: DrawBuild[] = [];
    const atlases: DrawAtlas[] = [];
    const transfer: ImageBitmap[] = [];
    const inBatch = new Set<string>();
    const outFrames: DrawFrame[] = [];
    for (const frame of frames) {
      const drawBuild = drawBuildOf(frame);
      let withPose = false;
      if (drawBuild !== null) {
        const sent = sentBuilds.get(frame.key);
        if (sent === labelsSignatureOf(drawBuild.labels)) {
          withPose = true;
        } else {
          const requests = deps.atlasRequestsOf(frame.build as DieBuild);
          let allReady = true;
          for (const request of requests) {
            if (sentAtlases.has(request.key) || inBatch.has(request.key)) continue;
            const image = images.get(request.key);
            if (image === undefined) {
              startImage(request);
              allReady = false;
            } else if (image.state === 'pending') {
              allReady = false;
            }
          }
          if (allReady) {
            for (const request of requests) {
              if (sentAtlases.has(request.key) || inBatch.has(request.key)) continue;
              const bitmap = (images.get(request.key) as ImageEntry).bitmap as ImageBitmap;
              atlases.push({ key: request.key, bitmap });
              transfer.push(bitmap);
              inBatch.add(request.key);
            }
            builds.push(drawBuild);
            withPose = true;
          } else {
            // 数字つきで載せ済みなら、画像を待つ間も前の字のまま転がす
            withPose = sent !== undefined && sent !== 'none';
          }
        }
      }
      outFrames.push({ key: frame.key, slot: frame.slot, board: frame.board, pose: withPose ? frame.pose : null });
    }
    seq += 1;
    const message: DrawMessage = { type: 'draw', gen, seq, frames: outFrames, rects: [...deps.rects()], builds, atlases };
    for (const build of builds) sentBuilds.set(build.key, labelsSignatureOf(build.labels));
    for (const atlas of atlases) {
      sentAtlases.add(atlas.key);
      images.delete(atlas.key);
    }
    // 画面から外れた盤の組み立ては、Worker が解く。戻ってきたら載せ直す
    const keys = new Set(frames.map((frame) => frame.key));
    for (const key of [...sentBuilds.keys()]) if (!keys.has(key)) sentBuilds.delete(key);
    inFlight = true;
    dirty = false;
    lastSent = seq;
    deps.post(message, transfer);
    updatePainted();
  }

  return {
    reset(next): void {
      gen = next;
      isReady = false;
      inFlight = false;
      dirty = false;
      sentBuilds = new Map();
      sentAtlases = new Set();
      for (const entry of images.values()) entry.bitmap?.close?.();
      images = new Map();
      lastSent = 0;
      presented = -1;
      updatePainted();
    },
    ready(g): void {
      if (g !== gen || stopped) return;
      isReady = true;
      flush();
    },
    draw(frames): void {
      if (stopped) return;
      dirty = true;
      updatePainted();
      flush(frames);
    },
    onDrawn(g): void {
      if (g !== gen || stopped) return;
      inFlight = false;
      flush();
    },
    onPresented(g, s): void {
      if (g !== gen || stopped) return;
      presented = s;
      updatePainted();
    },
    stop(): void {
      stopped = true;
      updatePainted();
    },
  };
}
