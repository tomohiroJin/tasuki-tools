/**
 * 場面の組み立て（#725 3D の Task 6）。three の部品（形・材質・ライト・カメラ）を組むだけで、WebGL の文脈も DOM も作らない
 * （描画器・canvas・時計は `use-dice-renderer.ts`）。盤 1 つにつき場面 1 つ（`TrayScene`）。
 *
 * **伏せた出目を貼らない**: `labels` が `labels` のときだけ、面に数字の格子を貼る。`none`（値が `null` の札）は、色だけのダイス
 * （面に何も貼らない・どの面も同じ見た目）。数字の有無の判断は `face-labels.ts` にあり、ここは決められた字を貼るだけ。
 * 材質ごとに違うもの（ダイスの材質・光・映り込み・トーン補正）は `die-looks.ts` の表が持ち、ここは表を引いて組む。
 * 資源（材質・盤の形・ライト）は場面ごとの袋に入れ、`dispose` で全部解く。ダイスの形（`assets.geometryFor`）・環境の地図・
 * 数字のテクスチャは場面の外が持つので、ここでは解かない。
 */
import type { DiceColor } from '@tasuki/dice-core';
import {
  AmbientLight,
  BoxGeometry,
  CircleGeometry,
  DirectionalLight,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Scene,
  FrontSide,
  type BufferGeometry,
  type Texture,
  type ToneMapping,
} from 'three';
import type { BoardSize } from './board';
import { fitDistance, type SlotRect } from './camera-fit';
import { lookOf } from './die-looks';
import { labelsSignatureOf, type FaceText, type TrayLabels } from './face-labels';
import type { PlateInk } from './face-atlas';
import { plateInkOf, type RenderSettings } from './quality-settings';
import { createResourceBag } from './resource-bag';
import type { PhysicalDie } from './simulate';
import type { ShapeKind } from './shapes';
import type { TokenColor, StageTokens } from './stage-colors';
import { BOARD, CAMERA, CRYSTAL, RECORD, RENDER } from './stage-params';
import type { StageSlot } from './types';

/** ダイスの下の暗い丸の半径と濃さ（軽い） */
const BLOB = { radius: 0.62, opacity: 0.32 } as const;

/** 描画器へ当てる、材質ごとのトーン補正（補正の無い材質では、描画器の既定のまま触らない） */
export function applyLook(renderer: { toneMapping: ToneMapping; toneMappingExposure: number }, settings: RenderSettings): void {
  const { tone } = lookOf(settings);
  if (tone === null) return;
  renderer.toneMapping = tone.mapping;
  renderer.toneMappingExposure = tone.exposure;
}

/** 場面の外が持つもの（描画器の持ち物）。形・環境の地図・数字のテクスチャ */
export interface SceneAssets {
  /** ダイスの形（丸め・UV つき）。描画器が形ごとに 1 度だけ作り、解く */
  geometryFor(kind: ShapeKind): BufferGeometry;
  /** ダイスの下の暗い丸の形（軽量版） */
  readonly blobGeometry: BufferGeometry;
  readonly envMap: Texture | null;
}

/** ダイスの下の暗い丸の形（軽量版。描画器が 1 つだけ作り、解く） */
export function createBlobGeometry(): BufferGeometry {
  return new CircleGeometry(BLOB.radius, 24);
}

/** 盤 1 つぶんのダイスの組み立て。`labels` が決まってから渡す（選び終えた後） */
export interface DieBuild {
  /** 物理のダイス（D100 は 2 個） */
  readonly physical: readonly PhysicalDie[];
  /** 物理のダイスごとの色 */
  readonly colors: readonly DiceColor[];
  readonly labels: TrayLabels;
  /** 数字の格子のテクスチャ（形・字・色・字の濃淡ごとに 1 枚を使い回す。解くのは持ち主） */
  atlasFor(kind: ShapeKind, texts: readonly FaceText[], color: TokenColor, ink?: PlateInk): Texture;
}

/** 1 盤ぶんの描く内容。`build` が null の間は空の盤（受け皿だけ）。`pose` はダイスごとの位置と向き（描画器と、主スレッドの組み立ての両方が読むので、ここに置く） */
export interface TrayDraw {
  readonly key: string;
  readonly slot: StageSlot;
  /** 盤の床の広さ（物理のダイスの個数で決まる。選ぶあいだの空の盤も同じ広さ） */
  readonly board: BoardSize;
  readonly build: DieBuild | null;
  readonly pose: Float32Array | null;
}

export interface TrayScene {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  /** ダイスを足したか（盤だけの空の状態から、選び終えた後に足す） */
  readonly hasDice: boolean;
  /** 1 度だけ足す。例外は、数字なしで足した後に数字つきが来たとき（公開）と、貼る字が替わったとき（表記の切り替え。#914）で、ダイスを組み直す。姿は次の `applyPose` が当てる */
  addDice(build: DieBuild): void;
  /** 記録 1 コマ（ダイスごとに位置 3・向き 4）を当てる */
  applyPose(pose: Float32Array): void;
  /** 区画の矩形に盤が収まるようにカメラを合わせる */
  fit(rect: Pick<SlotRect, 'width' | 'height'>): void;
  dispose(): void;
}

export function createTrayScene(assets: SceneAssets, settings: RenderSettings, tokens: StageTokens, board: BoardSize): TrayScene {
  const bag = createResourceBag();
  const scene = new Scene();
  const camera = new PerspectiveCamera(CAMERA.fovDeg, 1, 0.1, 200);
  const look = lookOf(settings);
  if (look.environment.onBoard) scene.environment = assets.envMap;

  // 盤（床と 4 方の縁）
  const floor = new Mesh(
    bag.add(new PlaneGeometry(board.width, board.depth)),
    bag.add(new MeshStandardMaterial({ color: tokens.floor.value, roughness: 0.95, metalness: 0 })),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = settings.shadows;
  scene.add(floor);
  const wallMaterial = bag.add(new MeshStandardMaterial({ color: tokens.wall.value, roughness: 0.9, metalness: 0 }));
  const t = BOARD.wallThickness;
  const longWall = bag.add(new BoxGeometry(board.width + 2 * t, BOARD.wallHeight, t));
  const shortWall = bag.add(new BoxGeometry(t, BOARD.wallHeight, board.depth));
  for (const [geometry, x, z] of [
    [longWall, 0, -(board.depth / 2 + t / 2)],
    [longWall, 0, board.depth / 2 + t / 2],
    [shortWall, -(board.width / 2 + t / 2), 0],
    [shortWall, board.width / 2 + t / 2, 0],
  ] as const) {
    const wall = new Mesh(geometry, wallMaterial);
    wall.position.set(x, BOARD.wallHeight / 2, z);
    wall.receiveShadow = settings.shadows;
    scene.add(wall);
  }

  // ライト（強さ・色・位置は材質の表が持つ）
  const { ambient, key: keyLight, points } = look.lights;
  if (ambient !== null) scene.add(bag.add(new AmbientLight(0xffffff, ambient)));
  const key = bag.add(new DirectionalLight(keyLight.color, keyLight.intensity));
  key.position.set(...keyLight.position);
  if (settings.shadows) {
    key.castShadow = true;
    key.shadow.mapSize.set(RENDER.shadowMapSize, RENDER.shadowMapSize);
    const { bias, ...range } = keyLight.shadow;
    Object.assign(key.shadow.camera, range);
    key.shadow.bias = bias;
    key.shadow.camera.updateProjectionMatrix();
  }
  scene.add(key);
  for (const spec of points) {
    const point = bag.add(new PointLight(spec.color, spec.intensity, spec.distance));
    point.position.set(...spec.position);
    scene.add(point);
  }

  const dice = new Group();
  scene.add(dice);
  const meshes: Mesh[] = [];
  const blobs: Mesh[] = [];
  let added = false;
  /** いま貼っている字（同じ組み立ては比べ直さない。別の参照でも字が同じなら組み直さない） */
  let shown: TrayLabels | null = null;
  let shownSignature = '';
  // ダイスの材質は、数字つきに組み直すときに解けるよう、盤とは別の袋に持つ
  let diceBag = createResourceBag();

  const result: TrayScene = {
    scene,
    camera,
    get hasDice(): boolean {
      return added;
    },
    addDice(build: DieBuild): void {
      const hasNumbers = build.labels.kind === 'labels';
      if (added) {
        if (!hasNumbers || build.labels === shown) return;
        if (labelsSignatureOf(build.labels) === shownSignature) {
          shown = build.labels;
          return;
        }
        dice.clear();
        meshes.length = 0;
        blobs.length = 0;
        diceBag.disposeAll();
        diceBag = createResourceBag();
      }
      added = true;
      shown = build.labels;
      shownSignature = labelsSignatureOf(build.labels);
      build.physical.forEach((die, i) => {
        const name = build.colors[i] as DiceColor;
        const color = tokens.dice[name];
        // 数字は `labels` のときだけ貼る。`none`（伏せた札）は色だけで、どの面にも何も貼らない
        const texts = build.labels.kind === 'labels' ? build.labels.perDie[i] : undefined;
        const map = texts === undefined ? null : build.atlasFor(die.kind, texts, color, plateInkOf(settings.material, name, die.kind));
        const geometry = assets.geometryFor(die.kind);
        // 面の群は [平らな面, 稜と角]。字を札に描く材質は、本体に字を渡さない
        const [flat, edge] = look.body({ settings, kind: die.kind, name, color: color.value, seed: i + 1, map: settings.plate ? null : map, envMap: assets.envMap });
        const mesh = new Mesh(geometry, [diceBag.add(flat), diceBag.add(edge)]);
        if (settings.plate && map !== null) {
          // 札は平らな面にだけ重ね、稜と角の群は描かない。表の面だけ（裏の面の数字は描かない）。透過の先に写らない（透明な物）ので、最後に重なる
          const plate = new Mesh(geometry, [
            diceBag.add(new MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, side: FrontSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })),
            diceBag.add(new MeshBasicMaterial({ visible: false })),
          ]);
          plate.scale.setScalar(CRYSTAL.plateScale);
          mesh.add(plate);
        }
        mesh.castShadow = settings.shadows;
        dice.add(mesh);
        meshes.push(mesh);
        if (settings.blobShadow) {
          const blob = new Mesh(
            assets.blobGeometry,
            diceBag.add(new MeshBasicMaterial({ color: tokens.outline.value, transparent: true, opacity: BLOB.opacity, depthWrite: false })),
          );
          blob.rotation.x = -Math.PI / 2;
          dice.add(blob);
          blobs.push(blob);
        }
      });
    },
    applyPose(pose: Float32Array): void {
      meshes.forEach((mesh, i) => {
        const o = i * RECORD.floatsPerDie;
        if (o + RECORD.floatsPerDie > pose.length) return;
        mesh.position.set(pose[o] as number, pose[o + 1] as number, pose[o + 2] as number);
        mesh.quaternion.set(pose[o + 3] as number, pose[o + 4] as number, pose[o + 5] as number, pose[o + 6] as number);
        blobs[i]?.position.set(pose[o] as number, 0.02, pose[o + 2] as number);
      });
    },
    fit(rect: Pick<SlotRect, 'width' | 'height'>): void {
      const distance = fitDistance({ board, rect, fovDeg: CAMERA.fovDeg, tiltDeg: CAMERA.tiltDeg });
      const tilt = (CAMERA.tiltDeg * Math.PI) / 180;
      camera.aspect = rect.height > 0 ? rect.width / rect.height : 1;
      camera.position.set(0, distance * Math.cos(tilt), distance * Math.sin(tilt));
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
    },
    dispose(): void {
      diceBag.disposeAll();
      bag.disposeAll();
    },
  };
  return result;
}
