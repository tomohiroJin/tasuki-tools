/**
 * 盤ごとの転がりを選び、描くループを回す（#725 3D の Task 6）。同期フックの層（時計・`requestAnimationFrame`・
 * `document.visibilityState`・乱数に触れる）。判断は純粋関数（`stepChoice`・`placeOnArrival`・`playbackMs`・`poseOf`・
 * `labelsForTray`・`needsFrame`・`mayCompute`・`cachePut`）に出してあり、ここはそれを順に呼ぶだけ。
 *
 * - 新しい盤の鍵を見たら、止まる間際（`placeOnArrival`）なら置いた状態、そうでなければ `stepChoice` を **1 フレームに 1 回の呼び出し**
 *   （計算は `COMPUTE.frameBudgetMs` の予算の内で進む。1 回の試行は何フレームにも分かれる）で進める（盤をまたいで 1 フレームに 1 回）。
 *   選ぶあいだその盤は空の盤（受け皿だけ）を描く。計算が投げたら `onFailure`（数字の盤へ退避）
 * - **裏のタブの間は進めない**（`mayCompute`）。描くループも止め、戻ったとき（`visibilitychange`）に、その時の経過で判定し直して再開する
 * - 選んだ転がりと貼る字は、鍵ごとに覚える（`TrayCache`。このフックの持ち物で、部品が外れれば消える）。
 *   同じ鍵の盤は、品質・区画・`slot`・文脈が変わっても計算し直さず、数字つきの字も変えない（U6）
 * - 面の数は選び終えた時点の札の値で決める（`labelsForTray`）。数字なしで決めた盤は、後から全部の値が届いたとき（公開）に、
 *   **転がりは変えず**面だけを割り付け直す
 * - 字は組み立ての時に表記（`numerals`）から作る（`faceTextsOf`）。表記が替わったら、転がりは変えず字だけを作り直す（#914）
 * - 転がっている盤・選ぶ途中の盤・区画の大きさが変わった直後のどれかがあるあいだだけ描く（`needsFrame`）
 */
import { useEffect, useLayoutEffect, useState } from 'react';
import type { DiceColor } from '@tasuki/dice-core';
import { boardFor } from './board';
import { stepChoice, START_CHOICE, type ChoiceProgress, type ChosenRoll } from './choose-roll';
import { faceTextsOf, labelsForTray } from './face-labels';
import { needsFrame, mayCompute } from './frame-loop';
import { placedPose } from './place';
import { monotonicMs, placeOnArrival, playbackMs, poseOf, topIndicesOf } from './playback';
import { physicalDiceOf, type PhysicalDie } from './simulate';
import { COMPUTE } from './stage-params';
import type { DieBuild, TrayDraw } from './stage-scene';
import { EMPTY_TRAY_CACHE, cacheGet, cachePut, type TrayCache } from './tray-cache';
import type { DiceMaterial, DiceNumerals, StageDie, StageTray } from './types';

/** 1 盤ぶんの描く内容（型の置き場は描画器も読む `stage-scene.ts`。ここからも引ける） */
export type { TrayDraw };

export interface TrayEngineCallbacks {
  /** 描く（投げたら `onFailure`）。描けたかを返す（描画器がまだ無い・止めた Worker の取っ手は false。false のとき `onDrew` を呼ばない） */
  readonly draw: (frames: readonly TrayDraw[]) => boolean;
  /** 数字のテクスチャを引く関数。書体が決まるまで null（数字を貼る盤は空の盤のまま待つ） */
  readonly atlasFor: DieBuild['atlasFor'] | null;
  /** 面の字の表記。**`atlasFor` を持つ格子の持ち主の表記**（選びの値でなく。別の書体で描かないため。#914） */
  readonly numerals: DiceNumerals;
  /** 割り付けに失敗した（舞台全体を数字の盤へ戻す） */
  readonly onLabelFailed: () => void;
  /** 描画で例外が出た（数字の盤へ戻す） */
  readonly onFailure: () => void;
  /** 描いた（`tick`）。続きが要るか（転がっている・選んでいる・大きさの変化がある）を知らせる。主スレッドで描く道の `data-painted` が使う */
  readonly onDrew?: ((more: boolean) => void) | undefined;
  /** 描き直しの要りが立った（`requestFrame`）。主スレッドで描く道の `data-painted` が使う */
  readonly onRequested?: (() => void) | undefined;
}

/** 時計・予約・乱数など、大域に触れるものの受け口（試験では差し替える） */
export interface TrayEngineDeps {
  readonly now: () => number;
  readonly requestFrame: (callback: () => void) => number;
  readonly cancelFrame: (handle: number) => void;
  readonly visibility: () => DocumentVisibilityState;
  readonly random: () => number;
}

export interface TrayEngine {
  setCallbacks(callbacks: TrayEngineCallbacks): void;
  /** 選んでいる材質（転がりの重さの感じ）。**次に選び始める盤から効く**。選びかけ・選び終えた盤は変えない */
  setMaterial(material: DiceMaterial): void;
  /** 受けた札（経過は受けた時点のもの）。新しい鍵は選び始め、外れた鍵の選びかけは捨てる */
  setTrays(trays: readonly StageTray[]): void;
  /** 描きたい（区画の大きさが変わった・描画器を作り直した・`slot` が変わった・書体が決まった）。裏のタブなら戻ったときに */
  requestFrame(resized?: boolean): void;
  /**
   * 今の時刻で、全部の盤の姿を組む（Worker へ送る側が、送る瞬間に呼ぶ）。**選ぶ計算は進めない**（`stepOnce` を呼ばない。止めた時計の上で、
   * 送るたびに計算が 1 歩進まない）。予約も draw もしない。投げたら `tick` と同じく数字の盤への退避（`onFailure` を 1 度だけ）へ倒し、投げ返す
   */
  composeNow(): readonly TrayDraw[];
  /** 予約を取り消す（部品が外れる）。覚えは持ったまま */
  stop(): void;
}

interface Choosing {
  readonly physical: readonly PhysicalDie[];
  /** 選び始めた時点の札のダイス（色と形の元。字は、選び終えた時点の札の値で決める） */
  readonly dice: readonly StageDie[];
  /** 選び始めた時点の材質（選ぶ途中で変えられても、1 つの振りの中で混ぜない） */
  readonly material: DiceMaterial;
  readonly progress: ChoiceProgress;
}

interface Meta {
  readonly physical: readonly PhysicalDie[];
  readonly colors: readonly DiceColor[];
}

export function createTrayEngine(deps: TrayEngineDeps, initial: TrayEngineCallbacks): TrayEngine {
  let callbacks = initial;
  let material: DiceMaterial = 'standard';
  let cache: TrayCache = EMPTY_TRAY_CACHE;
  const choosing = new Map<string, Choosing>();
  const metas = new Map<string, Meta>();
  const builds = new Map<string, { readonly atlasFor: DieBuild['atlasFor'] | null; readonly numerals: DiceNumerals; readonly build: DieBuild }>();
  /** 盤ごとに出した再生の時刻の最大（札が届くたびの基準の置き直しで、時刻が戻らないように。盤が外れたら消す） */
  const peaks = new Map<string, number>();
  let latest: { readonly trays: readonly StageTray[]; readonly atMs: number } = { trays: [], atMs: 0 };
  let handle = 0;
  let resized = false;
  let lastSignature = '';
  /** 選ぶ計算・描きのどれかが投げた後。以後は進めず、`onFailure`（数字の盤への退避）を繰り返さない */
  let failed = false;

  const elapsedNow = (tray: StageTray, now: number): number => tray.elapsedMs + Math.max(0, now - latest.atMs);

  /** 例外を数字の盤への退避へ倒す（1 度だけ。選びかけを捨て、予約を取り消す） */
  function fail(): void {
    if (failed) return;
    failed = true;
    choosing.clear();
    if (handle !== 0) deps.cancelFrame(handle);
    handle = 0;
    callbacks.onFailure();
  }

  function finish(key: string, started: Choosing, chosen: ChosenRoll): void {
    // 選ぶ間に公開されていることがあるので、字は今の札の値で決める
    const dice = latest.trays.find((tray) => tray.key === key)?.dice ?? started.dice;
    const labels = labelsForTray({ previous: undefined, dice, physical: started.physical, topIndices: topIndicesOf(chosen) });
    const before = cache;
    cache = cachePut(cache, key, { chosen, labels }, new Set(latest.trays.map((tray) => tray.key)));
    // 覚えから外れた鍵の控え（メタ・組み立て）も消す
    for (const [oldKey] of before.entries) {
      if (cacheGet(cache, oldKey) === undefined) {
        metas.delete(oldKey);
        builds.delete(oldKey);
      }
    }
    metas.set(key, { physical: started.physical, colors: started.physical.map((die) => (started.dice[die.source] as StageDie).color) });
    builds.delete(key);
    choosing.delete(key);
    if (labels.kind === 'failed') callbacks.onLabelFailed();
  }

  /** 数字なしで決めた盤に値が届いていたら、字だけを割り付け直す（転がりはそのまま）。割り付け直したら真 */
  function relabel(tray: StageTray): boolean {
    const entry = cacheGet(cache, tray.key);
    const meta = metas.get(tray.key);
    if (entry === undefined || meta === undefined || entry.labels.kind !== 'none') return false;
    const labels = labelsForTray({ previous: entry.labels, dice: tray.dice, physical: meta.physical, topIndices: topIndicesOf(entry.chosen) });
    if (labels === entry.labels) return false;
    cache = cachePut(cache, tray.key, { chosen: entry.chosen, labels }, new Set(latest.trays.map((t) => t.key)));
    builds.delete(tray.key);
    if (labels.kind === 'failed') callbacks.onLabelFailed();
    return true;
  }

  function begin(tray: StageTray): void {
    const physical = physicalDiceOf(tray.dice);
    const started: Choosing = { physical, dice: tray.dice, material, progress: START_CHOICE };
    if (physical.length === 0 || placeOnArrival(tray.elapsedMs, tray.durationMs)) {
      finish(tray.key, started, { kind: 'placed', ...placedPose(physical, deps.random) });
    } else {
      choosing.set(tray.key, started);
    }
  }

  /** 選ぶ計算を 1 回だけ進める（盤をまたいで 1 フレームに 1 回の試行） */
  function stepOnce(now: number): void {
    const first = choosing.entries().next();
    if (first.done === true) return;
    const [key, started] = first.value;
    const tray = latest.trays.find((t) => t.key === key);
    if (tray === undefined) {
      choosing.delete(key);
      return;
    }
    if (placeOnArrival(elapsedNow(tray, now), tray.durationMs)) {
      finish(key, started, { kind: 'placed', ...placedPose(started.physical, deps.random) });
      return;
    }
    const result = stepChoice(started.progress, {
      dice: started.physical,
      durationMs: tray.durationMs,
      power: tray.power,
      material: started.material,
      random: deps.random,
      // 1 フレームの予算（`COMPUTE.frameBudgetMs`）の内で、試行を少しずつ進める（終わらなければ次のフレームで続ける）
      measureMs: (run) => {
        const t0 = deps.now();
        let recording = run();
        while (recording === null && deps.now() - t0 < COMPUTE.frameBudgetMs) recording = run();
        return { recording, ms: deps.now() - t0 };
      },
    });
    if ('done' in result) {
      finish(key, started, result.done);
      return;
    }
    // 次の盤にも順番が回るよう、後ろへ回す
    choosing.delete(key);
    choosing.set(key, { ...started, progress: result.next });
  }

  function buildFor(key: string): DieBuild | null {
    const entry = cacheGet(cache, key);
    const meta = metas.get(key);
    if (entry === undefined || meta === undefined || entry.labels.kind === 'failed') return null;
    const { atlasFor, numerals } = callbacks;
    // 数字を貼る盤は、書体が決まって格子を作れるまで空の盤のまま待つ（数字の無い盤は待たない）
    if (entry.labels.kind === 'numbers' && atlasFor === null) return null;
    const cached = builds.get(key);
    if (cached !== undefined && cached.atlasFor === atlasFor && cached.numerals === numerals) return cached.build;
    const build: DieBuild = {
      physical: meta.physical,
      colors: meta.colors,
      labels: faceTextsOf(entry.labels, meta.physical, numerals),
      atlasFor:
        atlasFor ??
        (() => {
          throw new Error('数字の無い盤に格子を引いた');
        }),
    };
    builds.set(key, { atlasFor, numerals, build });
    return build;
  }

  /** 今の時刻で、全部の盤の姿を組む（選ぶ計算は進めない。描くループの `tick` と Worker へ送る側が同じ組み方を使う） */
  function composeFrames(now: number): { readonly frames: TrayDraw[]; readonly anyRolling: boolean } {
    let anyRolling = false;
    const frames: TrayDraw[] = latest.trays.map((tray) => {
      const entry = cacheGet(cache, tray.key);
      const board = boardFor(physicalDiceOf(tray.dice).length);
      if (entry === undefined) return { key: tray.key, slot: tray.slot, board, build: null, pose: null };
      const ms = monotonicMs(
        peaks.get(tray.key),
        playbackMs({ trayElapsedMs: tray.elapsedMs, propsAtMs: latest.atMs, nowMs: now, durationMs: tray.durationMs }),
      );
      peaks.set(tray.key, ms);
      if (entry.chosen.kind === 'rolled' && ms < tray.durationMs) anyRolling = true;
      const build = buildFor(tray.key);
      return { key: tray.key, slot: tray.slot, board, build, pose: build === null ? null : poseOf(entry.chosen, ms, tray.durationMs) };
    });
    return { frames, anyRolling };
  }

  function tick(): void {
    handle = 0;
    if (failed) return;
    const now = deps.now();
    const visible = mayCompute(deps.visibility());
    let anyRolling: boolean;
    let drew: boolean;
    try {
      if (visible) stepOnce(now);
      const composed = composeFrames(now);
      anyRolling = composed.anyRolling;
      // 大きさの変化は、この描きで受けた。描いている最中に新しく届いたぶんだけを、次のフレームの理由にする
      resized = false;
      drew = callbacks.draw(composed.frames);
    } catch {
      // 選ぶ計算・字の割り付け・姿の補間・描きのどれが投げても、数字の盤へ退避する（空の盤のまま同じ例外を繰り返さない）
      fail();
      return;
    }
    // 裏のタブでは回し続けない（戻ったとき `requestFrame` が再開する）
    const more = visible && needsFrame({ anyRolling, anyChoosing: choosing.size > 0, resized });
    if (more) handle = deps.requestFrame(tick);
    if (drew) callbacks.onDrew?.(more);
  }

  const engine: TrayEngine = {
    setCallbacks(next): void {
      const changed = next.atlasFor !== callbacks.atlasFor || next.numerals !== callbacks.numerals;
      callbacks = next;
      if (changed) engine.requestFrame();
    },
    setMaterial(next): void {
      material = next;
    },
    setTrays(trays): void {
      if (failed) return;
      latest = { trays, atMs: deps.now() };
      const keys = new Set(trays.map((tray) => tray.key));
      for (const key of [...choosing.keys()]) if (!keys.has(key)) choosing.delete(key);
      for (const key of [...peaks.keys()]) if (!keys.has(key)) peaks.delete(key);
      let started = false;
      try {
        for (const tray of trays) {
          if (cacheGet(cache, tray.key) === undefined && !choosing.has(tray.key)) {
            begin(tray);
            started = true;
          } else if (relabel(tray)) {
            started = true;
          }
        }
      } catch {
        // 置いた状態の計算・字の割り付けが投げた（レイアウト効果の中。投げ返さず、数字の盤へ退避する）
        fail();
        return;
      }
      const signature = trays.map((tray) => `${tray.key}:${tray.slot}`).join('|');
      if (started || signature !== lastSignature) engine.requestFrame();
      lastSignature = signature;
    },
    requestFrame(isResize = false): void {
      callbacks.onRequested?.();
      if (isResize) resized = true;
      if (handle !== 0) return;
      // 裏のタブでは予約しない（戻ったとき `visibilitychange` から呼ばれる）
      if (!mayCompute(deps.visibility())) return;
      handle = deps.requestFrame(tick);
    },
    composeNow(): readonly TrayDraw[] {
      try {
        return composeFrames(deps.now()).frames;
      } catch (error) {
        // 描くループと同じく、数字の盤への退避へ倒す（1 度だけ。選びかけを捨て、予約を取り消す）。呼んだ側へも投げ返す
        fail();
        throw error;
      }
    },
    stop(): void {
      if (handle !== 0) deps.cancelFrame(handle);
      handle = 0;
    },
  };
  return engine;
}

/** ブラウザの時計・予約・乱数（大域に触れるのはここだけ） */
function browserDeps(): TrayEngineDeps {
  return {
    now: () => performance.now(),
    requestFrame: (callback) => window.requestAnimationFrame(callback),
    cancelFrame: (handle) => window.cancelAnimationFrame(handle),
    visibility: () => document.visibilityState,
    random: () => Math.random(),
  };
}

export interface UseTrayRollsOptions extends TrayEngineCallbacks {
  readonly material: DiceMaterial;
  readonly trays: readonly StageTray[];
}

/**
 * 盤ごとの転がりを選んで描くループ。返す `requestFrame` は、区画の大きさが変わったとき・描画器を作り直したときに呼ぶ。
 * 描く内容は `draw` に渡す（描画器が決めた区画へ描く）。
 */
export function useTrayRolls(options: UseTrayRollsOptions): { readonly requestFrame: (resized?: boolean) => void; readonly composeNow: () => readonly TrayDraw[] } {
  const { trays, material, draw, atlasFor, numerals, onLabelFailed, onFailure, onDrew, onRequested } = options;
  const [engine] = useState(() => createTrayEngine(browserDeps(), { draw, atlasFor, numerals, onLabelFailed, onFailure, onDrew, onRequested }));
  useLayoutEffect(() => {
    engine.setCallbacks({ draw, atlasFor, numerals, onLabelFailed, onFailure, onDrew, onRequested });
  }, [engine, draw, atlasFor, numerals, onLabelFailed, onFailure, onDrew, onRequested]);
  // 盤より先に渡す（材質と新しい振りが同時に届いたとき、その振りから新しい材質で選ぶ）
  useLayoutEffect(() => {
    engine.setMaterial(material);
  }, [engine, material]);
  useLayoutEffect(() => {
    engine.setTrays(trays);
  }, [engine, trays]);
  useEffect(() => {
    const onVisible = (): void => engine.requestFrame();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      engine.stop();
    };
  }, [engine]);
  return { requestFrame: engine.requestFrame, composeNow: engine.composeNow };
}
