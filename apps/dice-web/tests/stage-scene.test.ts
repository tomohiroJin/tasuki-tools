/**
 * 場面の組み立て（#725 3D の Task 6）。WebGL を作らず（three の部品を組むだけ）、
 * **伏せた札の面に何も貼らないこと**・品質ごとの材質・資源の後片付けを見る。
 */
import { Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Texture, type Material } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { boardFor } from '../src/stage/board';
import type { TrayLabels } from '../src/stage/face-labels';
import { addFaceUv } from '../src/stage/face-uv';
import { settingsOf } from '../src/stage/quality-settings';
import { physicalDiceOf } from '../src/stage/simulate';
import { roundedGeometry, type ShapeKind } from '../src/stage/shapes';
import { stageTokensFrom, type StageTokens } from '../src/stage/stage-colors';
import { DIE, RECORD } from '../src/stage/stage-params';
import { buildEnvironmentScene, createBlobGeometry, createTrayScene, type DieBuild, type SceneAssets } from '../src/stage/stage-scene';

const VALUES: Record<string, string> = {
  '--felt-800': '#10382a',
  '--felt-950': '#071f18',
  '--ivory': '#f5efdd',
  '--coal': '#26231c',
  '--font-display': "'Fraunces', serif",
  '--dice-ruby': '#e0405a',
  '--dice-sapphire': '#4a7fe0',
  '--dice-emerald': '#2fbf71',
  '--dice-amethyst': '#a56be0',
  '--dice-amber': '#e8a33a',
  '--dice-clear': '#a7b1a0',
};
const tokens = stageTokensFrom((name) => VALUES[name] ?? '') as StageTokens;

function assets(): SceneAssets {
  const cache = new Map<ShapeKind, ReturnType<typeof roundedGeometry>>();
  return {
    geometryFor: (kind) => {
      let g = cache.get(kind);
      if (g === undefined) {
        g = roundedGeometry(kind, DIE.roundRadiusRatio);
        addFaceUv(g, kind);
        cache.set(kind, g);
      }
      return g;
    },
    blobGeometry: createBlobGeometry(),
    envMap: null,
  };
}

const dice = [
  { sides: 6 as const, color: 'ruby' as const },
  { sides: 6 as const, color: 'sapphire' as const },
];

function build(labels: TrayLabels, atlasFor = vi.fn(() => new Texture())): DieBuild {
  return { physical: physicalDiceOf(dice), colors: dice.map((d) => d.color), labels, atlasFor };
}

const labelsFor6: TrayLabels = {
  kind: 'labels',
  perDie: [0, 1].map(() => ['1', '2', '3', '4', '5', '6'].map((text) => ({ text, underline: text === '6' }))),
};

/** 場面の中のダイスのメッシュ（材質が配列のもの） */
const diceMeshes = (scene: ReturnType<typeof createTrayScene>): Mesh[] => {
  const found: Mesh[] = [];
  scene.scene.traverse((o) => {
    if (o instanceof Mesh && Array.isArray(o.material)) found.push(o);
  });
  return found;
};

describe('createTrayScene', () => {
  it('Given 値が null の札（labels none） / When ダイスを足す / Then 格子を引かず、どの材質にもテクスチャが無い', () => {
    const atlasFor = vi.fn(() => new Texture());
    const scene = createTrayScene(assets(), settingsOf('crystal'), tokens, boardFor(2));
    scene.addDice(build({ kind: 'none' }, atlasFor));
    expect(atlasFor).not.toHaveBeenCalled();
    const meshes = diceMeshes(scene);
    expect(meshes).toHaveLength(2);
    for (const mesh of meshes) {
      for (const material of mesh.material as Material[]) expect((material as MeshStandardMaterial).map).toBeNull();
    }
  });

  it('Given 値つきの札（labels） / When ダイスを足す / Then ダイスごとに格子を 1 枚引き、平らな面の材質だけに貼る（色は白）', () => {
    const atlasFor = vi.fn(() => new Texture());
    const scene = createTrayScene(assets(), settingsOf('crystal'), tokens, boardFor(2));
    scene.addDice(build(labelsFor6, atlasFor));
    expect(atlasFor).toHaveBeenCalledTimes(2);
    const calls = atlasFor.mock.calls as unknown as [ShapeKind, unknown, { css: string }][];
    expect(calls.map((c) => c[0])).toEqual(['d6', 'd6']);
    expect(calls.map((c) => c[2].css)).toEqual(['#e0405a', '#4a7fe0']);
    for (const mesh of diceMeshes(scene)) {
      const [flat, edge] = mesh.material as MeshStandardMaterial[];
      expect(flat?.map).not.toBeNull();
      expect(flat?.color.getHex()).toBe(0xffffff);
      expect(edge?.map).toBeNull();
    }
  });

  it('Given 同じ場面に 2 度ダイスを足す / When addDice / Then 2 度目は無視する（描き直しで姿・字を変えない）', () => {
    const scene = createTrayScene(assets(), settingsOf('crystal'), tokens, boardFor(2));
    scene.addDice(build({ kind: 'none' }));
    scene.addDice(build(labelsFor6));
    expect(diceMeshes(scene)).toHaveLength(2);
    expect(scene.hasDice).toBe(true);
  });

  it('Given crystal / When 材質を見る / Then 透過のある物理材質で、影を落とす', () => {
    const scene = createTrayScene(assets(), settingsOf('crystal'), tokens, boardFor(2));
    scene.addDice(build({ kind: 'none' }));
    const mesh = diceMeshes(scene)[0] as Mesh;
    expect((mesh.material as Material[])[0]).toBeInstanceOf(MeshPhysicalMaterial);
    expect(((mesh.material as MeshPhysicalMaterial[])[0] as MeshPhysicalMaterial).transmission).toBeGreaterThan(0);
    expect(mesh.castShadow).toBe(true);
  });

  it('Given lite / When 材質を見る / Then 透過なしの半透明の材質で、影の地図は無く、ダイスの下に暗い丸', () => {
    const scene = createTrayScene(assets(), settingsOf('lite'), tokens, boardFor(2));
    scene.addDice(build({ kind: 'none' }));
    const mesh = diceMeshes(scene)[0] as Mesh;
    const flat = (mesh.material as Material[])[0] as MeshStandardMaterial;
    expect(flat).not.toBeInstanceOf(MeshPhysicalMaterial);
    expect(flat.transparent).toBe(true);
    expect(mesh.castShadow).toBe(false);
    const blobs = scene.scene.children.flatMap((c) => c.children).filter((o) => o instanceof Mesh && !Array.isArray(o.material));
    expect(blobs).toHaveLength(2);
  });

  it('Given 記録 1 コマ / When applyPose / Then ダイスの位置と向きが入る', () => {
    const scene = createTrayScene(assets(), settingsOf('crystal'), tokens, boardFor(2));
    scene.addDice(build({ kind: 'none' }));
    const pose = new Float32Array(2 * RECORD.floatsPerDie);
    pose.set([1, 2, 3, 0, 0, 0, 1, -1, 0.5, 2, 0, 1, 0, 0]);
    scene.applyPose(pose);
    const [a, b] = diceMeshes(scene) as [Mesh, Mesh];
    expect(a.position.toArray()).toEqual([1, 2, 3]);
    expect(b.quaternion.y).toBe(1);
  });

  it('Given 空の盤（ダイス無し） / When applyPose・fit / Then 落ちず、カメラは盤の上手前', () => {
    const scene = createTrayScene(assets(), settingsOf('crystal'), tokens, boardFor(2));
    expect(scene.hasDice).toBe(false);
    scene.applyPose(new Float32Array(14));
    scene.fit({ width: 800, height: 600 });
    expect(scene.camera.position.y).toBeGreaterThan(0);
    expect(scene.camera.position.z).toBeGreaterThan(0);
    expect(scene.camera.aspect).toBeCloseTo(4 / 3, 6);
  });

  it('Given 場面 / When dispose / Then 場面の材質は全部解かれ、場面の外の形・テクスチャは解かない', () => {
    const shared = assets();
    const scene = createTrayScene(shared, settingsOf('crystal'), tokens, boardFor(2));
    const texture = new Texture();
    const textureDispose = vi.spyOn(texture, 'dispose');
    scene.addDice(build(labelsFor6, vi.fn(() => texture)));
    const materials = new Set<Material>();
    scene.scene.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) materials.add(m);
    });
    const spies = [...materials].map((m) => vi.spyOn(m, 'dispose'));
    const geometry = shared.geometryFor('d6');
    const geometryDispose = vi.spyOn(geometry, 'dispose');
    scene.dispose();
    expect(spies.length).toBeGreaterThan(4);
    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
    expect(textureDispose).not.toHaveBeenCalled();
    expect(geometryDispose).not.toHaveBeenCalled();
  });
});

describe('buildEnvironmentScene', () => {
  it('Given 環境の場面 / When 作って解く / Then 面があり、dispose は例外なく通る', () => {
    const env = buildEnvironmentScene();
    expect(env.scene.children.length).toBeGreaterThan(2);
    expect(() => env.dispose()).not.toThrow();
  });
});
