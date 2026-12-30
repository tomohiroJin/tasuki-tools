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
  ACESFilmicToneMapping,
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
  PointLight,
  Scene,
  FrontSide,
  type BufferGeometry,
  type Material,
  type Texture,
  type ToneMapping,
} from 'three';
import type { BoardSize } from './board';
import { fitDistance, type SlotRect } from './camera-fit';
import type { FaceText, TrayLabels } from './face-labels';
import type { RenderSettings } from './quality-settings';
import { createResourceBag } from './resource-bag';
import type { PhysicalDie } from './simulate';
import type { ShapeKind } from './shapes';
import type { TokenColor, StageTokens } from './stage-colors';
import { BOARD, CAMERA, CRYSTAL, RECORD, RENDER } from './stage-params';
import type { StageSlot } from './types';

/** ライトの強さ（物理の単位。環境の地図が主で、これは影と陰の向きを足す） */
const LIGHT = { key: 2.4, ambient: 0.55, keyPosition: [4, 10, 6] as const, shadowSpan: 12 } as const;

/** 材質の定数（色ではない数。ふつう・クリスタル・軽い） */
const MATERIAL = {
  standard: { transmission: 0.4, roughness: 0.08, ior: 1.5, thickness: 0.8 },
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

/**
 * クリスタルの環境の映り込み（試作の `buildStudio` の移植）。暗い大きな箱の中に、強く光る板を置く。
 * 面ごとに鋭い光が入り、クリスタルのきらめきになる。`three/addons` の `RoomEnvironment` は読まず（ADR 0039 決定 4）、three の本体だけで組む
 */
export function buildCrystalEnvironmentScene(): { readonly scene: Scene; readonly dispose: () => void } {
  const bag = createResourceBag();
  const scene = new Scene();
  const { room, panels, ring } = CRYSTAL.studio;
  scene.add(new Mesh(bag.add(new BoxGeometry(room.size, room.size, room.size)), bag.add(new MeshBasicMaterial({ color: room.color, side: BackSide }))));
  const addPanel = (width: number, height: number, position: readonly [number, number, number], color: number, power: number): void => {
    const mesh = new Mesh(bag.add(new PlaneGeometry(width, height)), bag.add(new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power), side: DoubleSide })));
    mesh.position.set(...position);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  for (const [width, height, position, color, power] of panels) addPanel(width, height, position, color, power);
  for (let i = 0; i < ring.count; i += 1) {
    const angle = (i / ring.count) * Math.PI * 2;
    addPanel(ring.size, ring.size, [Math.cos(angle) * ring.radius, ring.baseHeight + (i % 3) * ring.heightStep, Math.sin(angle) * ring.radius], i % 2 === 1 ? ring.warm : ring.cool, ring.power);
  }
  return { scene, dispose: () => bag.disposeAll() };
}

/** 描画器へ当てる、見た目ごとのトーン補正（クリスタルだけ ACES。ふつう・軽いは前のまま補正なし） */
export function applyLook(renderer: { toneMapping: ToneMapping; toneMappingExposure: number }, settings: RenderSettings): void {
  if (!settings.crystal) return;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = CRYSTAL.toneMappingExposure;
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
  /** 1 度だけ足す。例外は、数字なしで足した後に数字つきが来たとき（公開）で、ダイスを組み直す。姿は次の `applyPose` が当てる */
  addDice(build: DieBuild): void;
  /** 記録 1 コマ（ダイスごとに位置 3・向き 4）を当てる */
  applyPose(pose: Float32Array): void;
  /** 区画の矩形に盤が収まるようにカメラを合わせる */
  fit(rect: Pick<SlotRect, 'width' | 'height'>): void;
  dispose(): void;
}

/**
 * クリスタルの材質（試作の移植）。透過の描画で、ダイスの色は厚みで乗る色（`attenuationColor`）。裏の面も描く（`DoubleSide`）。
 * `shine` は平らな面の鏡面反射・クリアコートの強さ（稜と角は 1。試作の「平らな面だけ弱める」マップと同じ効き）
 */
function crystalMaterial(color: number, envMap: Texture | null, shine: number): Material {
  const m = CRYSTAL.material;
  return new MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 0,
    transmission: m.transmission,
    thickness: m.thickness,
    ior: m.ior,
    dispersion: m.dispersion,
    roughness: m.roughness,
    attenuationColor: new Color(color),
    attenuationDistance: m.attenuationDistance,
    clearcoat: m.clearcoat * shine,
    clearcoatRoughness: m.clearcoatRoughness,
    iridescence: m.iridescence,
    iridescenceIOR: m.iridescenceIOR,
    envMap,
    envMapIntensity: m.envMapIntensity,
    specularIntensity: m.specularIntensity * shine,
    side: DoubleSide,
  });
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
  // クリスタルは試作と同じく、環境の光を盤（床・縁）にも当てる（光の板が床を照らす。無いと床が沈んで暗い）。ふつう・軽いは前のまま
  if (settings.crystal) scene.environment = assets.envMap;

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

  // ライト。ふつう・軽いは白（色ではなく明るさだけ）。クリスタルは試作の光（暖色のキーと、暖色・寒色の点光源。環境光なし）
  const crystal = settings.crystal;
  const light = CRYSTAL.light;
  if (!crystal) scene.add(bag.add(new AmbientLight(0xffffff, LIGHT.ambient)));
  const key = bag.add(crystal ? new DirectionalLight(light.key.color, light.key.intensity) : new DirectionalLight(0xffffff, LIGHT.key));
  const [keyX, keyY, keyZ] = crystal ? light.key.position : LIGHT.keyPosition;
  key.position.set(keyX, keyY, keyZ);
  if (settings.shadows) {
    key.castShadow = true;
    key.shadow.mapSize.set(RENDER.shadowMapSize, RENDER.shadowMapSize);
    if (crystal) {
      const { bias, ...camera } = light.key.shadow;
      Object.assign(key.shadow.camera, camera);
      key.shadow.bias = bias;
    } else {
      const span = LIGHT.shadowSpan;
      Object.assign(key.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 40 });
    }
    key.shadow.camera.updateProjectionMatrix();
  }
  scene.add(key);
  if (crystal) {
    for (const spec of [light.warm, light.cool]) {
      const point = bag.add(new PointLight(spec.color, spec.intensity, spec.distance));
      point.position.set(spec.position[0], spec.position[1], spec.position[2]);
      scene.add(point);
    }
  }

  const dice = new Group();
  scene.add(dice);
  const meshes: Mesh[] = [];
  const blobs: Mesh[] = [];
  let added = false;
  let numbered = false;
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
        if (numbered || !hasNumbers) return;
        dice.clear();
        meshes.length = 0;
        blobs.length = 0;
        diceBag.disposeAll();
        diceBag = createResourceBag();
      }
      added = true;
      numbered = hasNumbers;
      build.physical.forEach((die, i) => {
        const color = tokens.dice[build.colors[i] as DiceColor];
        // 数字は `labels` のときだけ貼る。`none`（伏せた札）は色だけで、どの面にも何も貼らない
        const texts = build.labels.kind === 'labels' ? build.labels.perDie[i] : undefined;
        const map = texts === undefined ? null : build.atlasFor(die.kind, texts, color);
        const geometry = assets.geometryFor(die.kind);
        let mesh: Mesh;
        if (crystal) {
          // 色ガラス（試作の移植）。面の群は [平らな面, 稜と角]。平らな面だけ映り込みを弱める。数字はガラスに貼らず、子の札に描く
          mesh = new Mesh(geometry, [diceBag.add(crystalMaterial(color.value, assets.envMap, CRYSTAL.flatShine)), diceBag.add(crystalMaterial(color.value, assets.envMap, 1))]);
          if (map !== null) {
            // 札は平らな面にだけ重ね、稜と角の群は描かない。表の面だけ（裏の面の数字は描かない）。透過の先に写らない（透明な物）ので、最後に重なる
            const plate = new Mesh(geometry, [
              diceBag.add(new MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, side: FrontSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })),
              diceBag.add(new MeshBasicMaterial({ visible: false })),
            ]);
            plate.scale.setScalar(CRYSTAL.plateScale);
            mesh.add(plate);
          }
        } else {
          // 数字の格子はダイスの色を地に持つので、貼る面の材質の色は白にする
          const flat = diceBag.add(diceMaterial(settings, map === null ? color.value : 0xffffff, map, assets.envMap, RENDER.flatEnvIntensity));
          const edge = diceBag.add(diceMaterial(settings, color.value, null, assets.envMap, RENDER.edgeEnvIntensity));
          mesh = new Mesh(geometry, [flat, edge]);
        }
        mesh.castShadow = settings.shadows;
        dice.add(mesh);
        meshes.push(mesh);
        if (settings.blobShadow) {
          const blob = new Mesh(
            assets.blobGeometry,
            diceBag.add(new MeshBasicMaterial({ color: tokens.outline.value, transparent: true, opacity: MATERIAL.blob.opacity, depthWrite: false })),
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
