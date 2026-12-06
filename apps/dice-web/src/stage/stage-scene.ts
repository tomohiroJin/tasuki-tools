/**
 * 場面の組み立て（#725 3D の Task 6）。three の部品（形・材質・ライト・カメラ）を組むだけで、WebGL の文脈も DOM も作らない
 * （描画器・canvas・時計は `use-dice-renderer.ts`）。盤 1 つにつき場面 1 つ（`TrayScene`）。
 *
 * **伏せた出目を貼らない**: `labels` が `labels` のときだけ、面に数字の格子を貼る。`none`（値が `null` の札）は、色だけのダイス
 * （面に何も貼らない・どの面も同じ見た目）。数字の有無の判断は `face-labels.ts` にあり、ここは決められた字を貼るだけ。
 * 資源（材質・盤の形・ライト）は場面ごとの袋に入れ、`dispose` で全部解く。ダイスの形（`assets.geometryFor`）・環境の地図・
 * 数字のテクスチャは場面の外が持つので、ここでは解かない。
 */
import type { DiceColor } from '@tasuki/dice-core';
import {
  AmbientLight,
  BackSide,
  BoxGeometry,
  CircleGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  FrontSide,
  type BufferGeometry,
  type Material,
  type Side,
  type Texture,
} from 'three';
import type { BoardSize } from './board';
import { fitDistance, type SlotRect } from './camera-fit';
import type { FaceText, TrayLabels } from './face-labels';
import type { RenderSettings } from './quality-settings';
import { createResourceBag } from './resource-bag';
import type { PhysicalDie } from './simulate';
import type { ShapeKind } from './shapes';
import type { TokenColor, StageTokens } from './stage-colors';
import { BOARD, CAMERA, RECORD, RENDER } from './stage-params';

/** ライトの強さ（物理の単位。環境の地図が主で、これは影と陰の向きを足す） */
const LIGHT = { key: 2.4, ambient: 0.55, keyPosition: [4, 10, 6] as const, shadowSpan: 12 } as const;

/** 材質の定数（色ではない数。ふつう・クリスタル・軽い） */
const MATERIAL = {
  standard: { transmission: 0.4, roughness: 0.08, ior: 1.5, thickness: 0.8 },
  /**
   * 色ガラス。three の透過のパス（`transmission`）には頼らず（0 のまま。環境で見え方が割れ、重い）、ダイスの色の半透明の材質を、
   * 同じ形の「裏の面（`BackSide`）→ 表の面（`FrontSide`）」の 2 つの網で重ねる（中が抜けて、奥の稜線と床が透ける）。半透明の面は深度を書かない。
   * 低い粗さ・クリアコート・強い映り込み（稜と角はさらに強く）で、面と角に光を乗せる。
   * 数字の札（`plate`）は、同じ形を 0.4% 外へふくらませた別の網（表だけ）に、縁取りの字だけを描き、最後に重ねる。
   */
  glass: {
    physical: { transmission: 0, roughness: 0.06, clearcoat: 0.6, clearcoatRoughness: 0.04 },
    /** 表の面は薄く（奥が透ける）、裏の面は濃く（奥の稜線と面がはっきり見える） */
    frontOpacity: 0.38,
    backOpacity: 0.55,
    flatEnvIntensity: 0.9,
    edgeEnvIntensity: 3.4,
    /** 裏の平らな面は映り込みを抑える（奥の面に、細かい縞の映り込みが乗らないように） */
    backFlatEnvIntensity: 0.3,
    plateScale: 1.004,
    /** 描く順（小さい方が先）: 裏 → 表 → 数字の札。ダイスをまたいでも、この順に揃う */
    backOrder: 1,
    frontOrder: 2,
    plateOrder: 3,
  },
  lite: { roughness: 0.3, opacity: 0.9 },
  /** ダイスの下の暗い丸の半径と濃さ（軽量版） */
  blob: { radius: 0.62, opacity: 0.32 },
} as const;

/** 環境の映り込み（`PMREMGenerator` へ渡す場面）。外のファイルを読まず、箱と明るい面だけで作る */
export function buildEnvironmentScene(): { readonly scene: Scene; readonly dispose: () => void } {
  const bag = createResourceBag();
  const scene = new Scene();
  const room = bag.add(new BoxGeometry(24, 24, 24));
  scene.add(new Mesh(room, bag.add(new MeshBasicMaterial({ color: new Color().setScalar(0.12), side: BackSide }))));
  const panel = bag.add(new PlaneGeometry(10, 6));
  const bright = bag.add(new MeshBasicMaterial({ color: new Color().setScalar(5), side: DoubleSide }));
  const placements: readonly (readonly [number, number, number, number, number])[] = [
    // x, y, z, y 軸まわりの回転, x 軸まわりの回転
    [0, 11, 0, 0, Math.PI / 2],
    [-11, 4, 2, Math.PI / 2, 0],
    [11, 3, -3, -Math.PI / 2, 0],
    [0, 3, 11, Math.PI, 0],
  ];
  for (const [x, y, z, ry, rx] of placements) {
    const mesh = new Mesh(panel, bright);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, 0);
    scene.add(mesh);
  }
  return { scene, dispose: () => bag.disposeAll() };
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
  return new CircleGeometry(MATERIAL.blob.radius, 24);
}

/** 盤 1 つぶんのダイスの組み立て。`labels` が決まってから渡す（選び終えた後） */
export interface DieBuild {
  /** 物理のダイス（D100 は 2 個） */
  readonly physical: readonly PhysicalDie[];
  /** 物理のダイスごとの色 */
  readonly colors: readonly DiceColor[];
  readonly labels: TrayLabels;
  /** 数字の格子のテクスチャ（形・字・色ごとに 1 枚を使い回す。解くのは持ち主） */
  atlasFor(kind: ShapeKind, texts: readonly FaceText[], color: TokenColor): Texture;
}

export interface TrayScene {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  /** ダイスを足したか（盤だけの空の状態から、選び終えた後に 1 度だけ足す） */
  readonly hasDice: boolean;
  addDice(build: DieBuild): void;
  /** 記録 1 コマ（ダイスごとに位置 3・向き 4）を当てる */
  applyPose(pose: Float32Array): void;
  /** 区画の矩形に盤が収まるようにカメラを合わせる */
  fit(rect: Pick<SlotRect, 'width' | 'height'>): void;
  dispose(): void;
}

/** 色ガラス（クリスタル）の 1 枚。ダイスの色の半透明（裏の面か表の面）。深度は書かない */
function glassMaterial(color: number, side: Side, envMap: Texture | null, envMapIntensity: number): Material {
  const opacity = side === BackSide ? MATERIAL.glass.backOpacity : MATERIAL.glass.frontOpacity;
  return new MeshPhysicalMaterial({ color, side, opacity, transparent: true, depthWrite: false, envMap, envMapIntensity, metalness: 0, ...MATERIAL.glass.physical });
}

function diceMaterial(settings: RenderSettings, color: number, map: Texture | null, envMap: Texture | null, envMapIntensity: number): Material {
  if (settings.transmission) {
    return new MeshPhysicalMaterial({ color, map, envMap, envMapIntensity, metalness: 0, ...MATERIAL.standard });
  }
  return new MeshStandardMaterial({ color, map, envMap, envMapIntensity, metalness: 0, transparent: true, ...MATERIAL.lite });
}

export function createTrayScene(assets: SceneAssets, settings: RenderSettings, tokens: StageTokens, board: BoardSize): TrayScene {
  const bag = createResourceBag();
  const scene = new Scene();
  const camera = new PerspectiveCamera(CAMERA.fovDeg, 1, 0.1, 200);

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

  // ライト（白。色ではなく明るさだけ）
  scene.add(bag.add(new AmbientLight(0xffffff, LIGHT.ambient)));
  const key = bag.add(new DirectionalLight(0xffffff, LIGHT.key));
  key.position.set(...LIGHT.keyPosition);
  if (settings.shadows) {
    key.castShadow = true;
    key.shadow.mapSize.set(RENDER.shadowMapSize, RENDER.shadowMapSize);
    const span = LIGHT.shadowSpan;
    Object.assign(key.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 40 });
    key.shadow.camera.updateProjectionMatrix();
  }
  scene.add(key);

  const dice = new Group();
  scene.add(dice);
  const meshes: Mesh[] = [];
  /** 表のメッシュに位置・向きを合わせて付いてくる網（クリスタルの裏のガラスと数字の札。ダイスごと。無ければ空） */
  const followers: Mesh[][] = [];
  const blobs: Mesh[] = [];
  let added = false;

  const result: TrayScene = {
    scene,
    camera,
    get hasDice(): boolean {
      return added;
    },
    addDice(build: DieBuild): void {
      if (added) return;
      added = true;
      build.physical.forEach((die, i) => {
        const color = tokens.dice[build.colors[i] as DiceColor];
        // 数字は `labels` のときだけ貼る。`none`（伏せた札）は色だけで、どの面にも何も貼らない
        const texts = build.labels.kind === 'labels' ? build.labels.perDie[i] : undefined;
        const map = texts === undefined ? null : build.atlasFor(die.kind, texts, color);
        const geometry = assets.geometryFor(die.kind);
        let mesh: Mesh;
        if (settings.glass) {
          // 色ガラス。同じ形を「裏の面 → 表の面」の 2 つの網で重ねる。数字は別の網（札）に描き、ガラスは数字の有無によらず同じ
          // 面の群は [平らな面, 稜と角]（映り込みの強さが違う）
          const glassOf = (side: Side): Material[] =>
            [side === BackSide ? MATERIAL.glass.backFlatEnvIntensity : MATERIAL.glass.flatEnvIntensity, MATERIAL.glass.edgeEnvIntensity].map((intensity) => bag.add(glassMaterial(color.value, side, assets.envMap, intensity)));
          mesh = new Mesh(geometry, glassOf(FrontSide));
          mesh.renderOrder = MATERIAL.glass.frontOrder;
          const back = new Mesh(geometry, glassOf(BackSide));
          back.renderOrder = MATERIAL.glass.backOrder;
          dice.add(back);
          const attached: Mesh[] = [back];
          if (map !== null) {
            // 面の群は [平らな面, 稜と角]。札は平らな面にだけ重ね、稜と角の群は描かない。表の面だけ（裏の面の数字は描かない）
            const plate = new Mesh(geometry, [
              bag.add(new MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: FrontSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })),
              bag.add(new MeshBasicMaterial({ visible: false })),
            ]);
            plate.scale.setScalar(MATERIAL.glass.plateScale);
            plate.renderOrder = MATERIAL.glass.plateOrder;
            dice.add(plate);
            attached.push(plate);
          }
          followers.push(attached);
        } else {
          // 数字の格子はダイスの色を地に持つので、貼る面の材質の色は白にする
          const flat = bag.add(diceMaterial(settings, map === null ? color.value : 0xffffff, map, assets.envMap, RENDER.flatEnvIntensity));
          const edge = bag.add(diceMaterial(settings, color.value, null, assets.envMap, RENDER.edgeEnvIntensity));
          mesh = new Mesh(geometry, [flat, edge]);
          followers.push([]);
        }
        mesh.castShadow = settings.shadows;
        dice.add(mesh);
        meshes.push(mesh);
        if (settings.blobShadow) {
          const blob = new Mesh(
            assets.blobGeometry,
            bag.add(new MeshBasicMaterial({ color: tokens.outline.value, transparent: true, opacity: MATERIAL.blob.opacity, depthWrite: false })),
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
        for (const follower of followers[i] ?? []) {
          follower.position.copy(mesh.position);
          follower.quaternion.copy(mesh.quaternion);
        }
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
      bag.disposeAll();
    },
  };
  return result;
}
