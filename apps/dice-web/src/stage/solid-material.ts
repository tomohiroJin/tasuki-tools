/**
 * 模様を計算で描く、不透明の材質（#913・ADR 0039 の追記の決め 1・3）。three の部品を組むだけで、WebGL の文脈も DOM も作らない。
 *
 * 模様は画像を使わず、ダイスの立体の中の位置から決める。だから稜をまたいでも切れない。1 個ずつ `seed` で位置をずらし、同じ模様を並べない。
 * 式は three の物理材質の元へ差し込む（`onBeforeCompile`）。目印の字が three の側で変わると黙って効かなくなるので、
 * `tests/stage-solid-material.test.ts` が本物の元で確かめる。
 */
import type { DiceColor } from '@tasuki/dice-core';
import { Color, MeshPhysicalMaterial, MeshStandardMaterial, Vector3, type Material, type MeshPhysicalMaterialParameters, type Texture } from 'three';
import type { RenderSettings } from './quality-settings';
import { mixColor } from './stage-colors';
import { BONE, METAL, STONE, WOOD } from './stage-params';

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

/** 1 つの材質の、差し込む式と値 */
interface Pattern {
  /** 式の名前。同じ名前の材質は、作ったプログラムを使い回す（違いは uniform だけにする） */
  readonly key: string;
  /** 式が使う関数と uniform の宣言 */
  readonly head: string;
  /** 地の色（`diffuseColor.rgb`）を決める式 */
  readonly color: string;
  /** ざらつき（`roughnessFactor`）を揺らす式 */
  readonly rough: string;
  readonly colors: Readonly<Record<string, Color>>;
}

/** 物理材質に、模様の式を差し込む */
function patterned(parameters: MeshPhysicalMaterialParameters, seed: number, pattern: Pattern): Material {
  const material = new MeshPhysicalMaterial(parameters);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uSeed: { value: new Vector3(seed * 3.7, seed * 1.9, seed * 5.3) } });
    for (const [name, value] of Object.entries(pattern.colors)) shader.uniforms[name] = { value };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSolid;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSolid = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${NOISE}${pattern.head}`)
      .replace('#include <color_fragment>', `#include <color_fragment>${pattern.color}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>${pattern.rough}`);
  };
  material.customProgramCacheKey = () => pattern.key;
  return material;
}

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
  return patterned({ envMap, envMapIntensity, metalness: 1, roughness: METAL.roughness }, seed, { key: 'metal', head: METAL_BRUSH, color: METAL_COLOR, rough: METAL_ROUGH, colors: { uGround: ground } });
}

/** 粗い乱れに、細かい乱れを重ねたもの（0〜1 弱）。画素より細かい段は、平均へ寄せて消す（転がる間のちらつき） */
const FBM = /* glsl */ `
float fbm(vec3 p) {
  vec3 d = fwidth(p); float cells = max(d.x, max(d.y, d.z)), a = .5, s = 0.;
  for (int i = 0; i < 4; i++) { s += a * mix(vn(p), .5, smoothstep(.8, 1.6, cells)); p = p * 2.03 + 7.1; cells *= 2.03; a *= .5; }
  return s;
}
`;

const STONE_HEAD = /* glsl */ `${FBM}
uniform vec3 uCloud; uniform vec3 uVein;
// 乱れが中ほどの値になる所だけを、細い筋として取り出す
float vein(vec3 p, float sharp) { return pow(max(0., 1. - abs(2. * fbm(p) - .94)), sharp); }
`;

/** 石: 位置を乱れでゆがめてから、2 色の地のむらと、太い筋・細い筋を描く */
const STONE_COLOR = /* glsl */ `
{
  vec3 p = vSolid + uSeed;
  vec3 w = p * 1.5 + 1.9 * vec3(fbm(p * 1.4), fbm(p * 1.4 + 5.2), fbm(p * 1.4 + 9.7));
  float veins = clamp(vein(w * 1.15 + 3., 20.) * .55 + vein(w * 2.3 + 11., 22.) * .14, 0., .62);
  diffuseColor.rgb = mix(mix(uGround, uCloud, smoothstep(.25, .75, fbm(w))), uVein, veins);
}`;

/** 石の地の 2 色と筋の色、軽い表示の色。無色は白い大理石、ほかはダイスの色を深くした石 */
function stoneColors(name: DiceColor, color: number): { readonly ground: number; readonly cloud: number; readonly vein: number; readonly lite: number } {
  if (name === 'clear') return STONE.marble;
  return { ground: mixColor(color, STONE.dark, STONE.ground), cloud: mixColor(color, STONE.dark, STONE.cloud), vein: mixColor(color, 0xffffff, STONE.vein), lite: mixColor(color, STONE.dark, STONE.lite) };
}

/** 石の材質。`edge` は稜と角（映り込みを強くして、磨いた艶を出す） */
export function stoneMaterial({ settings, name, color, seed, envMap }: SolidInput, edge: boolean): Material {
  const { ground, cloud, vein, lite } = stoneColors(name, color);
  const envMapIntensity = edge ? STONE.edgeEnv : name === 'clear' ? STONE.flatEnv.marble : STONE.flatEnv.colored;
  if (!settings.transmission) return new MeshStandardMaterial({ color: lite, envMap, envMapIntensity, metalness: 0, roughness: STONE.surface.roughness });
  return patterned({ envMap, envMapIntensity, metalness: 0, ...STONE.surface }, seed, {
    key: 'stone',
    head: STONE_HEAD,
    color: STONE_COLOR,
    rough: '',
    colors: { uGround: new Color(ground), uCloud: new Color(cloud), uVein: new Color(vein) },
  });
}

const GRAIN = /* glsl */ `
// 向きごとに細かさの違う乱れ。画素より細かい所は、平均へ寄せて消す
float grain(vec3 q) { vec3 d = fwidth(q); return mix(vn(q), .5, smoothstep(.8, 1.6, max(d.x, max(d.y, d.z)))); }
`;

const WOOD_HEAD = /* glsl */ `${FBM}${GRAIN}
uniform vec3 uRing; uniform vec3 uPore;
`;

/** 木: y 軸に沿って育った木から切り出した形。軸からの距離で年輪を、軸に沿って長い乱れで繊維と導管を描く */
const WOOD_COLOR = /* glsl */ `
{
  vec3 p = vSolid + uSeed;
  vec3 q = p + .16 * vec3(fbm(p * 1.3), 0., fbm(p * 1.3 + 4.));
  float r = length(q.xz - vec2(1.7, .9)) * 5.2 + .9 * fbm(p * vec3(2., .5, 2.));
  float ring = smoothstep(0., .72, fract(r)) * (1. - smoothstep(.86, 1., fract(r)));
  diffuseColor.rgb = mix(uGround, uRing, ring * .8) * (.88 + .24 * grain(p * vec3(46., 2.6, 46.)));
  diffuseColor.rgb = mix(diffuseColor.rgb, uPore, .45 * smoothstep(.72, .92, grain(p * vec3(60., 5., 60.) + 13.)));
}`;
const WOOD_ROUGH = /* glsl */ `
roughnessFactor += .16 * (grain((vSolid + uSeed) * vec3(46., 2.6, 46.)) - .5);`;

/** 素の木の色を、ダイスの色で染めて暗くする */
const stained = (color: number, { wood, tint, dark }: { readonly wood: number; readonly tint: number; readonly dark: number }): number =>
  mixColor(mixColor(wood, color, tint), WOOD.shade, dark);

/** 木の地・年輪・導管の色と、軽い表示の色。無色は染めない木 */
function woodColors(name: DiceColor, color: number): { readonly ground: number; readonly ring: number; readonly pore: number; readonly lite: number } {
  if (name === 'clear') return WOOD.plain;
  const [ground, ring] = [stained(color, WOOD.ground), stained(color, WOOD.ring)];
  return { ground, ring, pore: mixColor(ring, WOOD.shade, WOOD.pore), lite: mixColor(ground, WOOD.shade, WOOD.lite) };
}

/** 木の材質。`edge` は稜と角（すれて艶の出た縁） */
export function woodMaterial({ settings, name, color, seed, envMap }: SolidInput, edge: boolean): Material {
  const { ground, ring, pore, lite } = woodColors(name, color);
  const surface = { envMap, envMapIntensity: edge ? WOOD.edgeEnv : WOOD.flatEnv, metalness: 0, roughness: WOOD.roughness };
  if (!settings.transmission) return new MeshStandardMaterial({ color: lite, ...surface });
  return patterned(surface, seed, {
    key: 'wood',
    head: WOOD_HEAD,
    color: WOOD_COLOR,
    rough: WOOD_ROUGH,
    colors: { uGround: new Color(ground), uRing: new Color(ring), uPore: new Color(pore) },
  });
}

const BONE_HEAD = /* glsl */ `${FBM}${GRAIN}
uniform vec3 uAged; uniform vec3 uCrack;
`;

/** 骨: y 軸に沿って伸びた骨から切り出した形。大きなむらと、軸に沿って長い筋・細い溝を描く */
const BONE_COLOR = /* glsl */ `
{
  vec3 p = vSolid + uSeed;
  vec3 q = p + .1 * fbm(p * 2.);
  float crack = smoothstep(.80, .95, grain(q * vec3(24., 1.1, 24.) + 21.));
  diffuseColor.rgb = mix(uGround, uAged, smoothstep(.3, .75, fbm(p * 1.6)) * .65 + .25 * grain(q * vec3(34., 1.8, 34.)));
  diffuseColor.rgb = mix(diffuseColor.rgb, uCrack, crack * .42);
}`;
const BONE_ROUGH = /* glsl */ `
roughnessFactor += .10 * (grain((vSolid + uSeed) * vec3(34., 1.8, 34.)) - .5);`;

/** 骨の地・古びた所・溝の色と、軽い表示の色。無色は染めない骨 */
function boneColors(name: DiceColor, color: number): { readonly ground: number; readonly aged: number; readonly crack: number; readonly lite: number } {
  const ground = name === 'clear' ? BONE.raw : mixColor(BONE.raw, color, BONE.tint);
  const aged = mixColor(ground, BONE.aged.color, BONE.aged.amount);
  return { ground, aged, crack: mixColor(ground, BONE.crack.color, BONE.crack.amount), lite: mixColor(ground, aged, BONE.lite) };
}

/** 骨の材質。`edge` は稜と角（すれて艶の出た縁） */
export function boneMaterial({ settings, name, color, seed, envMap }: SolidInput, edge: boolean): Material {
  const { ground, aged, crack, lite } = boneColors(name, color);
  const envMapIntensity = edge ? BONE.edgeEnv : BONE.flatEnv;
  if (!settings.transmission) return new MeshStandardMaterial({ color: lite, envMap, envMapIntensity, metalness: 0, roughness: BONE.surface.roughness });
  return patterned({ envMap, envMapIntensity, metalness: 0, ...BONE.surface }, seed, {
    key: 'bone',
    head: BONE_HEAD,
    color: BONE_COLOR,
    rough: BONE_ROUGH,
    colors: { uGround: new Color(ground), uAged: new Color(aged), uCrack: new Color(crack) },
  });
}
