/**
 * 面の数字の貼り先（#725 3D の Task 6）。three の形（`BufferGeometry`）だけを読む純粋判断。
 *
 * 数字は、1 つのダイスにつき 1 枚の「面の格子」（アトラス）の canvas に面ごとに描く。面 i は格子の i 番目のマス
 * （左上から右へ・下へ）。ここは、どの面のどの点が、マスのどこに当たるか（`faceCells`）と、形の UV（`addFaceUv`）を決める。
 *
 * - 面の枠: 面の頂点の重心を原点に、最初の辺（頂点 0 → 1）を右、面の法線との外積を上とする（外から見て鏡像にならない）
 * - マスの座標は canvas の向き（x が右・y が下、0〜1）。UV は canvas の上下を逆にして付ける（`CanvasTexture` の `flipY`）
 * - 平らな面（group 0）の頂点は `roundedGeometry` が面ごとに並べた順（面の頂点の並びの先頭から扇）。稜と角（group 1）は UV を持たない（0）
 */
import type { BufferGeometry } from 'three';
import { Float32BufferAttribute } from 'three';
import { convexShape, type ShapeKind } from './shapes';
import { add, cross, dot, len, normalize, scale, sub, type Vec3 } from './vec3';

/** マスの中の座標（x が右・y が下。0〜1） */
export type CellPoint = readonly [number, number];

export interface FaceCell {
  /** 面の頂点のマスの中の位置（`convexShape(kind).faces[i]` と同じ並び） */
  readonly polygon: readonly CellPoint[];
  /** 面の頂点の番号（D4 は、その頂点の数字を角に描く） */
  readonly vertexIds: readonly number[];
  /** 面の中心（重心） */
  readonly center: CellPoint;
  /** 中心から辺までの最短の距離（マスの 1 辺を 1 とする）。数字の大きさの基準（内接円） */
  readonly inradius: number;
}

/** マスのうち、面の外接円が占める半径（マスの 1 辺を 1 として。縁に余白を残す） */
const OUTER_RADIUS = 0.46;

/** 面の数の格子（列 × 行）。ほぼ正方形 */
export function atlasGrid(count: number): { readonly cols: number; readonly rows: number } {
  const cols = Math.max(1, Math.ceil(Math.sqrt(count)));
  return { cols, rows: Math.max(1, Math.ceil(count / cols)) };
}

interface FaceFrame {
  readonly origin: Vec3;
  readonly right: Vec3;
  readonly up: Vec3;
  /** 3D の長さ → マスの長さ */
  readonly unit: number;
}

function frameOf(kind: ShapeKind, faceIndex: number): FaceFrame {
  const { vertices, faces, faceNormals } = convexShape(kind);
  const face = faces[faceIndex] as readonly number[];
  const normal = faceNormals[faceIndex] as Vec3;
  const points = face.map((k) => vertices[k] as Vec3);
  const origin = scale(
    points.reduce<Vec3>((acc, p) => add(acc, p), [0, 0, 0]),
    1 / points.length,
  );
  const right = normalize(sub(points[1] as Vec3, points[0] as Vec3));
  const up = cross(normal, right);
  const radius = Math.max(...points.map((p) => len(sub(p, origin))));
  return { origin, right, up, unit: OUTER_RADIUS / radius };
}

const toCell = (frame: FaceFrame, p: Vec3): CellPoint => {
  const d = sub(p, frame.origin);
  return [0.5 + dot(d, frame.right) * frame.unit, 0.5 - dot(d, frame.up) * frame.unit];
};

const CELLS = new Map<ShapeKind, readonly FaceCell[]>();

/** 面ごとの、マスの中の頂点の位置と中心・内接円。形ごとに 1 度だけ計算する */
export function faceCells(kind: ShapeKind): readonly FaceCell[] {
  const cached = CELLS.get(kind);
  if (cached !== undefined) return cached;
  const { vertices, faces } = convexShape(kind);
  const cells = faces.map((face, i): FaceCell => {
    const frame = frameOf(kind, i);
    const polygon = face.map((k) => toCell(frame, vertices[k] as Vec3));
    const center: CellPoint = [0.5, 0.5];
    const inradius = Math.min(
      ...polygon.map((a, k) => {
        const b = polygon[(k + 1) % polygon.length] as CellPoint;
        const ex = b[0] - a[0];
        const ey = b[1] - a[1];
        return Math.abs(ex * (center[1] - a[1]) - ey * (center[0] - a[0])) / Math.hypot(ex, ey);
      }),
    );
    return { polygon, vertexIds: face, center, inradius };
  });
  CELLS.set(kind, cells);
  return cells;
}

/**
 * `roundedGeometry` の形へ、面の数字の UV を足す。平らな面（group 0）の頂点は面ごとに、面の頂点の並びの先頭から扇で
 * `(頂点の数 - 2) × 3` 個ずつ並ぶ。その点を面の枠へ写して、面のマスの UV にする。稜と角（group 1）は (0, 0)。
 */
export function addFaceUv(geometry: BufferGeometry, kind: ShapeKind): void {
  const { faces } = convexShape(kind);
  const position = geometry.getAttribute('position');
  const grid = atlasGrid(faces.length);
  const uv = new Float32Array(position.count * 2);
  const flatCount = geometry.groups[0]?.count ?? 0;
  let cursor = 0;
  faces.forEach((face, i) => {
    const frame = frameOf(kind, i);
    const column = i % grid.cols;
    const row = Math.floor(i / grid.cols);
    const count = (face.length - 2) * 3;
    for (let k = 0; k < count && cursor < flatCount; k++, cursor++) {
      const p: Vec3 = [position.getX(cursor), position.getY(cursor), position.getZ(cursor)];
      const [x, y] = toCell(frame, p);
      uv[cursor * 2] = (column + x) / grid.cols;
      uv[cursor * 2 + 1] = 1 - (row + y) / grid.rows;
    }
  });
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
}
