import { Axis, getGeometry, Geometry, ROTATIONS, matVec } from './CubeGeometry';

/**
 * A legal move: rotate the contiguous block of layers lo..hi around `axis`
 * by `turns` quarter turns clockwise (seen from the +axis side).
 * Layer 0 is the L/D/B side, layer N-1 the R/U/F side.
 */
export interface Move {
  axis: Axis;
  lo: number;
  hi: number;
  turns: 1 | 2 | 3;
}

export function mv(axis: Axis, layer: number, turns: number, hi = layer): Move {
  return { axis, lo: Math.min(layer, hi), hi: Math.max(layer, hi), turns: (((turns % 4) + 4) % 4) as 1 | 2 | 3 };
}

export function invertMove(m: Move): Move {
  return { ...m, turns: (4 - m.turns) as 1 | 2 | 3 };
}

export function invertMoves(ms: Move[]): Move[] {
  const out: Move[] = [];
  for (let i = ms.length - 1; i >= 0; i--) out.push(invertMove(ms[i]));
  return out;
}

export function sameMove(a: Move, b: Move): boolean {
  return a.axis === b.axis && a.lo === b.lo && a.hi === b.hi && a.turns === b.turns;
}

const tmpBuf = new Uint8Array(4096);

/** Apply a single-layer quarter-turn group in place. */
export function applyLayer(g: Geometry, s: Uint8Array, axis: Axis, layer: number, turns: number) {
  const t = ((turns % 4) + 4) % 4;
  if (t === 0) return;
  const idx = axis * g.n + layer;
  const src = g.layerSrc[idx];
  const dst = g.layerDst[idx][t - 1];
  const len = src.length;
  for (let k = 0; k < len; k++) tmpBuf[k] = s[src[k]];
  for (let k = 0; k < len; k++) s[dst[k]] = tmpBuf[k];
}

export function applyMoveRaw(g: Geometry, s: Uint8Array, m: Move) {
  for (let l = m.lo; l <= m.hi; l++) applyLayer(g, s, m.axis, l, m.turns);
}

/** Expand a (possibly wide) move into single-layer moves. */
export function expandMove(m: Move): Move[] {
  const out: Move[] = [];
  for (let l = m.lo; l <= m.hi; l++) out.push({ axis: m.axis, lo: l, hi: l, turns: m.turns });
  return out;
}

/** Sticker permutation of a move sequence: perm[i] = where sticker i ends up. */
export function sequencePerm(n: number, moves: Move[]): Int16Array {
  const g = getGeometry(n);
  // track positions: state holds sticker ids (needs >255 values, so use Int16 arrays)
  let pos = new Int16Array(g.count);
  for (let i = 0; i < g.count; i++) pos[i] = i;
  let nxt = new Int16Array(g.count);
  for (const m of moves) {
    for (let l = m.lo; l <= m.hi; l++) {
      const idx = m.axis * n + l;
      const src = g.layerSrc[idx];
      const dst = g.layerDst[idx][m.turns - 1];
      nxt.set(pos);
      // contents at src move to dst
      for (let k = 0; k < src.length; k++) nxt[dst[k]] = pos[src[k]];
      const t = pos; pos = nxt; nxt = t;
    }
  }
  // pos[j] = original sticker now at j  -> invert to get destination of each sticker
  const perm = new Int16Array(g.count);
  for (let j = 0; j < g.count; j++) perm[pos[j]] = j;
  return perm;
}

/** Re-express a move after rotating the whole cube by ROTATIONS[r]. */
export function rotateMove(n: number, m: Move, r: number): Move {
  const e: [number, number, number] = [0, 0, 0];
  e[m.axis] = 1;
  const v = matVec(ROTATIONS[r], e);
  const axis = (v[0] !== 0 ? 0 : v[1] !== 0 ? 1 : 2) as Axis;
  const sign = v[axis];
  if (sign > 0) return { axis, lo: m.lo, hi: m.hi, turns: m.turns };
  return { axis, lo: n - 1 - m.hi, hi: n - 1 - m.lo, turns: (4 - m.turns) as 1 | 2 | 3 };
}

/**
 * Peephole optimizer: moves on the same axis commute, so within each run of
 * same-axis moves we merge turns per layer and drop identities.
 * Input/output are single-layer moves.
 */
export function optimizeMoves(moves: Move[]): Move[] {
  const out: Move[] = [];
  for (const m0 of moves) {
    for (const m of expandMove(m0)) {
      let merged = false;
      for (let k = out.length - 1; k >= 0 && out[k].axis === m.axis; k--) {
        if (out[k].lo === m.lo) {
          const t = (out[k].turns + m.turns) % 4;
          if (t === 0) out.splice(k, 1);
          else out[k] = { ...out[k], turns: t as 1 | 2 | 3 };
          merged = true;
          break;
        }
      }
      if (!merged) out.push(m);
    }
  }
  return out;
}

/**
 * Group consecutive same-axis single-layer moves with equal turns into
 * contiguous blocks (wide moves). Purely cosmetic: same-axis moves commute.
 */
export function groupWide(n: number, moves: Move[]): Move[] {
  const out: Move[] = [];
  let i = 0;
  while (i < moves.length) {
    let j = i;
    while (j < moves.length && moves[j].axis === moves[i].axis) j++;
    const run = moves.slice(i, j).flatMap(expandMove);
    // bucket by turns, then emit contiguous ranges touching an outer face as wide moves
    const byTurn = new Map<number, number[]>();
    for (const m of run) {
      const arr = byTurn.get(m.turns) ?? [];
      arr.push(m.lo);
      byTurn.set(m.turns, arr);
    }
    for (const [turns, layers] of byTurn) {
      layers.sort((a, b) => a - b);
      let a = 0;
      while (a < layers.length) {
        let b = a;
        while (b + 1 < layers.length && layers[b + 1] === layers[b] + 1) b++;
        const lo = layers[a], hi = layers[b];
        if (lo === 0 || hi === n - 1 || lo === hi) {
          out.push({ axis: run[0].axis, lo, hi, turns: turns as 1 | 2 | 3 });
        } else {
          for (let l = lo; l <= hi; l++) out.push({ axis: run[0].axis, lo: l, hi: l, turns: turns as 1 | 2 | 3 });
        }
        a = b + 1;
      }
    }
    i = j;
  }
  return out;
}
