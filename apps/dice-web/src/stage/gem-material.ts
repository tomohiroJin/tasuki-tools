/**
 * 宝石の材質（#913・ADR 0039 の追記の決め 1）。three の部品を組むだけで、WebGL の文脈も DOM も作らない。
 *
 * 面から中へ屈折した光を、ダイスの形（凸多面体）の面の内側で数回はね返して追い、出て行く先の明るさを足す。
 * 面の内側は、中心から放射状に並ぶカット面に見立てて法線を傾ける。だから平らな面にも細かいきらめきが出る。
 * 向こう側（盤）は写さないので、クリスタルの透過の描画（画面をもう 1 度描く）は使わない。色は、中を通った長さだけ吸われて乗る。
 *
 * 式は three の物理材質の元へ差し込む（`onBeforeCompile`）。目印の字が three の側で変わると黙って効かなくなるので、
 * `tests/stage-gem-material.test.ts` が本物の元で確かめる。
 */
import type { DiceColor } from '@tasuki/dice-core';
import { Color, MeshPhysicalMaterial, MeshStandardMaterial, Vector3, Vector4, type Material, type Texture } from 'three';
import type { RenderSettings } from './quality-settings';
import { convexShape, type ShapeKind } from './shapes';
import { GEM } from './stage-params';
import { dot, type Vec3 } from './vec3';

export interface GemInput {
  readonly settings: RenderSettings;
  readonly kind: ShapeKind;
  readonly name: DiceColor;
  readonly color: number;
  readonly envMap: Texture | null;
}

/** 面の数の上限（D20）。シェーダーの配列の長さ */
const MAX_PLANES = 20;

const VERTEX_HEAD = /* glsl */ `
varying vec3 vSolid; varying vec3 vCam; varying vec3 vNObj; varying mat3 vRot;`;
const VERTEX_BODY = /* glsl */ `
vSolid = position; vNObj = normal; vRot = mat3(modelMatrix); vCam = (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz;`;

const FRAGMENT_HEAD = /* glsl */ `
varying vec3 vSolid; varying vec3 vCam; varying vec3 vNObj; varying mat3 vRot;
uniform vec4 uPlanes[${MAX_PLANES}]; uniform int uCount; uniform vec3 uAbsorb; uniform float uGain;
float lamp(vec3 d, vec3 l, float a, float b) { return smoothstep(a, b, dot(d, normalize(l))); }
// 光が出て行く先の明るさ（上ほど明るい部屋と、5 つの灯り）
vec3 studio(vec3 d) {
  float up = d.y * .5 + .5;
  vec3 c = vec3(.10 + .55 * up * up);
  c += 3.2 * lamp(d, vec3(.1, 1., .25), .90, .95) + 2.6 * lamp(d, vec3(-.8, .6, .3), .93, .96)
     + 2.4 * lamp(d, vec3(.8, .5, -.4), .93, .96) + 1.8 * lamp(d, vec3(.2, .5, .9), .94, .97) + 1.6 * lamp(d, vec3(-.3, .4, -.9), .94, .97);
  return c;
}
vec3 gem() {
  vec3 n0 = normalize(vNObj), ro = vSolid, rd = refract(normalize(vSolid - vCam), n0, 1. / ${GEM.ior});
  vec3 col = vec3(0.); float w = 1., len = 0.;
  for (int b = 0; b < ${GEM.bounces}; b++) {
    // 次に当たる面
    float t = 1e3; vec3 n = n0; float dist = 0.;
    for (int i = 0; i < ${MAX_PLANES}; i++) {
      if (i >= uCount) break;
      float k = dot(uPlanes[i].xyz, rd);
      if (k < 1e-4) continue;
      float s = (uPlanes[i].w - dot(uPlanes[i].xyz, ro)) / k;
      if (s < t) { t = s; n = uPlanes[i].xyz; dist = uPlanes[i].w; }
    }
    t = max(t, 0.); ro += rd * t; len += t;
    // 当たった所のカット面（中心は平ら・外へ 2 段の輪を 8 つに割る）の法線
    vec3 u = normalize(abs(n.y) < .9 ? cross(n, vec3(0, 1, 0)) : cross(n, vec3(1, 0, 0))), v = cross(n, u);
    vec3 q = ro - n * dist; float rad = length(q);
    float ring = rad < .2 ? 0. : (rad < .4 ? 1. : 2.);
    vec3 nn = n;
    // 中心では角度を求めない（atan(0, 0) は GLSL で未定義。非数を返す GPU があると画素が抜ける）
    if (ring > .5) {
      float a = (floor((atan(dot(q, v), dot(q, u)) / 6.28318 + .5 * mod(ring, 2.) / 8.) * 8.) + .5) / 8. * 6.28318;
      nn = normalize(n + (.20 + .16 * ring) * (cos(a) * u + sin(a) * v));
    }
    // 外へ出る分を足し、残りをはね返す
    vec3 o = refract(rd, -nn, ${GEM.ior});
    float f = 1.;
    if (dot(o, o) > .01) {
      float c0 = 1. - abs(dot(o, nn));
      f = .075 + .925 * c0 * c0 * c0 * c0 * c0;
      col += w * (1. - f) * studio(vRot * o) * exp(-uAbsorb * len);
    }
    w *= f;
    if (w < .03) break;
    rd = reflect(rd, nn);
    if (dot(rd, n) > -.02) rd = normalize(reflect(rd, n) - .05 * n);
  }
  return (col + w * .35 * exp(-uAbsorb * len)) * uGain;
}
`;

/** 形の面を、法線と原点からの距離で並べる。空きは、どの光も当たらない（向きの無い）面で埋める */
function planesOf(kind: ShapeKind): Vector4[] {
  const { vertices, faces, faceNormals } = convexShape(kind);
  return Array.from({ length: MAX_PLANES }, (_, i) => {
    const n = faceNormals[i];
    const face = faces[i];
    if (n === undefined || face === undefined) return new Vector4(0, 0, 0, 1);
    return new Vector4(...n, dot(n, vertices[face[0] as number] as Vec3));
  });
}

/** 宝石の材質。`edge` は稜と角（平らな面より外の映り込みを強くして、輪郭を光らせる） */
export function gemMaterial({ settings, kind, name, color, envMap }: GemInput, edge: boolean): Material {
  if (!settings.transmission) {
    return new MeshStandardMaterial({ color: new Color(color).multiplyScalar(GEM.lite.shade), envMap, envMapIntensity: edge ? GEM.lite.edgeEnv : GEM.lite.flatEnv, roughness: GEM.lite.roughness, metalness: 0 });
  }
  const clear = name === 'clear';
  const tint = new Color(clear ? GEM.clear.color : color);
  const depth = clear ? GEM.clear.absorb : GEM.absorb;
  const absorb = new Vector3(tint.r, tint.g, tint.b).toArray().map((x) => -Math.log(Math.max(0.012, x)) * depth) as [number, number, number];
  // 地の色は黒（光は全部、下の式が足す）。外の面の映り込みだけを物理材質に任せる
  const material = new MeshPhysicalMaterial({ color: 0x000000, metalness: 0, roughness: GEM.roughness, envMap, envMapIntensity: edge ? GEM.edgeEnv : GEM.flatEnv });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uPlanes: { value: planesOf(kind) },
      uCount: { value: convexShape(kind).faces.length },
      uAbsorb: { value: new Vector3(...absorb) },
      uGain: { value: clear ? GEM.clear.gain : GEM.gain },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>${VERTEX_HEAD}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>${VERTEX_BODY}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${FRAGMENT_HEAD}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gem();');
  };
  // 式は形・色に依らず同じ（違いは uniform だけ）なので、作ったプログラムを使い回す
  material.customProgramCacheKey = () => 'gem';
  return material;
}
