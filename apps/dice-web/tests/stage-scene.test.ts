/**
 * 場面の組み立て（#725 3D の Task 6）。WebGL を作らず（three の部品を組むだけ）、
 * **伏せた札の面に何も貼らないこと**・見た目（ふつう・クリスタル・軽い）ごとの材質・光・描画器の設定・資源の後片付けを見る。
 * クリスタルは試作（設計 U5）の作りの移植: 透過の描画（transmission 1）・色つきの光・トーン補正・自前の環境。
 */
import {
  ACESFilmicToneMapping,
  AmbientLight,
  BackSide,
  DirectionalLight,
  DoubleSide,
  FrontSide,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NoToneMapping,
  PointLight,
  Texture,
  type Material,
  type ToneMapping,
} from 'three';
import { describe, expect, it, vi } from 'vitest';
import { boardFor } from '../src/stage/board';
import { buildCrystalEnvironmentScene, buildEnvironmentScene } from '../src/stage/die-looks';
import type { TrayLabels } from '../src/stage/face-labels';
import { addFaceUv } from '../src/stage/face-uv';
import { settingsOf } from '../src/stage/quality-settings';
import { physicalDiceOf } from '../src/stage/simulate';
import { roundedGeometry, type ShapeKind } from '../src/stage/shapes';
import { stageTokensFrom, type StageTokens } from '../src/stage/stage-colors';
import { CRYSTAL, DIE, RECORD } from '../src/stage/stage-params';
import { applyLook, createBlobGeometry, createTrayScene, type DieBuild, type SceneAssets } from '../src/stage/stage-scene';
import { LOOKS } from './support/looks';

const VALUES: Record<string, string> = {
  '--felt-800': '#10382a',
  '--felt-950': '#071f18',
  '--ivory': '#f5efdd',
  '--coal': '#26231c',
  '--font-body': "'Zen', sans-serif",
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

/** 場面の中のダイスのメッシュ（材質が配列のもの。クリスタルの数字の札も含む） */
const diceMeshes = (scene: ReturnType<typeof createTrayScene>): Mesh[] => {
  const found: Mesh[] = [];
  scene.scene.traverse((o) => {
    if (o instanceof Mesh && Array.isArray(o.material)) found.push(o);
  });
  return found;
};

describe('createTrayScene', () => {
  it('Given 金属の銀の D6 と D4 / When 数字つきで足す / Then D6 は暗い字・D4 は象牙の字の格子を引く', () => {
    const atlasFor = vi.fn(() => new Texture());
    const metal = [{ sides: 6, color: 'clear', value: 3 }, { sides: 4, color: 'clear', value: 3 }] as const;
    const face = [{ text: '3', underline: false }];
    const scene = createTrayScene(assets(), settingsOf(LOOKS.metal), tokens, boardFor(2));
    scene.addDice({ physical: physicalDiceOf(metal), colors: ['clear', 'clear'], labels: { kind: 'labels', perDie: [face, face] }, atlasFor });
    expect((atlasFor.mock.calls as unknown as unknown[][]).map((call) => [call[0], call[3]])).toEqual([['d6', 'dark'], ['d4', 'light']]);
  });

  it('Given 値が null の札（labels none） / When ダイスを足す / Then 格子を引かず、どの材質にもテクスチャが無い', () => {
    const atlasFor = vi.fn(() => new Texture());
    const scene = createTrayScene(assets(), settingsOf(LOOKS.standard), tokens, boardFor(2));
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
    const scene = createTrayScene(assets(), settingsOf(LOOKS.standard), tokens, boardFor(2));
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

  it('Given 数字つきで足した場面 / When もう一度ダイスを足す / Then 2 度目は無視する（描き直しで姿・字を変えない）', () => {
    // Given
    const scene = createTrayScene(assets(), settingsOf(LOOKS.standard), tokens, boardFor(2));
    scene.addDice(build(labelsFor6));
    const before = diceMeshes(scene);
    const atlasFor = vi.fn(() => new Texture());

    // When
    scene.addDice(build(labelsFor6, atlasFor));
    scene.addDice(build({ kind: 'none' }));

    // Then
    expect(diceMeshes(scene)).toEqual(before);
    expect(atlasFor).not.toHaveBeenCalled();
    expect(scene.hasDice).toBe(true);
  });

  it.each(['standard', 'crystal', 'lite', 'crystalLite', 'gem', 'gemLite', 'metal', 'metalLite', 'stone', 'stoneLite', 'wood', 'woodLite', 'bone', 'boneLite'] as const)(
    'Given 数字なしで足した場面（%s） / When 数字つきで足し直す / Then ダイスは増えず数字が貼られ、前の材質は解かれる',
    (quality) => {
      // Given
      const scene = createTrayScene(assets(), settingsOf(LOOKS[quality]), tokens, boardFor(2));
      scene.addDice(build({ kind: 'none' }));
      const oldMeshes = diceMeshes(scene);
      const disposed = oldMeshes.flatMap((mesh) => (mesh.material as Material[]).map((material) => vi.spyOn(material, 'dispose')));
      const count = oldMeshes.length;
      const atlasFor = vi.fn(() => new Texture());

      // When
      scene.addDice(build(labelsFor6, atlasFor));

      // Then
      expect(atlasFor).toHaveBeenCalledTimes(2);
      expect(diceMeshes(scene).filter((mesh) => mesh.parent?.type === 'Group')).toHaveLength(count);
      for (const mesh of oldMeshes) expect(mesh.parent).toBeNull();
      expect(disposed.length).toBeGreaterThan(0);
      for (const spy of disposed) expect(spy).toHaveBeenCalledTimes(1);
      scene.dispose();
      for (const spy of disposed) expect(spy).toHaveBeenCalledTimes(1);
    },
  );

  it.each(['standard', 'crystal', 'lite', 'crystalLite', 'gem', 'gemLite', 'metal', 'metalLite', 'stone', 'stoneLite', 'wood', 'woodLite', 'bone', 'boneLite'] as const)(
    'Given 数字なしで足した 2 個（%s） / When 数字つきで足し直して姿を当てる / Then 新しいダイスと影が、それぞれの位置と向きになる',
    (quality) => {
      // Given
      const scene = createTrayScene(assets(), settingsOf(LOOKS[quality]), tokens, boardFor(2));
      scene.addDice(build({ kind: 'none' }));
      scene.addDice(build(labelsFor6));
      const pose = new Float32Array([1, 2, 3, 0, 1, 0, 0, -1, 4, -2, 0, 0, 1, 0]);

      // When
      scene.applyPose(pose);

      // Then
      const children = scene.scene.children.find((o) => o.type === 'Group')?.children as Mesh[];
      const isBlob = (mesh: Mesh): boolean => mesh.rotation.x === -Math.PI / 2 && mesh.position.y === 0.02;
      const bodies = children.filter((mesh) => !isBlob(mesh));
      expect(bodies.map((mesh) => mesh.position.toArray())).toEqual([[1, 2, 3], [-1, 4, -2]]);
      expect(bodies.map((mesh) => mesh.quaternion.toArray())).toEqual([[0, 1, 0, 0], [0, 0, 1, 0]]);
      expect(children.filter(isBlob).map((mesh) => [mesh.position.x, mesh.position.z])).toEqual(settingsOf(LOOKS[quality]).blobShadow ? [[1, 3], [-1, -2]] : []);
      scene.dispose();
    },
  );

  it('Given standard / When 材質を見る / Then 透過 0.4 の物理材質で、影を落とす（前の既定のまま）', () => {
    const scene = createTrayScene(assets(), settingsOf(LOOKS.standard), tokens, boardFor(2));
    scene.addDice(build({ kind: 'none' }));
    const mesh = diceMeshes(scene)[0] as Mesh;
    expect((mesh.material as Material[])[0]).toBeInstanceOf(MeshPhysicalMaterial);
    const flat = (mesh.material as MeshPhysicalMaterial[])[0] as MeshPhysicalMaterial;
    expect([flat.transmission, flat.roughness, flat.ior, flat.thickness, flat.transparent, flat.side]).toEqual([0.4, 0.08, 1.5, 0.8, false, FrontSide]);
    expect(diceMeshes(scene)).toHaveLength(2);
    expect(mesh.castShadow).toBe(true);
  });

  it('Given standard / When 光を見る / Then 白の環境光とキーの光だけ（色つきの点光源は無い・前の既定のまま）', () => {
    const scene = createTrayScene(assets(), settingsOf(LOOKS.standard), tokens, boardFor(2));
    const lights = scene.scene.children.filter((o) => o.type.endsWith('Light'));
    expect(lights.filter((o) => o instanceof AmbientLight)).toHaveLength(1);
    expect(lights.filter((o) => o instanceof PointLight)).toHaveLength(0);
    const key = lights.find((o) => o instanceof DirectionalLight) as DirectionalLight;
    expect([key.color.getHex(), key.intensity, key.position.toArray()]).toEqual([0xffffff, 2.4, [4, 10, 6]]);
  });

  describe('クリスタル（試作の作り: 透過の描画・丸めた形・平らな面だけ映り込みを弱める）', () => {
    const matsOf = (mesh: Mesh): MeshPhysicalMaterial[] => mesh.material as MeshPhysicalMaterial[];
    const isBody = (m: Mesh): boolean => matsOf(m)[0] instanceof MeshPhysicalMaterial;

    it('Given 数字の無い札 / When ダイスを足す / Then ダイスごとに 1 つの網で、試作の値の透過の材質（transmission 1・屈折・分散・減衰・クリアコート・虹色）。数字の網は無い', () => {
      const scene = createTrayScene(assets(), settingsOf(LOOKS.crystal), tokens, boardFor(2));
      scene.addDice(build({ kind: 'none' }));
      const meshes = diceMeshes(scene);
      expect(meshes).toHaveLength(2);
      for (const mesh of meshes) {
        expect(isBody(mesh)).toBe(true);
        expect(mesh.castShadow).toBe(true);
        const [flat, edge] = matsOf(mesh) as [MeshPhysicalMaterial, MeshPhysicalMaterial];
        for (const material of [flat, edge]) {
          expect([material.transmission, material.thickness, material.ior, material.dispersion]).toEqual([1, 0.9, 1.6, 1.6]);
          expect([material.roughness, material.clearcoatRoughness, material.attenuationDistance]).toEqual([0.015, 0.01, 0.9]);
          expect([material.iridescence, material.iridescenceIOR, material.envMapIntensity]).toEqual([0.25, 1.3, 1.5]);
          expect(material.side, '裏の面も描く（奥の面が手前ごしに屈折して見える）').toBe(DoubleSide);
          expect(material.transparent, '半透明の代用でなく、透過の描画').toBe(false);
          expect(material.map).toBeNull();
          expect(material.color.getHex()).toBe(0xffffff);
        }
        // 平らな面だけ映り込み（鏡面・クリアコート）を弱める。稜と角はそのまま
        expect(edge.specularIntensity).toBe(1);
        expect(edge.clearcoat).toBe(1);
        expect(flat.specularIntensity).toBeCloseTo(CRYSTAL.flatShine, 6);
        expect(flat.clearcoat).toBeCloseTo(CRYSTAL.flatShine, 6);
      }
      // 厚みで乗る色はダイスの色（ダイスの色ごとに変わる）
      expect(matsOf(meshes[0]!)[0]!.attenuationColor.getHex()).toBe(0xe0405a);
      expect(matsOf(meshes[1]!)[1]!.attenuationColor.getHex()).toBe(0x4a7fe0);
      // 自分の色でわずかに光る（濃い色ガラスは緑の盤の光をほとんど通さず、光らないと D4〜D10 がどの色も黒く沈む）
      for (const [mesh, color] of [[meshes[0]!, 0xe0405a], [meshes[1]!, 0x4a7fe0]] as const) {
        for (const material of matsOf(mesh)) {
          expect(material.emissive.getHex()).toBe(color);
          expect(material.emissiveIntensity, 'ADR 0039 の追記の値').toBe(0.12);
        }
      }
    });

    it('Given 値つきの札 / When ダイスを足す / Then ガラスには数字を貼らず、ダイスの子の札（表の面だけ・トーン補正なし）に数字の格子を貼る。稜と角の群は見えない', () => {
      const atlasFor = vi.fn(() => new Texture());
      const scene = createTrayScene(assets(), settingsOf(LOOKS.crystal), tokens, boardFor(2));
      scene.addDice(build(labelsFor6, atlasFor));
      expect(atlasFor).toHaveBeenCalledTimes(2);
      const all = diceMeshes(scene);
      const bodies = all.filter(isBody);
      const plates = all.filter((mesh) => !isBody(mesh));
      expect(bodies).toHaveLength(2);
      expect(plates).toHaveLength(2);
      for (const body of bodies) for (const material of matsOf(body)) expect(material.map).toBeNull();
      for (const plate of plates) {
        expect(bodies, '札はダイスの子（位置・向きが付いてくる）').toContain(plate.parent);
        const [flat, edge] = plate.material as MeshBasicMaterial[];
        expect(flat!.map).not.toBeNull();
        expect(flat!.transparent).toBe(true);
        expect(flat!.depthWrite).toBe(false);
        expect(flat!.toneMapped, '数字の色はトーン補正で変えない').toBe(false);
        expect(flat!.side, '裏の面の数字は描かない').toBe(FrontSide);
        expect(edge!.visible).toBe(false);
        expect(plate.castShadow).toBe(false);
        expect(plate.scale.x).toBeCloseTo(CRYSTAL.plateScale, 6);
      }
    });

    it('Given 札のあるダイス / When applyPose / Then ダイスと札が同じ位置・向きになる（札は子なので世界でも一致）', () => {
      const scene = createTrayScene(assets(), settingsOf(LOOKS.crystal), tokens, boardFor(2));
      scene.addDice(build(labelsFor6));
      const pose = new Float32Array(2 * RECORD.floatsPerDie);
      pose.set([1, 2, 3, 0, 0, 0, 1, -1, 0.5, 2, 0, 1, 0, 0]);
      scene.applyPose(pose);
      scene.scene.updateMatrixWorld(true);
      const all = diceMeshes(scene);
      const bodies = all.filter(isBody);
      const plates = all.filter((mesh) => !isBody(mesh));
      expect(bodies[0]!.position.toArray()).toEqual([1, 2, 3]);
      expect(bodies[1]!.quaternion.y).toBe(1);
      expect(plates[0]!.getWorldPosition(plates[0]!.position.clone()).toArray()).toEqual([1, 2, 3]);
      expect(plates[1]!.getWorldQuaternion(plates[1]!.quaternion.clone()).y).toBeCloseTo(1, 6);
    });

    it('Given クリスタル / When 光を見る / Then 暖色のキー・暖色と寒色の点光源（試作の光）で、環境光は無い', () => {
      const scene = createTrayScene(assets(), settingsOf(LOOKS.crystal), tokens, boardFor(2));
      const lights = scene.scene.children.filter((o) => o.type.endsWith('Light'));
      expect(lights.filter((o) => o instanceof AmbientLight)).toHaveLength(0);
      const key = lights.find((o) => o instanceof DirectionalLight) as DirectionalLight;
      expect([key.color.getHex(), key.intensity, key.position.toArray(), key.castShadow]).toEqual([0xfff1d6, 2.6, [-8, 22, 10], true]);
      const points = lights.filter((o) => o instanceof PointLight) as PointLight[];
      expect(points.map((p) => [p.color.getHex(), p.intensity, p.distance])).toEqual([
        [0xffc56e, 60, 60],
        [0x7fb7ff, 40, 60],
      ]);
    });

    it('Given 環境の地図 / When クリスタルの場面を作る / Then 環境の光が盤にも当たる（scene.environment）。ふつう・軽いの場面には置かない', () => {
      const envMap = new Texture();
      const withEnv = { ...assets(), envMap };
      expect(createTrayScene(withEnv, settingsOf(LOOKS.crystal), tokens, boardFor(2)).scene.environment).toBe(envMap);
      expect(createTrayScene(withEnv, settingsOf(LOOKS.standard), tokens, boardFor(2)).scene.environment).toBeNull();
      expect(createTrayScene(withEnv, settingsOf(LOOKS.lite), tokens, boardFor(2)).scene.environment).toBeNull();
    });

    it('Given 場面を解く / When dispose / Then 材質は 1 度ずつ解かれ、格子のテクスチャは解かない', () => {
      const scene = createTrayScene(assets(), settingsOf(LOOKS.crystal), tokens, boardFor(2));
      const texture = new Texture();
      const textureDispose = vi.spyOn(texture, 'dispose');
      scene.addDice(build(labelsFor6, vi.fn(() => texture)));
      const materials = new Set<Material>();
      scene.scene.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) materials.add(m);
      });
      const spies = [...materials].map((m) => vi.spyOn(m, 'dispose'));
      scene.dispose();
      for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
      expect(textureDispose).not.toHaveBeenCalled();
    });
  });

  it('Given lite / When 材質を見る / Then 透過なしの半透明の材質で、影の地図は無く、ダイスの下に暗い丸', () => {
    const scene = createTrayScene(assets(), settingsOf(LOOKS.lite), tokens, boardFor(2));
    scene.addDice(build({ kind: 'none' }));
    const mesh = diceMeshes(scene)[0] as Mesh;
    const flat = (mesh.material as Material[])[0] as MeshStandardMaterial;
    expect(flat).not.toBeInstanceOf(MeshPhysicalMaterial);
    expect(flat.transparent).toBe(true);
    expect([flat.roughness, flat.opacity]).toEqual([0.3, 0.9]);
    expect(diceMeshes(scene)).toHaveLength(2);
    expect(mesh.castShadow).toBe(false);
    const blobs = scene.scene.children.flatMap((c) => c.children).filter((o) => o instanceof Mesh && !Array.isArray(o.material));
    expect(blobs).toHaveLength(2);
  });

  it('Given クリスタル＋軽い表示 / When 材質を見る / Then 透過の描画（重い）を使わず、ダイスの色の半透明で代える。平らな面の映り込みは弱く、影は暗い丸', () => {
    const scene = createTrayScene(assets(), settingsOf(LOOKS.crystalLite), tokens, boardFor(2));
    scene.addDice(build({ kind: 'none' }));
    const [mesh, second] = diceMeshes(scene) as [Mesh, Mesh];
    const [flat, edge] = mesh.material as [MeshStandardMaterial, MeshStandardMaterial];
    for (const material of [flat, edge]) {
      expect(material).not.toBeInstanceOf(MeshPhysicalMaterial);
      expect(material.transparent).toBe(true);
      expect(material.opacity).toBeLessThan(0.9);
      expect(material.color.getHex()).toBe(0xe0405a);
    }
    expect((second.material as [MeshStandardMaterial])[0].color.getHex()).toBe(0x4a7fe0);
    expect(flat.envMapIntensity).toBeLessThan(edge.envMapIntensity);
    expect(mesh.castShadow).toBe(false);
  });

  it('Given 記録 1 コマ / When applyPose / Then ダイスの位置と向きが入る', () => {
    const scene = createTrayScene(assets(), settingsOf(LOOKS.standard), tokens, boardFor(2));
    scene.addDice(build({ kind: 'none' }));
    const pose = new Float32Array(2 * RECORD.floatsPerDie);
    pose.set([1, 2, 3, 0, 0, 0, 1, -1, 0.5, 2, 0, 1, 0, 0]);
    scene.applyPose(pose);
    const [a, b] = diceMeshes(scene) as [Mesh, Mesh];
    expect(a.position.toArray()).toEqual([1, 2, 3]);
    expect(b.quaternion.y).toBe(1);
  });

  it('Given 空の盤（ダイス無し） / When applyPose・fit / Then 落ちず、カメラは盤の上手前', () => {
    const scene = createTrayScene(assets(), settingsOf(LOOKS.standard), tokens, boardFor(2));
    expect(scene.hasDice).toBe(false);
    scene.applyPose(new Float32Array(14));
    scene.fit({ width: 800, height: 600 });
    expect(scene.camera.position.y).toBeGreaterThan(0);
    expect(scene.camera.position.z).toBeGreaterThan(0);
    expect(scene.camera.aspect).toBeCloseTo(4 / 3, 6);
  });

  it('Given 場面 / When dispose / Then 場面の材質は全部解かれ、場面の外の形・テクスチャは解かない', () => {
    const shared = assets();
    const scene = createTrayScene(shared, settingsOf(LOOKS.standard), tokens, boardFor(2));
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

describe('applyLook（描画器のトーン補正）', () => {
  const target = () => ({ toneMapping: NoToneMapping as ToneMapping, toneMappingExposure: 1 });

  it('Given クリスタル / When 当てる / Then ACES のトーン補正と、試作の露出', () => {
    const renderer = target();
    applyLook(renderer, settingsOf(LOOKS.crystal));
    expect([renderer.toneMapping, renderer.toneMappingExposure]).toEqual([ACESFilmicToneMapping, 1.1]);
  });

  it.each(['standard', 'lite'] as const)('Given %s / When 当てる / Then トーン補正は無いまま（前と同じ見え方）', (quality) => {
    const renderer = target();
    applyLook(renderer, settingsOf(LOOKS[quality]));
    expect([renderer.toneMapping, renderer.toneMappingExposure]).toEqual([NoToneMapping, 1]);
  });
});

describe('buildEnvironmentScene', () => {
  it('Given 環境の場面 / When 作って解く / Then 面があり、dispose は例外なく通る', () => {
    const env = buildEnvironmentScene();
    expect(env.scene.children.length).toBeGreaterThan(2);
    expect(() => env.dispose()).not.toThrow();
  });
});

describe('buildCrystalEnvironmentScene（試作の「映り込みの素」を three の本体だけで組む）', () => {
  it('Given クリスタルの環境 / When 作る / Then 裏向きの暗い大きな箱と、色つきの強く光る板（大きい板 5 枚＋小さい板の輪）。解いても例外なし', () => {
    const env = buildCrystalEnvironmentScene();
    const meshes = env.scene.children.filter((o): o is Mesh => o instanceof Mesh);
    expect(meshes).toHaveLength(1 + CRYSTAL.studio.panels.length + CRYSTAL.studio.ring.count);
    const room = meshes[0]!;
    expect((room.material as MeshBasicMaterial).side).toBe(BackSide);
    for (const panel of meshes.slice(1)) {
      const color = (panel.material as MeshBasicMaterial).color;
      expect(Math.max(color.r, color.g, color.b), '板は 1 を超えて光る（きらめきの元）').toBeGreaterThan(5);
    }
    expect(() => env.dispose()).not.toThrow();
  });
});
