/**
 * 模様を計算で描く不透明の材質（#913。金属・石・木・骨）。文字列のシェーダーへの差し込みと、色ごとの値を見る（絵は実画面で確かめる）。
 */
import { DICE_COLORS, type DiceColor } from '@tasuki/dice-core';
import { Color, MeshPhysicalMaterial, MeshStandardMaterial, ShaderLib, type Material, type Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { lookOf } from '../src/stage/die-looks';
import { settingsOf } from '../src/stage/quality-settings';
import { convexShape } from '../src/stage/shapes';
import { BONE, METAL, STONE, WOOD } from '../src/stage/stage-params';
import { dot, len } from '../src/stage/vec3';

const FULL = settingsOf({ material: 'metal', lite: false });
const LITE = settingsOf({ material: 'metal', lite: true });
/** 色のトークン（`palette.css` の `--dice-*`）と同じ値。名前ごとに違う色を渡さないと、色ごとの試験が 1 色しか見ない */
const BASE: Readonly<Record<DiceColor, number>> = { ruby: 0xe0405a, sapphire: 0x4a7fe0, emerald: 0x2fbf71, amethyst: 0xa56be0, amber: 0xe8a33a, clear: 0xa7b1a0 };

const bodies = (name: DiceColor, settings = FULL, seed = 1): readonly [Material, Material] =>
  lookOf(settings).body({ settings, kind: 'd6', name, color: BASE[name], seed, map: null, envMap: null }) as [Material, Material];

/** three の本物の元に、材質の差し込みを当てる */
function compiled(material: Material) {
  const { vertexShader, fragmentShader } = ShaderLib.physical;
  const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader, fragmentShader };
  material.onBeforeCompile(shader as never, null as never);
  return shader;
}

describe('金属の材質', () => {
  it('Given three の物理材質の元 / When 差し込む / Then 立体の中の位置から、色とざらつきを決める（three の版が上がって目印が消えると赤）', () => {
    const shader = compiled(bodies('ruby')[0]);
    expect(shader.vertexShader).toContain('vSolid = position;');
    expect(shader.fragmentShader).toContain('float vn(vec3 p)');
    expect(shader.fragmentShader).toContain('diffuseColor.rgb = uGround');
    expect(shader.fragmentShader).toContain('roughnessFactor +=');
    expect(shader.fragmentShader, '画素より細かい筋は消す（転がる間のちらつき）').toContain('smoothstep(.8, 1.6, fwidth(along) * fine)');
  });

  it.each(DICE_COLORS)('Given %s / When 材質を作る / Then 金属で、稜は平らな面より強く映り込む（並びは [平らな面, 稜]）', (name) => {
    const [flat, edge] = bodies(name) as [MeshPhysicalMaterial, MeshPhysicalMaterial];
    expect(flat.metalness).toBe(1);
    expect(flat.transmission).toBe(0);
    expect(edge.envMapIntensity).toBe(METAL.edgeEnv);
    expect(edge.envMapIntensity).toBeGreaterThan(flat.envMapIntensity * 2);
  });

  it('Given 赤と無色 / When 地の色を見る / Then 赤は赤みが残り、無色は銀（ダイスの色のくすんだ緑みを持ち込まない）', () => {
    const ground = (name: DiceColor) => compiled(bodies(name)[0]).uniforms['uGround']?.value as Color;
    expect(ground('ruby').r).toBeGreaterThan(ground('ruby').g * 2);
    expect(ground('clear').getHex()).toBe(METAL.silver);
  });

  it.each(['d4', 'd6', 'd8', 'd10', 'd12', 'd20'] as const)('Given %s / When 磨き筋の向きを見る / Then どの面の法線からも 25° 以上離れている（平行な面は筋が消える）', (kind) => {
    expect(len(METAL.brushAxis)).toBeCloseTo(1, 2);
    for (const n of convexShape(kind).faceNormals) expect(Math.abs(dot(n, METAL.brushAxis))).toBeLessThan(Math.cos((25 * Math.PI) / 180));
  });

  it('Given 違うダイス / When 模様の種を見る / Then 1 個ずつ違う（同じ磨き筋が並ばない）', () => {
    const seed = (n: number) => (compiled(bodies('ruby', FULL, n)[0]).uniforms['uSeed']?.value as Vector3).toArray();
    expect(seed(1)).not.toEqual(seed(2));
  });

  it('Given 軽い表示 / When 材質を作る / Then 模様を描かず、同じ地の色の金属で代える', () => {
    const material = bodies('clear', LITE)[0] as MeshStandardMaterial;
    expect(material).not.toBeInstanceOf(MeshPhysicalMaterial);
    expect(material.metalness).toBe(1);
    expect(material.color.getHex()).toBe(METAL.silver);
    expect(compiled(material).fragmentShader).toBe(ShaderLib.physical.fragmentShader);
  });
});

describe('石の材質', () => {
  const full = settingsOf({ material: 'stone', lite: false });
  const lite = settingsOf({ material: 'stone', lite: true });
  const uniform = (name: DiceColor, key: string) => (compiled(bodies(name, full)[0]).uniforms[key]?.value as Color).getHex();

  it('Given three の物理材質の元 / When 差し込む / Then 地のむらと筋を、立体の中の位置から描く', () => {
    const shader = compiled(bodies('ruby', full)[0]);
    expect(shader.vertexShader).toContain('vSolid = position;');
    expect(shader.fragmentShader).toContain('float fbm(vec3 p)');
    expect(shader.fragmentShader).toContain('diffuseColor.rgb = mix(mix(uGround, uCloud');
    expect(shader.fragmentShader).toContain('uVein');
    expect(shader.fragmentShader, '画素より細かい乱れは消す（転がる間のちらつき）').toContain('mix(vn(p), .5, smoothstep(.8, 1.6, cells))');
  });

  it('Given 色つきと無色 / When 地と筋の色を見る / Then 色つきは深い地に淡い筋、無色は白い地に濃い筋', () => {
    const light = (hex: number) => new Color(hex).getHSL({ h: 0, s: 0, l: 0 }).l;
    expect(light(uniform('ruby', 'uGround'))).toBeLessThan(light(BASE.ruby));
    expect(light(uniform('ruby', 'uVein'))).toBeGreaterThan(light(BASE.ruby));
    expect(uniform('clear', 'uGround')).toBe(STONE.marble.ground);
    expect(uniform('clear', 'uVein')).toBe(STONE.marble.vein);
    expect(light(STONE.marble.ground)).toBeGreaterThan(light(STONE.marble.vein));
  });

  it.each(DICE_COLORS)('Given %s / When 材質を作る / Then 金属でなく、稜は平らな面より強く映り込む（並びは [平らな面, 稜]）', (name) => {
    const [flat, edge] = bodies(name, full) as [MeshPhysicalMaterial, MeshPhysicalMaterial];
    expect(flat.metalness).toBe(0);
    expect(edge.envMapIntensity).toBe(STONE.edgeEnv);
    expect(edge.envMapIntensity).toBeGreaterThan(flat.envMapIntensity);
  });

  it('Given 金属と石 / When プログラムの鍵を見る / Then 別（式が違うので使い回さない）', () => {
    expect(bodies('ruby', full)[0].customProgramCacheKey()).not.toBe(bodies('ruby')[0].customProgramCacheKey());
  });

  it('Given 軽い表示 / When 材質を作る / Then 模様を描かず、軽い表示の色の材質で代える', () => {
    const material = bodies('clear', lite)[0] as MeshStandardMaterial;
    expect(material).not.toBeInstanceOf(MeshPhysicalMaterial);
    expect(material.color.getHex()).toBe(STONE.marble.lite);
    expect(compiled(material).fragmentShader).toBe(ShaderLib.physical.fragmentShader);
  });

  it('Given 緑の石 / When 軽い表示の色を見る / Then 模様の地より明るい（筋が無いぶん、緑の盤に沈まないように）', () => {
    const light = (hex: number) => new Color(hex).getHSL({ h: 0, s: 0, l: 0 }).l;
    const flat = bodies('emerald', lite)[0] as MeshStandardMaterial;
    expect(light(flat.color.getHex())).toBeGreaterThan(light(uniform('emerald', 'uCloud')));
  });
});

describe('木の材質', () => {
  const full = settingsOf({ material: 'wood', lite: false });
  const lite = settingsOf({ material: 'wood', lite: true });
  const light = (hex: number) => new Color(hex).getHSL({ h: 0, s: 0, l: 0 }).l;
  const uniform = (name: DiceColor, key: string) => (compiled(bodies(name, full)[0]).uniforms[key]?.value as Color).getHex();

  it('Given three の物理材質の元 / When 差し込む / Then 年輪と繊維を、立体の中の位置から描く', () => {
    const shader = compiled(bodies('ruby', full)[0]);
    expect(shader.vertexShader).toContain('vSolid = position;');
    expect(shader.fragmentShader).toContain('diffuseColor.rgb = mix(uGround, uRing');
    expect(shader.fragmentShader, '年輪').toContain('fract(r)');
    expect(shader.fragmentShader, '導管').toContain('mix(diffuseColor.rgb, uPore, .45');
    expect(shader.fragmentShader).toContain('roughnessFactor += .16 * (grain(');
    expect(shader.fragmentShader, '画素より細かい木目は消す（転がる間のちらつき）').toContain('mix(vn(q), .5, smoothstep(.8, 1.6, max(d.x, max(d.y, d.z))))');
  });

  it.each(DICE_COLORS)('Given %s / When 地・年輪・導管の色を見る / Then この順に暗い', (name) => {
    expect(light(uniform(name, 'uRing'))).toBeLessThan(light(uniform(name, 'uGround')));
    expect(light(uniform(name, 'uPore'))).toBeLessThan(light(uniform(name, 'uRing')));
  });

  it.each(DICE_COLORS)('Given %s / When 材質を作る / Then 金属でなく艶を抑え、稜は平らな面より強く映り込む（並びは [平らな面, 稜]）', (name) => {
    const [flat, edge] = bodies(name, full) as [MeshPhysicalMaterial, MeshPhysicalMaterial];
    expect(flat.metalness).toBe(0);
    expect(flat.clearcoat).toBe(0);
    expect(edge.envMapIntensity).toBe(WOOD.edgeEnv);
    expect(edge.envMapIntensity).toBeGreaterThan(flat.envMapIntensity);
  });

  it('Given 金属・石・木 / When プログラムの鍵を見る / Then どれも別（式が違うので使い回さない）', () => {
    const keys = [bodies('ruby'), bodies('ruby', settingsOf({ material: 'stone', lite: false })), bodies('ruby', full)].map(([flat]) => flat.customProgramCacheKey());
    expect(new Set(keys).size).toBe(3);
  });

  it('Given 軽い表示 / When 材質を作る / Then 模様を描かず、軽い表示の色の材質で代える', () => {
    const material = bodies('clear', lite)[0] as MeshStandardMaterial;
    expect(material).not.toBeInstanceOf(MeshPhysicalMaterial);
    expect(material.color.getHex()).toBe(WOOD.plain.lite);
    expect(compiled(material).fragmentShader).toBe(ShaderLib.physical.fragmentShader);
  });

  it.each(DICE_COLORS)('Given %s / When 軽い表示の色を見る / Then その色の木の地より暗く、年輪より明るい', (name) => {
    const flat = light((bodies(name, lite)[0] as MeshStandardMaterial).color.getHex());
    expect(flat).toBeLessThan(light(uniform(name, 'uGround')));
    expect(flat).toBeGreaterThan(light(uniform(name, 'uRing')));
  });
});

describe('骨の材質', () => {
  const full = settingsOf({ material: 'bone', lite: false });
  const lite = settingsOf({ material: 'bone', lite: true });
  const light = (hex: number) => new Color(hex).getHSL({ h: 0, s: 0, l: 0 }).l;
  const uniform = (name: DiceColor, key: string) => (compiled(bodies(name, full)[0]).uniforms[key]?.value as Color).getHex();

  it('Given three の物理材質の元 / When 差し込む / Then 地のむら・縦の筋・細い溝を、立体の中の位置から描く', () => {
    const shader = compiled(bodies('ruby', full)[0]);
    expect(shader.vertexShader).toContain('vSolid = position;');
    expect(shader.fragmentShader).toContain('diffuseColor.rgb = mix(uGround, uAged');
    expect(shader.fragmentShader, '溝').toContain('mix(diffuseColor.rgb, uCrack,');
    expect(shader.fragmentShader).toContain('roughnessFactor += .10 * (grain(');
    expect(shader.fragmentShader, '画素より細かい筋は消す（転がる間のちらつき）').toContain('mix(vn(q), .5, smoothstep(.8, 1.6, max(d.x, max(d.y, d.z))))');
  });

  it.each(DICE_COLORS)('Given %s / When 地・古びた所・溝の色を見る / Then この順に暗く、地は暗い字の載る明るさ', (name) => {
    expect(light(uniform(name, 'uAged'))).toBeLessThan(light(uniform(name, 'uGround')));
    expect(light(uniform(name, 'uCrack'))).toBeLessThan(light(uniform(name, 'uAged')));
    expect(light(uniform(name, 'uGround')), '地ごと染めた骨は、元のダイスの色より明るい').toBeGreaterThan(light(BASE[name]));
  });

  it.each(DICE_COLORS)('Given %s / When 材質を作る / Then 金属でなく、稜は平らな面より強く映り込む（並びは [平らな面, 稜]）', (name) => {
    const [flat, edge] = bodies(name, full) as [MeshPhysicalMaterial, MeshPhysicalMaterial];
    expect(flat.metalness).toBe(0);
    expect(edge.envMapIntensity).toBe(BONE.edgeEnv);
    expect(edge.envMapIntensity).toBeGreaterThan(flat.envMapIntensity);
  });

  it('Given 模様を描く 4 つの材質 / When プログラムの鍵を見る / Then どれも別（式が違うので使い回さない）', () => {
    const keys = (['metal', 'stone', 'wood', 'bone'] as const).map((material) => bodies('ruby', settingsOf({ material, lite: false }))[0].customProgramCacheKey());
    expect(new Set(keys).size).toBe(4);
  });

  it.each(DICE_COLORS)('Given %s / When 軽い表示の材質を作る / Then 模様を描かず、地と古びた所の間の色で代える', (name) => {
    const material = bodies(name, lite)[0] as MeshStandardMaterial;
    expect(material).not.toBeInstanceOf(MeshPhysicalMaterial);
    expect(compiled(material).fragmentShader).toBe(ShaderLib.physical.fragmentShader);
    expect(light(material.color.getHex())).toBeLessThan(light(uniform(name, 'uGround')));
    expect(light(material.color.getHex())).toBeGreaterThan(light(uniform(name, 'uAged')));
  });
});

describe('模様を描く材質の 6 色', () => {
  it.each(['metal', 'stone', 'wood', 'bone'] as const)('Given %s の 6 色 / When 通常の表示の地の色を見る / Then どれも別の色', (material) => {
    const full = settingsOf({ material, lite: false });
    expect(new Set(DICE_COLORS.map((name) => (compiled(bodies(name, full)[0]).uniforms['uGround']?.value as Color).getHex())).size).toBe(DICE_COLORS.length);
  });

  it.each(['metal', 'stone', 'wood', 'bone'] as const)('Given %s の 6 色 / When 軽い表示の色を見る / Then どれも別の色', (material) => {
    const plain = settingsOf({ material, lite: true });
    expect(new Set(DICE_COLORS.map((name) => (bodies(name, plain)[0] as MeshStandardMaterial).color.getHex())).size).toBe(DICE_COLORS.length);
  });
});
