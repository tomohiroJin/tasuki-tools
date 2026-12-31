/**
 * 模様を計算で描く、不透明の材質（#913・ADR 0039 の追記の決め 1・3）。three の部品を組むだけで、WebGL の文脈も DOM も作らない。
 *
 * 模様は画像を使わず、ダイスの立体の中の位置から決める。だから稜をまたいでも切れない。1 個ずつ `seed` で位置をずらし、同じ模様を並べない。
 * 式は three の物理材質の元へ差し込む（`onBeforeCompile`）。目印の字が three の側で変わると黙って効かなくなるので、
 * `tests/stage-solid-material.test.ts` が本物の元で確かめる。
 */
import type { DiceColor } from '@tasuki/dice-core';
import { Color, MeshPhysicalMaterial, MeshStandardMaterial, Vector3, type Material, type Texture } from 'three';
import type { RenderSettings } from './quality-settings';
import { METAL } from './stage-params';

export interface SolidInput {
  readonly settings: RenderSettings;
  readonly name: DiceColor;
  readonly color: number;
  readonly seed: number;
  readonly envMap: Texture | null;
}

/** 立体の中の位置から決まる、なめらかな乱れ（0〜1） */
const NOISE = /* glsl */ `
varying vec3 vSolid; uniform vec3 uSeed; uniform vec3 uGround;
float h31(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float vn(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1, 0, 0)), f.x), mix(h31(i + vec3(0, 1, 0)), h31(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h31(i + vec3(0, 0, 1)), h31(i + vec3(1, 0, 1)), f.x), mix(h31(i + vec3(0, 1, 1)), h31(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
`;

/**
 * 磨き筋の素。`brushAxis` の向きにだけ細かく（`fine` 倍）、ほかの向きにはゆっくり（`slow` 倍）変わる乱れ。
 * 画素より細かい筋は、画素ごとの粒になって転がる間にちらつく。1 画素に入る乱れのマスが増えるほど、平均の 0.5 へ寄せて消す
 */
const METAL_BRUSH = /* glsl */ `
float brushed(vec3 p, float slow, float fine) {
  const vec3 axis = vec3(${METAL.brushAxis.map((x) => x.toFixed(3)).join(', ')});
  float along = dot(p, axis);
  return mix(vn(p * slow + axis * along * (fine - slow)), .5, smoothstep(.8, 1.6, fwidth(along) * fine));
}
`;

/** 金属: 大きなむら（周りの映り込みの代わり）と、細い磨き筋 */
const METAL_COLOR = /* glsl */ `
{
  vec3 p = vSolid + uSeed;
  float band = smoothstep(.2, .8, vn(vec3(p.x * 1.1 + p.y * .9, p.z * 1.3, p.y) * 1.25));
  float brush = brushed(p, 3., 38.) * .6 + brushed(p, 5., 80.) * .4;
  diffuseColor.rgb = uGround * mix(${METAL.bandDark}, 1.08, band) * (.62 + .76 * brush);
}`;
const METAL_ROUGH = /* glsl */ `
roughnessFactor += .10 * (brushed(vSolid + uSeed, 3., 38.) - .5);`;

/** 金属の地の色。無色は銀、ほかはダイスの色 */
const metalGround = (name: DiceColor, color: number): Color => new Color(name === 'clear' ? METAL.silver : color);

/** 金属の材質。`edge` は稜と角（映り込みを強くして、輪郭を光らせる） */
export function metalMaterial({ settings, name, color, seed, envMap }: SolidInput, edge: boolean): Material {
  const ground = metalGround(name, color);
  const envMapIntensity = edge ? METAL.edgeEnv : METAL.flatEnv[name];
  if (!settings.transmission) return new MeshStandardMaterial({ color: ground, envMap, envMapIntensity, metalness: 1, roughness: METAL.roughness });
  const material = new MeshPhysicalMaterial({ envMap, envMapIntensity, metalness: 1, roughness: METAL.roughness });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uSeed: { value: new Vector3(seed * 3.7, seed * 1.9, seed * 5.3) }, uGround: { value: ground } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSolid;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSolid = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${NOISE}${METAL_BRUSH}`)
      .replace('#include <color_fragment>', `#include <color_fragment>${METAL_COLOR}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>${METAL_ROUGH}`);
  };
  // 式は色・ダイスに依らず同じ（違いは uniform だけ）なので、作ったプログラムを使い回す
  material.customProgramCacheKey = () => 'metal';
  return material;
}
