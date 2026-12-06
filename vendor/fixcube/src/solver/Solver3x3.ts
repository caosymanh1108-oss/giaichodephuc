import { CubieCube, MOVE_CUBES, cubieFromFacelets } from './CubieCube';

/**
 * Kociemba two-phase solver.
 *
 * Phase 1 brings the cube into the subgroup G1 = <U, D, R2, L2, F2, B2>
 * (all corners/edges oriented, UD-slice edges in the slice), searching with
 * IDA* over (twist, flip, slice) coordinates. Phase 2 solves inside G1 using
 * (corner permutation, UD-edge permutation, slice permutation).
 * Both phases use BFS-generated pruning tables as admissible heuristics.
 *
 * Moves are numbered face*3 + (power-1), faces U R F D L B.
 */

const N_TWIST = 2187, N_FLIP = 2048, N_SLICE = 495, N_PERM8 = 40320, N_PERM4 = 24;
const SLICE_SOLVED = 494;
const PHASE2_MOVES = [0, 1, 2, 9, 10, 11, 4, 7, 13, 16]; // U U2 U' D D2 D' R2 F2 L2 B2

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
const Cnk = (n: number, k: number) => {
  if (k > n) return 0;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return Math.round(r);
};

// ---- coordinates -----------------------------------------------------------
function getTwist(c: CubieCube) { let t = 0; for (let i = 0; i < 7; i++) t = t * 3 + c.co[i]; return t; }
function setTwist(c: CubieCube, t: number) {
  let s = 0;
  for (let i = 6; i >= 0; i--) { c.co[i] = t % 3; s += c.co[i]; t = Math.floor(t / 3); }
  c.co[7] = (3 - (s % 3)) % 3;
}
function getFlip(c: CubieCube) { let t = 0; for (let i = 0; i < 11; i++) t = t * 2 + c.eo[i]; return t; }
function setFlip(c: CubieCube, t: number) {
  let s = 0;
  for (let i = 10; i >= 0; i--) { c.eo[i] = t & 1; s += c.eo[i]; t >>= 1; }
  c.eo[11] = s & 1;
}
function getSlice(c: CubieCube) {
  let idx = 0, k = 0;
  for (let j = 0; j < 12; j++) if (c.ep[j] >= 8) { k++; idx += Cnk(j, k); }
  return idx;
}
function setSlice(c: CubieCube, idx: number) {
  let k = 4, other = 0, sl = 8;
  const mark = new Array(12).fill(false);
  for (let j = 11; j >= 0; j--) {
    if (k > 0 && Cnk(j, k) <= idx) { mark[j] = true; idx -= Cnk(j, k); k--; }
  }
  for (let j = 0; j < 12; j++) c.ep[j] = mark[j] ? sl++ : other++;
}
function permRank(p: ArrayLike<number>, off: number, n: number) {
  let r = 0;
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = i + 1; j < n; j++) if (p[off + j] < p[off + i]) s++;
    r += s * FACT[n - 1 - i];
  }
  return r;
}
function permUnrank(r: number, n: number): number[] {
  const avail = Array.from({ length: n }, (_, i) => i);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const q = Math.floor(r / f);
    r %= f;
    out.push(avail.splice(q, 1)[0]);
  }
  return out;
}

// ---- tables (built lazily, once) -------------------------------------------
interface Tables {
  twistMove: Uint16Array; flipMove: Uint16Array; sliceMove: Uint16Array;
  cpMove: Uint16Array; udMove: Uint16Array; spMove: Uint8Array; // phase-2 tables: [coord*10 + k]
  twistSlicePrune: Int8Array; flipSlicePrune: Int8Array;
  cpSpPrune: Int8Array; udSpPrune: Int8Array;
}
let T: Tables | null = null;

function bfs(size: number, start: number, nMoves: number, next: (idx: number, m: number) => number): Int8Array {
  const dist = new Int8Array(size).fill(-1);
  const q = new Int32Array(size);
  let h = 0, t = 0;
  dist[start] = 0; q[t++] = start;
  while (h < t) {
    const cur = q[h++];
    const d = dist[cur] + 1;
    for (let m = 0; m < nMoves; m++) {
      const nx = next(cur, m);
      if (dist[nx] < 0) { dist[nx] = d; q[t++] = nx; }
    }
  }
  return dist;
}

export function initSolver3x3(): void {
  if (T) return;
  const c = new CubieCube();
  const twistMove = new Uint16Array(N_TWIST * 18);
  for (let i = 0; i < N_TWIST; i++)
    for (let m = 0; m < 18; m++) {
      setTwist(c, i); c.cp.set([0, 1, 2, 3, 4, 5, 6, 7]);
      const mc = MOVE_CUBES[m];
      const co = new Int8Array(8);
      for (let k = 0; k < 8; k++) co[k] = (c.co[mc.cp[k]] + mc.co[k]) % 3;
      c.co = co;
      twistMove[i * 18 + m] = getTwist(c);
    }
  const flipMove = new Uint16Array(N_FLIP * 18);
  for (let i = 0; i < N_FLIP; i++)
    for (let m = 0; m < 18; m++) {
      setFlip(c, i);
      const mc = MOVE_CUBES[m];
      const eo = new Int8Array(12);
      for (let k = 0; k < 12; k++) eo[k] = (c.eo[mc.ep[k]] + mc.eo[k]) % 2;
      c.eo = eo;
      flipMove[i * 18 + m] = getFlip(c);
    }
  const sliceMove = new Uint16Array(N_SLICE * 18);
  for (let i = 0; i < N_SLICE; i++)
    for (let m = 0; m < 18; m++) {
      setSlice(c, i);
      const mc = MOVE_CUBES[m];
      const ep = new Int8Array(12);
      for (let k = 0; k < 12; k++) ep[k] = c.ep[mc.ep[k]];
      c.ep = ep;
      sliceMove[i * 18 + m] = getSlice(c);
    }
  const cpMove = new Uint16Array(N_PERM8 * 10);
  const udMove = new Uint16Array(N_PERM8 * 10);
  const tmp = new Int8Array(12);
  for (let i = 0; i < N_PERM8; i++) {
    const p = permUnrank(i, 8);
    for (let k = 0; k < 10; k++) {
      const mc = MOVE_CUBES[PHASE2_MOVES[k]];
      for (let j = 0; j < 8; j++) tmp[j] = p[mc.cp[j]];
      cpMove[i * 10 + k] = permRank(tmp, 0, 8);
      for (let j = 0; j < 8; j++) tmp[j] = p[mc.ep[j]]; // phase-2 moves keep UD edges in 0..7
      udMove[i * 10 + k] = permRank(tmp, 0, 8);
    }
  }
  const spMove = new Uint8Array(N_PERM4 * 10);
  for (let i = 0; i < N_PERM4; i++) {
    const p = permUnrank(i, 4);
    for (let k = 0; k < 10; k++) {
      const mc = MOVE_CUBES[PHASE2_MOVES[k]];
      for (let j = 0; j < 4; j++) tmp[j] = p[mc.ep[8 + j] - 8];
      spMove[i * 10 + k] = permRank(tmp, 0, 4);
    }
  }
  const twistSlicePrune = bfs(N_TWIST * N_SLICE, SLICE_SOLVED, 18, (idx, m) => {
    const tw = Math.floor(idx / N_SLICE), sl = idx % N_SLICE;
    return twistMove[tw * 18 + m] * N_SLICE + sliceMove[sl * 18 + m];
  });
  const flipSlicePrune = bfs(N_FLIP * N_SLICE, SLICE_SOLVED, 18, (idx, m) => {
    const fl = Math.floor(idx / N_SLICE), sl = idx % N_SLICE;
    return flipMove[fl * 18 + m] * N_SLICE + sliceMove[sl * 18 + m];
  });
  const cpSpPrune = bfs(N_PERM8 * N_PERM4, 0, 10, (idx, k) => {
    const cp = Math.floor(idx / N_PERM4), sp = idx % N_PERM4;
    return cpMove[cp * 10 + k] * N_PERM4 + spMove[sp * 10 + k];
  });
  const udSpPrune = bfs(N_PERM8 * N_PERM4, 0, 10, (idx, k) => {
    const ud = Math.floor(idx / N_PERM4), sp = idx % N_PERM4;
    return udMove[ud * 10 + k] * N_PERM4 + spMove[sp * 10 + k];
  });
  T = { twistMove, flipMove, sliceMove, cpMove, udMove, spMove, twistSlicePrune, flipSlicePrune, cpSpPrune, udSpPrune };
}

// ---- validation -------------------------------------------------------------
export function verifyCubie(c: CubieCube): string | null {
  const cs = new Set(c.cp), es = new Set(c.ep);
  if (cs.size !== 8) return 'duplicate corners';
  if (es.size !== 12) return 'duplicate edges';
  let tw = 0, fl = 0;
  for (let i = 0; i < 8; i++) tw += c.co[i];
  for (let i = 0; i < 12; i++) fl += c.eo[i];
  if (tw % 3 !== 0) return 'a corner is twisted (twist sum not divisible by 3)';
  if (fl % 2 !== 0) return 'an edge is flipped (flip parity odd)';
  const par = (p: Int8Array) => {
    let s = 0;
    for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) if (p[j] < p[i]) s++;
    return s & 1;
  };
  if (par(c.cp) !== par(c.ep)) return 'corner and edge permutation parities differ (two pieces swapped)';
  return null;
}

// ---- search -----------------------------------------------------------------
export interface Solve3x3Options {
  /** stop as soon as a solution of at most this many moves is found */
  targetLength?: number;
  /** keep improving for at most this long after the first solution (ms) */
  improveMs?: number;
  /** hard cap on total search time (ms) */
  maxMs?: number;
}

/** Solve a cubie cube; returns moves as face*3 + (power-1). */
export function solveCubie(cube: CubieCube, opts: Solve3x3Options = {}): number[] {
  initSolver3x3();
  const t = T!;
  const err = verifyCubie(cube);
  if (err) throw new Error('Unsolvable 3x3 state: ' + err);
  if (cube.isSolved()) return [];
  const targetLength = opts.targetLength ?? 21;
  const improveMs = opts.improveMs ?? 150;
  const maxMs = opts.maxMs ?? 20000;
  const t0 = performance.now();
  let tFirst = 0;
  let best: number[] | null = null;
  let stop = false;

  const tw0 = getTwist(cube), fl0 = getFlip(cube), sl0 = getSlice(cube);
  const path1: number[] = [];
  const path2: number[] = [];

  const timeUp = () => {
    const now = performance.now();
    if (now - t0 > maxMs) return true;
    return best !== null && (best.length <= targetLength || now - tFirst > improveMs);
  };

  const phase2 = (cp: number, ud: number, sp: number, depth: number, lastFace: number): boolean => {
    if (depth === 0) return cp === 0 && ud === 0 && sp === 0;
    for (let k = 0; k < 10; k++) {
      const m = PHASE2_MOVES[k];
      const face = (m / 3) | 0;
      if (face === lastFace || (lastFace >= 3 && face === lastFace - 3)) continue;
      const ncp = t.cpMove[cp * 10 + k], nud = t.udMove[ud * 10 + k], nsp = t.spMove[sp * 10 + k];
      const h = Math.max(t.cpSpPrune[ncp * N_PERM4 + nsp], t.udSpPrune[nud * N_PERM4 + nsp]);
      if (h > depth - 1) continue;
      path2.push(m);
      if (phase2(ncp, nud, nsp, depth - 1, face)) return true;
      path2.pop();
    }
    return false;
  };

  const startPhase2 = () => {
    const c = cube.clone();
    for (const m of path1) c.multiply(MOVE_CUBES[m]);
    const cp = permRank(c.cp, 0, 8);
    const ud = permRank(c.ep, 0, 8);
    const spArr = [c.ep[8] - 8, c.ep[9] - 8, c.ep[10] - 8, c.ep[11] - 8];
    const sp = permRank(spArr, 0, 4);
    const lastFace = path1.length ? (path1[path1.length - 1] / 3) | 0 : -1;
    const limit = Math.min(18, (best ? best.length - 1 : 40) - path1.length);
    const h0 = Math.max(t.cpSpPrune[cp * N_PERM4 + sp], t.udSpPrune[ud * N_PERM4 + sp]);
    for (let d = h0; d <= limit; d++) {
      path2.length = 0;
      if (phase2(cp, ud, sp, d, lastFace)) {
        best = path1.concat(path2);
        if (!tFirst) tFirst = performance.now();
        return;
      }
    }
  };

  let nodes = 0;
  const phase1 = (tw: number, fl: number, sl: number, depth: number, lastFace: number) => {
    if (stop) return;
    if (depth === 0) {
      if (tw === 0 && fl === 0 && sl === SLICE_SOLVED) {
        const lm = path1.length ? path1[path1.length - 1] : -1;
        // a phase-1 solution ending in a G1 move is a longer copy of a shorter one
        if (lm >= 0 && PHASE2_MOVES.includes(lm)) return;
        startPhase2();
        if (timeUp()) stop = true;
      }
      return;
    }
    for (let m = 0; m < 18; m++) {
      const face = (m / 3) | 0;
      if (face === lastFace || (lastFace >= 3 && face === lastFace - 3)) continue;
      const ntw = t.twistMove[tw * 18 + m], nfl = t.flipMove[fl * 18 + m], nsl = t.sliceMove[sl * 18 + m];
      const h = Math.max(t.twistSlicePrune[ntw * N_SLICE + nsl], t.flipSlicePrune[nfl * N_SLICE + nsl]);
      if (h > depth - 1) continue;
      path1.push(m);
      phase1(ntw, nfl, nsl, depth - 1, face);
      path1.pop();
      if (stop) return;
      if ((++nodes & 1023) === 0 && timeUp()) { stop = true; return; }
    }
  };

  const h1 = Math.max(t.twistSlicePrune[tw0 * N_SLICE + sl0], t.flipSlicePrune[fl0 * N_SLICE + sl0]);
  for (let d = h1; d <= 20 && !stop; d++) {
    phase1(tw0, fl0, sl0, d, -1);
    if (best && timeUp()) break;
  }
  if (!best) throw new Error('3x3 search failed');
  return best;
}

/** Solve from 54 facelets given as face labels (0..5 = U R F D L B). */
export function solveFacelets(fl: ArrayLike<number>, opts?: Solve3x3Options): number[] {
  return solveCubie(cubieFromFacelets(fl), opts);
}

export const MOVE_NAMES_3x3 = ['U', 'U2', "U'", 'R', 'R2', "R'", 'F', 'F2', "F'", 'D', 'D2', "D'", 'L', 'L2', "L'", 'B', 'B2', "B'"];
