/**
 * ダイスの材質ごとの見え方の表（#913）。three の部品を組むだけで、WebGL の文脈も DOM も作らない。
 *
 * 材質ごとに違うもの（ダイスの材質・光・環境の映り込み・トーン補正）を `LOOKS` の 1 行に集める。
 * 材質を足すとき、**見え方**はここの `LOOKS` に 1 行を足す（描画器・場面の組み立ては触らない）。ほかに要るのは、材質の名前
 * （`types.ts` の `DICE_MATERIALS`）・描画の設定（`quality-settings.ts` の `SETTINGS`）・転がりの重さ（`stage-params.ts` の `MATERIAL_WEIGHT`）・表示名（`copy-stage.ts`）。どれも足し忘れは型検査が止める。
 * どの材質も、軽い表示（`settings.transmission` が偽）では透過の描画を使わない。
 * 字を面に貼るか札に描くか（`plate`）だけは、three を読まない側（格子の鍵・主スレッドの 2D）も使うので `quality-settings.ts` が持つ。
 */
import type { DiceColor } from '@tasuki/dice-core';
import {
  ACESFilmicToneMapping,
  BackSide,
  BoxGeometry,
  Color,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Scene,
  type Material,
  type Texture,
  type ToneMapping,
} from 'three';
import { gemMaterial } from './gem-material';
import type { RenderSettings } from './quality-settings';
import { createResourceBag } from './resource-bag';
import type { ShapeKind } from './shapes';
import { boneMaterial, metalMaterial, stoneMaterial, woodMaterial } from './solid-material';
import { CRYSTAL, RENDER } from './stage-params';
import type { DiceMaterial } from './types';

/** 環境の映り込みの素（`PMREMGenerator` へ渡す場面と、その解き方） */
export interface EnvironmentScene {
  readonly scene: Scene;
  readonly dispose: () => void;
}

interface ShadowRange {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  readonly near: number;
  readonly far: number;
  readonly bias: number;
}

interface LightRig {
  /** 白の環境光の強さ。null は環境光を置かない */
  readonly ambient: number | null;
  readonly key: { readonly color: number; readonly intensity: number; readonly position: readonly [number, number, number]; readonly shadow: ShadowRange };
  readonly points: readonly { readonly color: number; readonly intensity: number; readonly distance: number; readonly position: readonly [number, number, number] }[];
}

/** ダイス 1 個の材質を作る入力。`map` は面に貼る字の格子（札に描く材質・数字の無い札では null） */
export interface BodyInput {
  readonly settings: RenderSettings;
  readonly kind: ShapeKind;
  /** ダイスの色の名前と、その値 */
  readonly name: DiceColor;
  readonly color: number;
  /** 模様をずらす種（盤の中の何個目か。1 から） */
  readonly seed: number;
  readonly map: Texture | null;
  readonly envMap: Texture | null;
}

export interface DieLook {
  readonly environment: {
    readonly build: () => EnvironmentScene;
    /** 地図のぼかし（`PMREMGenerator.fromScene` の `sigma`） */
    readonly blur: number;
    /** 環境の光を盤（床・縁）にも当てるか */
    readonly onBoard: boolean;
  };
  /** トーン補正。null は描画器の既定のまま（補正なし） */
  readonly tone: { readonly mapping: ToneMapping; readonly exposure: number } | null;
  readonly lights: LightRig;
  /** ダイスの材質。[平らな面, 稜と角]。呼ぶたびに新しく作り、解くのは呼んだ側 */
  readonly body: (input: BodyInput) => readonly [Material, Material];
}

/** 材質の定数（色ではない数。ふつう・軽い） */
const BODY = {
  standard: { transmission: 0.4, roughness: 0.08, ior: 1.5, thickness: 0.8 },
  lite: { roughness: 0.3, opacity: 0.9 },
} as const;

/** 環境の映り込み（`PMREMGenerator` へ渡す場面）。外のファイルを読まず、箱と明るい面だけで作る */
export function buildEnvironmentScene(): EnvironmentScene {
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
export function buildCrystalEnvironmentScene(): EnvironmentScene {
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

/**
 * クリスタルの材質（試作の移植）。透過の描画で、ダイスの色は厚みで乗る色（`attenuationColor`）。裏の面も描く（`DoubleSide`）。
 * `shine` は平らな面の鏡面反射・クリアコートの強さ（稜と角は 1。試作の「平らな面だけ弱める」マップと同じ効き）。
 * 軽い表示では透過の描画をやめ、ダイスの色の半透明で代える
 */
function crystalMaterial(settings: RenderSettings, color: number, envMap: Texture | null, shine: number): Material {
  const m = CRYSTAL.material;
  if (!settings.transmission) {
    return new MeshStandardMaterial({ color, envMap, envMapIntensity: CRYSTAL.lite.envMapIntensity * shine, roughness: CRYSTAL.lite.roughness, metalness: 0, transparent: true, opacity: CRYSTAL.lite.opacity });
  }
  return new MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 0,
    transmission: m.transmission,
    thickness: m.thickness,
    ior: m.ior,
    dispersion: m.dispersion,
    roughness: m.roughness,
    attenuationColor: new Color(color),
    emissive: color,
    emissiveIntensity: m.glow,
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

/** ふつうの材質。透過を使わない設定（軽い）では、半透明の材質で代える */
function standardMaterial(settings: RenderSettings, color: number, map: Texture | null, envMap: Texture | null, envMapIntensity: number): Material {
  if (settings.transmission) {
    return new MeshPhysicalMaterial({ color, map, envMap, envMapIntensity, metalness: 0, ...BODY.standard });
  }
  return new MeshStandardMaterial({ color, map, envMap, envMapIntensity, metalness: 0, transparent: true, ...BODY.lite });
}

/** 白い光（ふつう）。強さは物理の単位で、環境の地図が主・これは影と陰の向きを足す */
const WHITE_LIGHTS: LightRig = {
  ambient: 0.55,
  key: { color: 0xffffff, intensity: 2.4, position: [4, 10, 6], shadow: { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 40, bias: 0 } },
  points: [],
};

const LOOKS: Readonly<Record<DiceMaterial, DieLook>> = {
  standard: {
    environment: { build: buildEnvironmentScene, blur: 0.04, onBoard: false },
    tone: null,
    lights: WHITE_LIGHTS,
    body: ({ settings, color, map, envMap }) => [
      // 数字の格子はダイスの色を地に持つので、貼る面の材質の色は白にする
      standardMaterial(settings, map === null ? color : 0xffffff, map, envMap, RENDER.flatEnvIntensity),
      standardMaterial(settings, color, null, envMap, RENDER.edgeEnvIntensity),
    ],
  },
  // 色ガラス（試作の移植）。光は暖色のキーと、暖色・寒色の点光源で、環境光は無い。環境の光を盤にも当てる（光の板が床を照らす。無いと床が沈んで暗い）
  crystal: {
    environment: { build: buildCrystalEnvironmentScene, blur: 0, onBoard: true },
    tone: { mapping: ACESFilmicToneMapping, exposure: CRYSTAL.toneMappingExposure },
    lights: { ambient: null, key: CRYSTAL.light.key, points: [CRYSTAL.light.warm, CRYSTAL.light.cool] },
    // 平らな面だけ映り込みを弱める
    body: ({ settings, color, envMap }) => [crystalMaterial(settings, color, envMap, CRYSTAL.flatShine), crystalMaterial(settings, color, envMap, 1)],
  },
  // 光と環境は「ふつう」と同じ（きらめきは材質の式が中で作る）
  gem: {
    environment: { build: buildEnvironmentScene, blur: 0.04, onBoard: false },
    tone: null,
    lights: WHITE_LIGHTS,
    body: (input) => [gemMaterial(input, false), gemMaterial(input, true)],
  },
  // 光と環境は「ふつう」と同じ（むらと磨き筋は材質の式が描く）
  metal: {
    environment: { build: buildEnvironmentScene, blur: 0.04, onBoard: false },
    tone: null,
    lights: WHITE_LIGHTS,
    body: (input) => [metalMaterial(input, false), metalMaterial(input, true)],
  },
  // 光と環境は「ふつう」と同じ（むらと筋は材質の式が描く）
  stone: {
    environment: { build: buildEnvironmentScene, blur: 0.04, onBoard: false },
    tone: null,
    lights: WHITE_LIGHTS,
    body: (input) => [stoneMaterial(input, false), stoneMaterial(input, true)],
  },
  // 光と環境は「ふつう」と同じ（木目は材質の式が描く）
  wood: {
    environment: { build: buildEnvironmentScene, blur: 0.04, onBoard: false },
    tone: null,
    lights: WHITE_LIGHTS,
    body: (input) => [woodMaterial(input, false), woodMaterial(input, true)],
  },
  // 光と環境は「ふつう」と同じ（むらと筋は材質の式が描く）
  bone: {
    environment: { build: buildEnvironmentScene, blur: 0.04, onBoard: false },
    tone: null,
    lights: WHITE_LIGHTS,
    body: (input) => [boneMaterial(input, false), boneMaterial(input, true)],
  },
};

/** 設定の材質の見え方 */
export function lookOf(settings: Pick<RenderSettings, 'material'>): DieLook {
  return LOOKS[settings.material];
}
