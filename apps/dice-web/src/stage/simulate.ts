/**
 * 転がりの物理の計算（#725 3D の Task 3）。cannon-es を読む純粋判断（時計・乱数は引数。ブラウザの大域に触れない）。
 *
 * **値を受け取らない。** 伏せた振りで着地の姿勢が値に依らないよう、ここへは出目を渡さない（Review Focus 1）。
 * 止まった後の面の割り付け（出目を上の面に合わせる）は、`labelingFor` が回転で写して行う（`labeling.ts`）。
 *
 * 刻みは固定（`PHYSICS.stepSec`）で、端末の速さに依らず、同じ乱数の列から同じ記録になる。記録は 1/60 秒ごと。
 */
import type { DiceSides, RollPower } from '@tasuki/dice-core';
import { Body, ContactMaterial, ConvexPolyhedron, Material, Plane, Quaternion as CannonQuaternion, Vec3 as CannonVec3, World } from 'cannon-es';
import { readableTiltDeg, topOf, type Quat } from './pose';
import { convexShape, shapeOf, type ShapeKind } from './shapes';
import { boardFor, throwPerRow, type BoardSize } from './board';
import { feelOf } from './roll-feel';
import { PHYSICS, RECORD, SETTLE, THROW } from './stage-params';
import type { DiceMaterial } from './types';

/** 物理のダイス 1 個。**値を持たない** */
export interface DieSpec {
  readonly kind: ShapeKind;
}

/** 物理のダイス 1 個と、画面のダイス（`StageDie`）との対応 */
export interface PhysicalDie extends DieSpec {
  /** 元の画面のダイスの番号 */
  readonly source: number;
  /** 'single' は 1 個で 1 つの出目。D100 は 'tens'（十の位）と 'ones'（一の位）の 2 個が隣り合う */
  readonly role: 'single' | 'tens' | 'ones';
}

/** 画面のダイスから、物理のダイスへ。D100 は d10 を 2 個（十の位・一の位）にし、並びの上でも隣り合う */
export function physicalDiceOf(dice: readonly { readonly sides: DiceSides }[]): readonly PhysicalDie[] {
  return dice.flatMap((die, source): PhysicalDie[] =>
    die.sides === 100
      ? [
          { kind: 'd10', source, role: 'tens' },
          { kind: 'd10', source, role: 'ones' },
        ]
      : [{ kind: shapeOf(die.sides), source, role: 'single' }],
  );
}

/** 記録した転がり。`frames[i]` は 1/60 秒ごとの、ダイスごとの位置（x, y, z）と向き（x, y, z, w）の並び（ダイス 1 個あたり 7 個の数） */
export interface Recording {
  readonly frames: readonly Float32Array[];
  /** 全部が止まり始めた時刻（ミリ秒）。上限までに止まり終えなければ null */
  readonly settledAtMs: number | null;
  /** 止まった時点の、ダイスごとの上の置き場（面。D4 は頂点） */
  readonly topIndices: readonly number[];
  /** どれかが傾いて止まった（上の面の法線と鉛直のなす角が、上の面が読める限り `readableTiltDeg` を超えた） */
  readonly tilted: boolean;
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/**
 * 直近 `windowFrames` コマのあいだ、全部のダイスが止まっていたか。
 *
 * 瞬間の速さでは見ない。cannon-es は面の上でも、接点の切り替わりで速さが 0.02 を数コマに 1 度またぐ
 * （実測 0.001〜0.03。D12・D20 が止まったと見なされなかった）。窓の中の全部のコマが、最後のコマから
 * `SETTLE.speed × holdSec` の距離・`SETTLE.spin × holdSec` の角度の内にあることを見る（平均の速さが閾値未満）。
 */
export function isQuiet(frames: readonly Float32Array[], diceCount: number, windowFrames: number): boolean {
  if (frames.length <= windowFrames) return false;
  const last = frames[frames.length - 1] as Float32Array;
  const maxDistance = SETTLE.speed * SETTLE.holdSec;
  const maxAngle = SETTLE.spin * SETTLE.holdSec;
  for (let k = frames.length - 1 - windowFrames; k < frames.length - 1; k++) {
    const frame = frames[k] as Float32Array;
    for (let i = 0; i < diceCount; i++) {
      const o = i * RECORD.floatsPerDie;
      const dx = frame[o]! - last[o]!;
      const dy = frame[o + 1]! - last[o + 1]!;
      const dz = frame[o + 2]! - last[o + 2]!;
      if (Math.hypot(dx, dy, dz) > maxDistance) return false;
      const dotQ = Math.abs(frame[o + 3]! * last[o + 3]! + frame[o + 4]! * last[o + 4]! + frame[o + 5]! * last[o + 5]! + frame[o + 6]! * last[o + 6]!);
      // 向きの差の角 = 2 acos(|q・q'|)。1 に近いと acos が荒いので、小さい角の近似 2 √(2 (1 - |q・q'|)) を使う
      if (2 * Math.sqrt(2 * Math.max(0, 1 - Math.min(1, dotQ))) > maxAngle) return false;
    }
  }
  return true;
}

/** 一様な向き（Shoemake の方法。3 つの乱数） */
function randomQuaternion(random: () => number): CannonQuaternion {
  const u1 = random();
  const u2 = random() * 2 * Math.PI;
  const u3 = random() * 2 * Math.PI;
  const a = Math.sqrt(1 - u1);
  const b = Math.sqrt(u1);
  return new CannonQuaternion(a * Math.sin(u2), a * Math.cos(u2), b * Math.sin(u3), b * Math.cos(u3));
}

/** 一様な向きの単位ベクトル（2 つの乱数） */
function randomDirection(random: () => number): CannonVec3 {
  const z = random() * 2 - 1;
  const phi = random() * 2 * Math.PI;
  const s = Math.sqrt(1 - z * z);
  return new CannonVec3(s * Math.cos(phi), s * Math.sin(phi), z);
}

function convexBody(kind: ShapeKind, material: Material, angularDamping: number): Body {
  const shape = convexShape(kind);
  const polyhedron = new ConvexPolyhedron({
    vertices: shape.vertices.map((v) => new CannonVec3(v[0], v[1], v[2])),
    faces: shape.faces.map((face) => [...face]),
    normals: shape.faceNormals.map((n) => new CannonVec3(n[0], n[1], n[2])),
  });
  return new Body({
    mass: 1,
    material,
    shape: polyhedron,
    angularDamping,
    linearDamping: PHYSICS.linearDamping,
    allowSleep: false,
  });
}

/**
 * 投げ込みの基準の初速。投げ込みの位置（奥行き方向の座標。盤の中央が 0）の平均だけ進む初速
 * （進む距離 ≈ `travelLinear` × 初速 ＋ `travelQuad` × 初速²。二次方程式の正の解）。
 * 強さと材質の倍率・上向きの初速（`feelOf`）は、使う側が足す。下限は `speedFloor`。
 */
export function throwSpeedOf(startZs: readonly number[]): number {
  if (startZs.length === 0) return THROW.speedFloor;
  const mean = startZs.reduce((sum, z) => sum + z, 0) / startZs.length;
  const { travelLinear: a, travelQuad: b } = THROW;
  const speed = (-a + Math.sqrt(a * a + 4 * b * Math.max(0, mean))) / (2 * b);
  return Math.max(THROW.speedFloor, speed);
}

/** 盤（床と 4 方の壁）。平面は無限に広いので、ダイスは盤の外へ出ない */
function addBoard(world: World, material: Material, board: BoardSize): void {
  const plane = (normal: 'up' | 'east' | 'west' | 'north' | 'south', x: number, z: number): void => {
    const body = new Body({ mass: 0, material, shape: new Plane(), position: new CannonVec3(x, 0, z) });
    // Plane の面は +z 向き。向きを回して、盤の内側を向ける
    const q = body.quaternion;
    if (normal === 'up') q.setFromAxisAngle(new CannonVec3(1, 0, 0), -Math.PI / 2);
    else if (normal === 'east') q.setFromAxisAngle(new CannonVec3(0, 1, 0), Math.PI / 2);
    else if (normal === 'west') q.setFromAxisAngle(new CannonVec3(0, 1, 0), -Math.PI / 2);
    else if (normal === 'south') q.setFromAxisAngle(new CannonVec3(0, 1, 0), Math.PI);
    world.addBody(body);
  };
  plane('up', 0, 0);
  plane('east', -board.width / 2, 0);
  plane('west', board.width / 2, 0);
  plane('north', 0, -board.depth / 2);
  plane('south', 0, board.depth / 2);
}

/**
 * 途中の状態を持つ、1 回ぶんの転がりの計算。`advance` で刻みを進め（何回に分けてもよい）、終わったら `finish` で記録を取る。
 * **乱数は作るときにだけ引く**（投げ込みの位置・向き・速さ）。以後の刻みは決まった計算で、分け方に依らず同じ記録になる。
 */
export interface Simulation {
  /** 物理の刻みを最大 `steps` 回進める。止まった（または上限に届いた）らそこで止め、終わったかを返す。終わった後は何もしない */
  advance(steps: number): boolean;
  /** 記録を取る。終わる前に呼べば、そこまでの記録（止まり始めは null）。何度呼んでも同じ記録 */
  finish(): Recording;
}

/**
 * 転がりを 1 回ぶん計算する準備をする（乱数を引いて、ダイスを投げ込む）。`limitMs` までに全部が止まれば、止まり始めた時刻を記録する。
 *
 * 投げ込みは盤の手前の縁から中央へ。ダイスは並びの順に左右へ並べて投げる（D100 の組は並びの上で隣り合うので、隣り合って投げ込まれる）。
 * 乱数は `random` の呼び出し順だけに依る（同じ列なら同じ記録）。`power`（#900）と `material`（#913）は乱数の引き方を変えず、引いた値の使い方だけを変える。
 */
export function createSimulation(
  dice: readonly DieSpec[],
  random: () => number,
  limitMs: number,
  power: RollPower = 'normal',
  material: DiceMaterial = 'standard',
): Simulation {
  const feel = feelOf(power, material);
  const world = new World({ gravity: new CannonVec3(0, -feel.gravity, 0) });
  const dieMaterial = new Material('die');
  const boardMaterial = new Material('board');
  for (const pair of [
    [dieMaterial, boardMaterial],
    [dieMaterial, dieMaterial],
  ] as const) {
    world.addContactMaterial(new ContactMaterial(pair[0], pair[1], { friction: feel.friction, restitution: feel.restitution }));
  }
  const board = boardFor(dice.length);
  addBoard(world, boardMaterial, board);
  const perRow = throwPerRow(board);
  const startZOf = (i: number): number => board.depth / 2 - THROW.edgeMargin - Math.floor(i / perRow) * THROW.rowGap;
  const baseSpeed = throwSpeedOf(dice.map((_, i) => startZOf(i)));

  const bodies = dice.map((die, i) => {
    const body = convexBody(die.kind, dieMaterial, feel.angularDamping);
    const row = Math.floor(i / perRow);
    const rowCount = Math.min(perRow, dice.length - row * perRow);
    const column = i % perRow;
    const x = (column - (rowCount - 1) / 2) * THROW.spacing + (random() - 0.5) * 0.2;
    const z = startZOf(i);
    const y = feel.height + row * 0.3 + random() * 0.4;
    body.position.set(x, y, z);
    body.quaternion.copy(randomQuaternion(random));
    const speed = baseSpeed * feel.speedScale * lerp(1 - THROW.speedSpread, 1 + THROW.speedSpread, random());
    const lateral = (random() * 2 - 1) * feel.lateralRatio * speed;
    body.velocity.set(lateral, feel.lift, -speed);
    const spin = lerp(THROW.spinMin, THROW.spinMax, random()) * (die.kind === 'd4' ? feel.spinScaleD4 : feel.spinScale);
    body.angularVelocity.copy(randomDirection(random).scale(spin));
    world.addBody(body);
    return body;
  });

  const frames: Float32Array[] = [];
  const snapshot = (): void => {
    const frame = new Float32Array(bodies.length * RECORD.floatsPerDie);
    bodies.forEach((body, i) => {
      const o = i * RECORD.floatsPerDie;
      frame[o] = body.position.x;
      frame[o + 1] = body.position.y;
      frame[o + 2] = body.position.z;
      frame[o + 3] = body.quaternion.x;
      frame[o + 4] = body.quaternion.y;
      frame[o + 5] = body.quaternion.z;
      frame[o + 6] = body.quaternion.w;
    });
    frames.push(frame);
  };
  snapshot();

  const stepsPerFrame = Math.round(RECORD.stepSec / PHYSICS.stepSec);
  const totalSteps = Math.floor(limitMs / 1000 / PHYSICS.stepSec);
  const windowFrames = Math.ceil(SETTLE.holdSec / RECORD.stepSec);
  let settledAtMs: number | null = null;
  let step = 0;
  let finished = totalSteps <= 0;
  return {
    advance(steps): boolean {
      for (let i = 0; i < steps && !finished; i++) {
        step += 1;
        world.step(PHYSICS.stepSec);
        if (step >= totalSteps) finished = true;
        if (step % stepsPerFrame !== 0) continue;
        snapshot();
        // 直近の `holdSec` のあいだ、全部のダイスが動かなかったら止まった。止まり始めた時刻は、その窓の頭
        if (isQuiet(frames, dice.length, windowFrames)) {
          settledAtMs = Math.round((frames.length - 1 - windowFrames) * RECORD.stepSec * 1000);
          finished = true;
        }
      }
      return finished;
    },
    finish(): Recording {
      return { frames, settledAtMs, ...describeResting(dice, frames[frames.length - 1] as Float32Array) };
    },
  };
}

/** 転がりを 1 回、最後まで計算する（`createSimulation` を続けて進める。分けて進めても同じ記録） */
export function simulate(
  dice: readonly DieSpec[],
  random: () => number,
  limitMs: number,
  power: RollPower = 'normal',
  material: DiceMaterial = 'standard',
): Recording {
  const simulation = createSimulation(dice, random, limitMs, power, material);
  simulation.advance(Number.MAX_SAFE_INTEGER);
  return simulation.finish();
}

/** 止まった時点の 1 コマから、ダイスごとの上の置き場と、傾きがあるか（上の面の法線と鉛直のなす角が `readableTiltDeg` を超えた） */
export function describeResting(dice: readonly DieSpec[], frame: Float32Array): { readonly topIndices: readonly number[]; readonly tilted: boolean } {
  let tilted = false;
  const topIndices = dice.map((die, i) => {
    const o = i * RECORD.floatsPerDie;
    const q: Quat = [frame[o + 3] as number, frame[o + 4] as number, frame[o + 5] as number, frame[o + 6] as number];
    const top = topOf(die.kind, q);
    if (top.tiltDeg > readableTiltDeg(die.kind)) tilted = true;
    return top.index;
  });
  return { topIndices, tilted };
}
