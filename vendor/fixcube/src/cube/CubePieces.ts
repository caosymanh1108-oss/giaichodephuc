import { B, D, extremeCount, F, FACE_NORMALS, getGeometry, Geometry, L, R, U, Vec3 } from './CubeGeometry';

/**
 * Piece-level views of the sticker array: corners, edges (midges + wings),
 * centers, and the color scheme. Shared by the solvers and the validator.
 */

// Kociemba ordering. Each facelet = [face, index in a 3x3 face].
export const CORNER_FACELETS3: [number, number][][] = [
  [[U, 8], [R, 0], [F, 2]], // URF
  [[U, 6], [F, 0], [L, 2]], // UFL
  [[U, 0], [L, 0], [B, 2]], // ULB
  [[U, 2], [B, 0], [R, 2]], // UBR
  [[D, 2], [F, 8], [R, 6]], // DFR
  [[D, 0], [L, 8], [F, 6]], // DLF
  [[D, 6], [B, 8], [L, 6]], // DBL
  [[D, 8], [R, 8], [B, 6]], // DRB
];
export const EDGE_FACELETS3: [number, number][][] = [
  [[U, 5], [R, 1]], [[U, 7], [F, 1]], [[U, 3], [L, 1]], [[U, 1], [B, 1]],
  [[D, 5], [R, 7]], [[D, 1], [F, 7]], [[D, 3], [L, 7]], [[D, 7], [B, 7]],
  [[F, 5], [R, 3]], [[F, 3], [L, 5]], [[B, 5], [L, 3]], [[B, 3], [R, 5]],
];
export const CORNER_NAMES = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
export const EDGE_NAMES = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

export function opposite(c: number) {
  return (c + 3) % 6;
}

function idx3(n: number, f: number, k: number): number {
  const map = (v: number) => (v === 0 ? 0 : v === 2 ? n - 1 : (n - 1) / 2);
  return f * n * n + map(Math.floor(k / 3)) * n + map(k % 3);
}

export interface WingSlot {
  id: number;
  edge: number;
  t: number; // coordinate along the edge, 1..N-2
  orbit: number; // min(t, N-1-t)
  s1: number; // sticker on the edge's first face
  s2: number; // sticker on the second face
  sigma: number; // handedness sign of the slot (+1 / -1)
}

export interface PieceLayout {
  n: number;
  corners: number[][]; // 8 x 3 sticker ids
  midges: number[][] | null; // 12 x 2 (odd N only)
  wings: WingSlot[];
  wingOrbits: number[]; // orbit values present (sorted)
  stickerToWing: Int16Array; // -1 if not a wing sticker
  centers: number[]; // all center sticker ids (excluding fixed middles on odd N)
  fixedCenters: number[] | null; // 6 face-middle stickers on odd N
}

const layoutCache = new Map<number, PieceLayout>();

export function getLayout(n: number): PieceLayout {
  const hit = layoutCache.get(n);
  if (hit) return hit;
  const g = getGeometry(n);
  const corners = CORNER_FACELETS3.map((c) => c.map(([f, k]) => idx3(n, f, k)));
  const odd = n % 2 === 1;
  const midges = odd && n >= 3 ? EDGE_FACELETS3.map((e) => e.map(([f, k]) => idx3(n, f, k))) : null;
  const wings: WingSlot[] = [];
  const stickerToWing = new Int16Array(g.count).fill(-1);
  const M = n - 1;
  if (n >= 4) {
    EDGE_FACELETS3.forEach((e, edge) => {
      const [f1] = e[0];
      const [f2] = e[1];
      for (let i = 0; i < g.count; i++) {
        if (g.face[i] !== f1 || extremeCount(g, i) !== 2) continue;
        const p: Vec3 = [g.px[i], g.py[i], g.pz[i]];
        let partner = -1;
        try { partner = g.lookup(p[0], p[1], p[2], f2); } catch { continue; }
        // free axis = the one that is not extreme
        const free = p.findIndex((v) => Math.abs(v) !== M);
        const t = (p[free] + M) / 2;
        if (odd && t === M / 2) continue; // midge
        const d: Vec3 = [0, 0, 0];
        d[free] = p[free];
        const n1 = FACE_NORMALS[f1], n2 = FACE_NORMALS[f2];
        const cross: Vec3 = [n2[1] * d[2] - n2[2] * d[1], n2[2] * d[0] - n2[0] * d[2], n2[0] * d[1] - n2[1] * d[0]];
        const sigma = Math.sign(n1[0] * cross[0] + n1[1] * cross[1] + n1[2] * cross[2]);
        const slot: WingSlot = { id: wings.length, edge, t, orbit: Math.min(t, M - t), s1: i, s2: partner, sigma };
        stickerToWing[i] = slot.id;
        stickerToWing[partner] = slot.id;
        wings.push(slot);
      }
    });
  }
  const wingOrbits = [...new Set(wings.map((w) => w.orbit))].sort((a, b) => a - b);
  const centers: number[] = [];
  const fixedCenters: number[] | null = odd ? [] : null;
  for (let i = 0; i < g.count; i++) {
    if (extremeCount(g, i) !== 1) continue;
    if (odd && g.row[i] === M / 2 && g.col[i] === M / 2) fixedCenters!.push(i);
    else centers.push(i);
  }
  const layout: PieceLayout = { n, corners, midges, wings, wingOrbits, stickerToWing, centers, fixedCenters };
  layoutCache.set(n, layout);
  return layout;
}

/**
 * Color scheme: colorOfFace[f] is the color that face f must show when solved.
 * Odd cubes: the fixed middle centers. Even cubes: derived from the corner in
 * the DBL slot (its D/B/L stickers fix three faces, the opposites fix the rest),
 * which is guaranteed to match every corner's chirality.
 */
export function getScheme(n: number, st: Uint8Array): number[] {
  const g: Geometry = getGeometry(n);
  const s = new Array(6).fill(-1);
  if (n % 2 === 1) {
    const m = (n - 1) / 2;
    for (let f = 0; f < 6; f++) s[f] = st[g.index(f, m, m)];
  } else {
    const [dS, bS, lS] = getLayout(n).corners[6]; // DBL: D6 B8 L6
    s[D] = st[dS]; s[B] = st[bS]; s[L] = st[lS];
    s[U] = opposite(s[D]); s[F] = opposite(s[B]); s[R] = opposite(s[L]);
  }
  return s;
}

export function faceOfColorMap(scheme: number[]): number[] {
  const m = new Array(6).fill(-1);
  scheme.forEach((c, f) => (m[c] = f));
  return m;
}

/** Wing piece identity: unordered color pair + handedness. */
export function wingId(slot: WingSlot, c1: number, c2: number): number {
  const a = Math.min(c1, c2), b = Math.max(c1, c2);
  const sg = c1 < c2 ? slot.sigma : -slot.sigma;
  return (a * 6 + b) * 2 + (sg > 0 ? 1 : 0);
}

export interface CornerCubie { cp: number[]; co: number[] }

/** Read corner permutation/orientation relative to a scheme. Returns null if a corner is not a valid piece. */
export function readCorners(n: number, st: Uint8Array, scheme: number[]): CornerCubie | null {
  const lay = getLayout(n);
  const pieceColors = CORNER_FACELETS3.map((c) => c.map(([f]) => scheme[f]));
  const cp: number[] = [], co: number[] = [];
  for (let i = 0; i < 8; i++) {
    const col = lay.corners[i].map((s) => st[s]);
    const ori = col.findIndex((c) => c === scheme[U] || c === scheme[D]);
    if (ori < 0) return null;
    const a = col[ori], b = col[(ori + 1) % 3], c = col[(ori + 2) % 3];
    const j = pieceColors.findIndex((p) => p[0] === a && p[1] === b && p[2] === c);
    if (j < 0) return null;
    cp.push(j); co.push(ori);
  }
  return { cp, co };
}

export function permParity(p: number[]): number {
  const seen = new Array(p.length).fill(false);
  let parity = 0;
  for (let i = 0; i < p.length; i++) {
    if (seen[i]) continue;
    let len = 0;
    for (let j = i; !seen[j]; j = p[j]) { seen[j] = true; len++; }
    parity ^= (len - 1) & 1;
  }
  return parity;
}
