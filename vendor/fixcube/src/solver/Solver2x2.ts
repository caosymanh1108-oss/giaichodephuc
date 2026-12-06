import { CubeState } from '../cube/CubeState';
import { Move } from '../cube/CubeMoveEngine';
import { getScheme, readCorners } from '../cube/CubePieces';
import { faceMove, MOVE_CUBES } from './CubieCube';

/**
 * Optimal 2x2x2 solver (half-turn metric).
 *
 * The DBL corner is used as the reference frame (its colors define the scheme),
 * so only U, R and F turns are needed - they never move DBL. The remaining 7
 * corners give 7! = 5040 permutations x 3^6 = 729 orientations.
 * IDA* with two BFS pattern databases (permutation, orientation) as an
 * admissible heuristic returns a shortest solution (max 11 moves).
 */

const POS = [0, 1, 2, 3, 4, 5, 7]; // corner slots except DBL (6)
const MOVES = [0, 1, 2, 3, 4, 5, 6, 7, 8]; // U U2 U' R R2 R' F F2 F'
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040];

let permMove: Uint16Array | null = null;
let oriMove: Uint16Array | null = null;
let permPrune: Int8Array, oriPrune: Int8Array;

const toIdx = (piece: number) => (piece === 7 ? 6 : piece);

function rank7(p: number[]): number {
  let r = 0;
  for (let i = 0; i < 7; i++) {
    let s = 0;
    for (let j = i + 1; j < 7; j++) if (p[j] < p[i]) s++;
    r += s * FACT[6 - i];
  }
  return r;
}
function unrank7(r: number): number[] {
  const avail = [0, 1, 2, 3, 4, 5, 6];
  const out: number[] = [];
  for (let i = 0; i < 7; i++) {
    const f = FACT[6 - i];
    out.push(avail.splice(Math.floor(r / f), 1)[0]);
    r %= f;
  }
  return out;
}
function oriIdx(co: number[]): number {
  let t = 0;
  for (let i = 0; i < 6; i++) t = t * 3 + co[POS[i]];
  return t;
}
function oriFromIdx(t: number): number[] {
  const co = new Array(8).fill(0);
  let s = 0;
  for (let i = 5; i >= 0; i--) { co[POS[i]] = t % 3; s += t % 3; t = Math.floor(t / 3); }
  co[7] = (3 - (s % 3)) % 3;
  return co;
}

function bfs(size: number, next: (i: number, m: number) => number): Int8Array {
  const d = new Int8Array(size).fill(-1);
  const q = new Int32Array(size);
  let h = 0, t = 0;
  d[0] = 0; q[t++] = 0;
  while (h < t) {
    const c = q[h++];
    for (let m = 0; m < 9; m++) {
      const n = next(c, m);
      if (d[n] < 0) { d[n] = d[c] + 1; q[t++] = n; }
    }
  }
  return d;
}

export function initSolver2x2() {
  if (permMove) return;
  permMove = new Uint16Array(5040 * 9);
  oriMove = new Uint16Array(729 * 9);
  for (let i = 0; i < 5040; i++) {
    const p7 = unrank7(i);
    const cp = new Array(8).fill(6);
    POS.forEach((pos, k) => (cp[pos] = p7[k] === 6 ? 7 : p7[k]));
    for (let m = 0; m < 9; m++) {
      const mc = MOVE_CUBES[MOVES[m]];
      const np = POS.map((pos) => toIdx(cp[mc.cp[pos]]));
      permMove[i * 9 + m] = rank7(np);
    }
  }
  for (let i = 0; i < 729; i++) {
    const co = oriFromIdx(i);
    for (let m = 0; m < 9; m++) {
      const mc = MOVE_CUBES[MOVES[m]];
      const nco = new Array(8);
      for (let k = 0; k < 8; k++) nco[k] = (co[mc.cp[k]] + mc.co[k]) % 3;
      oriMove[i * 9 + m] = oriIdx(nco);
    }
  }
  permPrune = bfs(5040, (i, m) => permMove![i * 9 + m]);
  oriPrune = bfs(729, (i, m) => oriMove![i * 9 + m]);
}

export interface Solve2x2Result { moves: Move[]; nodes: number }

export function solve2x2(state: CubeState): Solve2x2Result {
  if (state.n !== 2) throw new Error('solve2x2 needs a 2x2 state');
  initSolver2x2();
  const scheme = getScheme(2, state.stickers);
  const cc = readCorners(2, state.stickers, scheme);
  if (!cc) throw new Error('Invalid 2x2 state: unrecognisable corner');
  if (new Set(cc.cp).size !== 8) throw new Error('Invalid 2x2 state: duplicate corners');
  if (cc.co.reduce((a, b) => a + b, 0) % 3 !== 0) throw new Error('Invalid 2x2 state: twisted corner');
  if (cc.cp[6] !== 6 || cc.co[6] !== 0) throw new Error('internal: DBL reference broken');
  const p0 = rank7(POS.map((pos) => toIdx(cc.cp[pos])));
  const o0 = oriIdx(cc.co);
  const path: number[] = [];
  let nodes = 0;
  const search = (p: number, o: number, depth: number, lastFace: number): boolean => {
    nodes++;
    if (depth === 0) return p === 0 && o === 0;
    for (let m = 0; m < 9; m++) {
      const face = (m / 3) | 0;
      if (face === lastFace) continue;
      const np = permMove![p * 9 + m], no = oriMove![o * 9 + m];
      if (Math.max(permPrune[np], oriPrune[no]) > depth - 1) continue;
      path.push(m);
      if (search(np, no, depth - 1, face)) return true;
      path.pop();
    }
    return false;
  };
  for (let d = Math.max(permPrune[p0], oriPrune[o0]); d <= 14; d++) {
    if (search(p0, o0, d, -1)) break;
  }
  // face index in MOVE_CUBES numbering: U=0, R=1, F=2
  const moves = path.map((m) => faceMove((m / 3) | 0, (m % 3) + 1, 2));
  return { moves, nodes };
}
