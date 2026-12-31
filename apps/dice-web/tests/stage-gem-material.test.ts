/**
 * 宝石の材質（#913）。文字列のシェーダーへの差し込みと、面の式を見る（絵は実画面で確かめる）。
 */
import { Color, MeshPhysicalMaterial, MeshStandardMaterial, ShaderLib, type Vector4 } from 'three';
import { describe, expect, it } from 'vitest';
import { lookOf } from '../src/stage/die-looks';
import { gemMaterial } from '../src/stage/gem-material';
import { settingsOf } from '../src/stage/quality-settings';
import { convexShape, type ShapeKind } from '../src/stage/shapes';
import { GEM } from '../src/stage/stage-params';
import { dot } from '../src/stage/vec3';

const FULL = settingsOf({ material: 'gem', lite: false });
const LITE = settingsOf({ material: 'gem', lite: true });
const RUBY = { name: 'ruby', color: 0xe0405a } as const;

/** three の本物の元に、材質の差し込みを当てる */
function compiled(kind: ShapeKind, die: { readonly name: 'ruby' | 'clear'; readonly color: number } = RUBY) {
  const material = gemMaterial({ settings: FULL, kind, ...die, envMap: null }, false);
  const { vertexShader, fragmentShader } = ShaderLib.physical;
  const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader, fragmentShader };
  material.onBeforeCompile(shader as never, null as never);
  return { material, shader };
}

describe('宝石の材質', () => {
  it('Given three の物理材質の元 / When 差し込む / Then 頂点と画素の両方に入り、光は emissive へ足される（three の版が上がって目印が消えると赤）', () => {
    const { shader } = compiled('d6');
    expect(shader.vertexShader).toContain('vSolid = position;');
    expect(shader.vertexShader).toContain('varying vec3 vSolid;');
    expect(shader.fragmentShader).toContain('vec3 gem()');
    expect(shader.fragmentShader).toContain('totalEmissiveRadiance += gem();');
    expect(shader.vertexShader, '灯りは部屋に置く（ダイスと一緒に回さない）').toContain('vRot = mat3(modelMatrix);');
  });

  it.each(['d4', 'd6', 'd8', 'd10', 'd12', 'd20'] as const)('Given %s / When 面の式を作る / Then 面の数だけあり、どの頂点も全部の面の内側か上にある（光を中で追える）', (kind) => {
    const { shader } = compiled(kind);
    const { vertices, faces } = convexShape(kind);
    expect(shader.uniforms['uCount']?.value).toBe(faces.length);
    const planes = shader.uniforms['uPlanes']?.value as Vector4[];
    expect(planes, 'シェーダーの配列の長さと同じ').toHaveLength(20);
    planes.slice(0, faces.length).forEach((p, i) => {
      const gaps = vertices.map((v) => p.w - dot([p.x, p.y, p.z], v));
      expect(Math.min(...gaps), `面 ${i} の外に頂点が無い`).toBeGreaterThan(-1e-6);
      expect(gaps.filter((gap) => gap < 1e-6).length, `面 ${i} に頂点が乗る`).toBe(faces[i]?.length);
    });
  });

  it('Given 赤と無色 / When 色の吸い方を見る / Then 赤は緑と青を強く吸い、無色はどれもほとんど吸わない', () => {
    const [r, g, b] = (compiled('d6').shader.uniforms['uAbsorb']?.value as { toArray(): number[] }).toArray() as [number, number, number];
    expect(g).toBeGreaterThan(r * 3);
    expect(b).toBeGreaterThan(r * 3);
    const clear = (compiled('d6', { name: 'clear', color: 0xbcc7c0 }).shader.uniforms['uAbsorb']?.value as { toArray(): number[] }).toArray();
    expect(Math.max(...clear)).toBeLessThan(0.5);
  });

  it('Given 赤と無色 / When 明るさを見る / Then どちらも光り、無色は白い数字が埋もれないよう赤より暗い', () => {
    const ruby = compiled('d6').shader.uniforms['uGain']?.value as number;
    const clear = compiled('d6', { name: 'clear', color: 0xbcc7c0 }).shader.uniforms['uGain']?.value as number;
    expect(clear).toBeGreaterThan(0);
    expect(ruby).toBeGreaterThan(clear);
  });

  it('Given 材質の表の宝石 / When ダイス 1 個の材質を作る / Then 並びは [平らな面, 稜]（逆だと数字の載る面に強く映り込む）', () => {
    const [flat, edge] = lookOf(FULL).body({ settings: FULL, kind: 'd6', ...RUBY, seed: 1, map: null, envMap: null }) as [MeshPhysicalMaterial, MeshPhysicalMaterial];
    expect(flat.envMapIntensity).toBe(GEM.flatEnv);
    expect(edge.envMapIntensity).toBe(GEM.edgeEnv);
  });

  it('Given 平らな面と稜 / When 映り込みを見る / Then 稜のほうが強い', () => {
    const input = { settings: FULL, kind: 'd6', ...RUBY, envMap: null } as const;
    const flat = gemMaterial(input, false) as MeshPhysicalMaterial;
    const edge = gemMaterial(input, true) as MeshPhysicalMaterial;
    expect(flat).toBeInstanceOf(MeshPhysicalMaterial);
    expect(flat.transmission, '透過の描画は使わない').toBe(0);
    expect(edge.envMapIntensity).toBeGreaterThan(flat.envMapIntensity);
  });

  it('Given 軽い表示 / When 材質を作る / Then 光を追わず、ダイスの色を深くした、つやのある材質で代える', () => {
    const material = gemMaterial({ settings: LITE, kind: 'd6', ...RUBY, envMap: null }, false) as MeshStandardMaterial;
    expect(material).not.toBeInstanceOf(MeshPhysicalMaterial);
    const base = new Color(0xe0405a);
    const shade = material.color.r / base.r;
    expect(shade, '地が深い（白い数字が読める）').toBeLessThanOrEqual(0.5);
    expect(material.color.g / base.g, '色合いは同じ').toBeCloseTo(shade, 5);
    expect(material.color.b / base.b).toBeCloseTo(shade, 5);
    const { vertexShader, fragmentShader } = ShaderLib.standard;
    const shader = { uniforms: {}, vertexShader, fragmentShader };
    material.onBeforeCompile(shader as never, null as never);
    expect(shader.fragmentShader).toBe(fragmentShader);
  });
});
