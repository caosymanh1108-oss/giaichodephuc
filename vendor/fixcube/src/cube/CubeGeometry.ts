/**
 * Pure geometric description of an NxN cube. Independent of rendering.
 *
 * Sticker layout follows the Kociemba facelet convention so the 3x3 solver
 * can consume an NxN state directly:
 *   faces: U=0 R=1 F=2 D=3 L=4 B=5, each N*N stickers, row-major
 *   U: seen from above, B at the top     R: seen from the right, U at the top, F at the left
 *   F: seen from the front, U at top     D: seen from below, F at the top
 *   L: seen from the left, B at left     B: seen from the back, R at the left
 *
 * 3D coordinates: x grows L->R, y grows D->U, z grows B->F.  Internally we use
 * "doubled centered" coordinates X = 2x-(N-1) so every value is an integer.
 */

export type Axis = 0 | 1 | 2; // x, y, z
export type Vec3 = [number, number, number];

export const U = 0, R = 1, F = 2, D = 3, L = 4, B = 5;
export const FACE_NAMES = ['U', 'R', 'F', 'D', 'L', 'B'] as const;
export const FACE_NORMALS: Vec3[] = [
  [0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1],
];

export function faceFromNormal(n: Vec3): number {
  for (let f = 0; f < 6; f++) {
    const m = FACE_NORMALS[f];
    if (m[0] === n[0] && m[1] === n[1] && m[2] === n[2]) return f;
  }
  throw new Error('bad normal ' + n);
}

/** Quarter turn clockwise when looking at the cube from the +axis side. */
export function rotQuarter(axis: Axis, v: Vec3): Vec3 {
  const [x, y, z] = v;
  if (axis === 0) return [x, z, -y];
  if (axis === 1) return [-z, y, x];
  return [y, -x, z];
}

export type Mat3 = number[]; // row-major 3x3 integer matrix

export function matVec(m: Mat3, v: Vec3): Vec3 {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ];
}

function quarterMat(axis: Axis): Mat3 {
  const cols = [rotQuarter(axis, [1, 0, 0]), rotQuarter(axis, [0, 1, 0]), rotQuarter(axis, [0, 0, 1])];
  return [cols[0][0], cols[1][0], cols[2][0], cols[0][1], cols[1][1], cols[2][1], cols[0][2], cols[1][2], cols[2][2]];
}

function matMul(a: Mat3, b: Mat3): Mat3 {
  const r: Mat3 = new Array(9).fill(0);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      for (let k = 0; k < 3; k++) r[i * 3 + j] += a[i * 3 + k] * b[k * 3 + j];
  return r;
}

/** The 24 proper rotations of the cube, identity first. */
export const ROTATIONS: Mat3[] = (() => {
  const id: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const gens = [quarterMat(0), quarterMat(1), quarterMat(2)];
  const out: Mat3[] = [id];
  const seen = new Set([id.join()]);
  for (let i = 0; i < out.length; i++)
    for (const g of gens) {
      const m = matMul(g, out[i]);
      const k = m.join();
      if (!seen.has(k)) { seen.add(k); out.push(m); }
    }
  return out;
})();

export interface Geometry {
  n: number;
  count: number; // 6*N*N
  /** doubled-centered cubie coordinates of each sticker */
  px: Int8Array; py: Int8Array; pz: Int8Array;
  face: Uint8Array; row: Uint8Array; col: Uint8Array;
  /** quarter-turn data: for (axis, layer) the list of stickers in the layer and their destinations */
  layerSrc: Int16Array[]; layerDst: Int16Array[][]; // [axis*N+layer] and [axis*N+layer][turns-1]
  index(face: number, row: number, col: number): number;
  lookup(X: number, Y: number, Z: number, f: number): number;
  /** sticker permutation of each whole-cube rotation: rot[r][i] = destination of sticker i */
  rotPerm: Int16Array[];
}

const cache = new Map<number, Geometry>();

export function coordOf(n: number, f: number, r: number, c: number): Vec3 {
  const M = n - 1;
  let x: number, y: number, z: number;
  switch (f) {
    case U: x = c; y = M; z = r; break;
    case R: x = M; y = M - r; z = M - c; break;
    case F: x = c; y = M - r; z = M; break;
    case D: x = c; y = 0; z = M - r; break;
    case L: x = 0; y = M - r; z = c; break;
    default: x = M - c; y = M - r; z = 0; break;
  }
  return [2 * x - M, 2 * y - M, 2 * z - M];
}

export function getGeometry(n: number): Geometry {
  const hit = cache.get(n);
  if (hit) return hit;
  const count = 6 * n * n;
  const px = new Int8Array(count), py = new Int8Array(count), pz = new Int8Array(count);
  const face = new Uint8Array(count), row = new Uint8Array(count), col = new Uint8Array(count);
  const W = 2 * n + 1;
  const table = new Int16Array(W * W * W * 6).fill(-1);
  const key = (X: number, Y: number, Z: number, f: number) => (((X + n) * W + (Y + n)) * W + (Z + n)) * 6 + f;
  for (let f = 0; f < 6; f++)
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) {
        const i = f * n * n + r * n + c;
        const [X, Y, Z] = coordOf(n, f, r, c);
        px[i] = X; py[i] = Y; pz[i] = Z; face[i] = f; row[i] = r; col[i] = c;
        table[key(X, Y, Z, f)] = i;
      }
  const lookup = (X: number, Y: number, Z: number, f: number) => {
    const v = table[key(X, Y, Z, f)];
    if (v < 0) throw new Error('no sticker at ' + [X, Y, Z, f]);
    return v;
  };
  const mapSticker = (i: number, fn: (v: Vec3) => Vec3) => {
    const p = fn([px[i], py[i], pz[i]]);
    const nv = fn(FACE_NORMALS[face[i]]);
    return lookup(p[0], p[1], p[2], faceFromNormal(nv));
  };

  const layerSrc: Int16Array[] = [];
  const layerDst: Int16Array[][] = [];
  for (let axis = 0 as Axis; axis < 3; axis = (axis + 1) as Axis) {
    for (let layer = 0; layer < n; layer++) {
      const L2 = 2 * layer - (n - 1);
      const src: number[] = [];
      for (let i = 0; i < count; i++) {
        const v = axis === 0 ? px[i] : axis === 1 ? py[i] : pz[i];
        if (v === L2) src.push(i);
      }
      const q1 = src.map((i) => mapSticker(i, (v) => rotQuarter(axis, v)));
      const perm = new Int16Array(count);
      for (let i = 0; i < count; i++) perm[i] = i;
      src.forEach((s, k) => (perm[s] = q1[k]));
      const q2 = src.map((s) => perm[perm[s]]);
      const q3 = src.map((s) => perm[perm[perm[s]]]);
      layerSrc.push(Int16Array.from(src));
      layerDst.push([Int16Array.from(q1), Int16Array.from(q2), Int16Array.from(q3)]);
    }
    if (axis === 2) break;
  }

  const rotPerm = ROTATIONS.map((m) => {
    const p = new Int16Array(count);
    for (let i = 0; i < count; i++) p[i] = mapSticker(i, (v) => matVec(m, v));
    return p;
  });

  const g: Geometry = {
    n, count, px, py, pz, face, row, col, layerSrc, layerDst, rotPerm,
    index: (f, r, c) => f * n * n + r * n + c,
    lookup,
  };
  cache.set(n, g);
  return g;
}

/** Number of coordinates of a sticker's cubie that lie on the outer shell. */
export function extremeCount(g: Geometry, i: number): number {
  const M = g.n - 1;
  return (Math.abs(g.px[i]) === M ? 1 : 0) + (Math.abs(g.py[i]) === M ? 1 : 0) + (Math.abs(g.pz[i]) === M ? 1 : 0);
}
