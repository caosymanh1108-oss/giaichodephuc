import { Axis, getGeometry, ROTATIONS } from '../cube/CubeGeometry';
import { Move, invertMoves, rotateMove, sequencePerm } from '../cube/CubeMoveEngine';

/**
 * Pure 3-cycle machinery shared by the center solver and the edge-pairing solver.
 *
 * A "piece system" is a set of slots (a center sticker, or a wing = 2 stickers).
 * Base commutators [X, Y] = X Y X' Y' whose supports overlap in exactly one
 * piece are 3-cycles of that system and touch nothing else. We generate them
 * from a small parametric family, keep only the ones verified (by simulation)
 * to be pure 3-cycles, and index them for all 24 whole-cube orientations.
 * Any other 3-cycle is reached by conjugation with setup moves S:
 *   S · C · S'  cycles  S^-1(a) -> S^-1(b) -> S^-1(c)
 */

export interface PieceSystem {
  n: number;
  slotCount: number;
  stickerToSlot: Int16Array; // -1 = sticker not part of this system
  slotRep: Int16Array; // one sticker per slot
  stickersPerSlot: number;
}

interface Entry { base: number; rot: number; inv: boolean }

export function commutator(x: Move[], y: Move[]): Move[] {
  return [...x, ...y, ...invertMoves(x), ...invertMoves(y)];
}

export class CycleLibrary {
  readonly sys: PieceSystem;
  private bases: Move[][] = [];
  private map = new Map<number, Entry>();
  private singles: { move: Move; slotMap: Int16Array }[] = [];
  readonly size: number;

  constructor(sys: PieceSystem, candidates: Move[][]) {
    this.sys = sys;
    const { n, slotCount, stickerToSlot, slotRep, stickersPerSlot } = sys;
    const g = getGeometry(n);
    const rotSlot = ROTATIONS.map((_, r) => {
      const m = new Int16Array(slotCount);
      for (let s = 0; s < slotCount; s++) m[s] = stickerToSlot[g.rotPerm[r][slotRep[s]]];
      return m;
    });
    for (const seq of candidates) {
      const perm = sequencePerm(n, seq);
      let changed = 0, ok = true;
      for (let i = 0; i < g.count; i++) {
        if (perm[i] !== i) {
          changed++;
          if (stickerToSlot[i] < 0) { ok = false; break; }
        }
      }
      if (!ok || changed !== 3 * stickersPerSlot) continue;
      let a = -1;
      for (let i = 0; i < g.count; i++) if (perm[i] !== i) { a = stickerToSlot[i]; break; }
      const b = stickerToSlot[perm[slotRep[a]]];
      const c = stickerToSlot[perm[slotRep[b]]];
      if (stickerToSlot[perm[slotRep[c]]] !== a || a === b || b === c || a === c) continue;
      const base = this.bases.length;
      this.bases.push(seq);
      for (let r = 0; r < ROTATIONS.length; r++) {
        const ra = rotSlot[r][a], rb = rotSlot[r][b], rc = rotSlot[r][c];
        this.insert(ra, rb, rc, { base, rot: r, inv: false });
        this.insert(ra, rc, rb, { base, rot: r, inv: true });
      }
    }
    this.size = this.map.size;
    // single-move setups
    for (let axis = 0; axis < 3; axis++)
      for (let layer = 0; layer < n; layer++)
        for (let turns = 1; turns <= 3; turns++) {
          const move: Move = { axis: axis as Axis, lo: layer, hi: layer, turns: turns as 1 | 2 | 3 };
          const perm = sequencePerm(n, [move]);
          const slotMap = new Int16Array(slotCount);
          for (let s = 0; s < slotCount; s++) slotMap[s] = stickerToSlot[perm[slotRep[s]]];
          this.singles.push({ move, slotMap });
        }
  }

  private key(a: number, b: number, c: number): number {
    // canonical rotation of the cycle (smallest element first)
    if (b < a && b < c) [a, b, c] = [b, c, a];
    else if (c < a && c < b) [a, b, c] = [c, a, b];
    const S = this.sys.slotCount;
    return (a * S + b) * S + c;
  }

  private insert(a: number, b: number, c: number, e: Entry) {
    const k = this.key(a, b, c);
    if (!this.map.has(k)) this.map.set(k, e);
  }

  private materialize(e: Entry): Move[] {
    const n = this.sys.n;
    const seq = this.bases[e.base].map((m) => rotateMove(n, m, e.rot));
    return e.inv ? invertMoves(seq) : seq;
  }

  /**
   * Moves that send the piece in slot a to slot b, b to c and c to a, leaving
   * every other sticker of the cube untouched. null if not found within the
   * allowed setup depth.
   */
  find(a: number, b: number, c: number, maxSetup = 1): Move[] | null {
    const direct = this.map.get(this.key(a, b, c));
    if (direct) return this.materialize(direct);
    for (const s of this.singles) {
      const e = this.map.get(this.key(s.slotMap[a], s.slotMap[b], s.slotMap[c]));
      if (e) return [s.move, ...this.materialize(e), ...invertMoves([s.move])];
    }
    if (maxSetup < 2) return null;
    const two = this.findDepth2(a, b, c);
    if (two) return two;
    // Not reachable with <=2 setup moves: split through a helper slot x.
    // (a->b->x) followed by (x->c->a) equals (a->b->c) and leaves x where it was.
    for (const depth of [1, 2]) {
      for (let x = 0; x < this.sys.slotCount; x++) {
        if (x === a || x === b || x === c) continue;
        const first = depth === 1 ? this.find(a, b, x, 1) : this.findDepth2(a, b, x) ?? this.find(a, b, x, 1);
        if (!first) continue;
        const second = depth === 1 ? this.find(x, c, a, 1) : this.findDepth2(x, c, a) ?? this.find(x, c, a, 1);
        if (second) return [...first, ...second];
      }
    }
    return null;
  }

  private findDepth2(a: number, b: number, c: number): Move[] | null {
    for (const s1 of this.singles) {
      const a1 = s1.slotMap[a], b1 = s1.slotMap[b], c1 = s1.slotMap[c];
      for (const s2 of this.singles) {
        if (s2.move.axis === s1.move.axis) continue;
        const e = this.map.get(this.key(s2.slotMap[a1], s2.slotMap[b1], s2.slotMap[c1]));
        if (e) return [s1.move, s2.move, ...this.materialize(e), ...invertMoves([s1.move, s2.move])];
      }
    }
    return null;
  }
}

export type Keyed = (slot: number) => number;

/**
 * Generic 3-cycle solver for one orbit of slots. `cur(slot)` is the identity
 * (color or piece id) currently in a slot, `want(slot)` the one it should hold.
 * Greedily applies the pure 3-cycle with the largest gain in correctly filled
 * slots; every step strictly increases that count, so it terminates.
 */
export function solveOrbit(
  slots: number[],
  lib: CycleLibrary,
  cur: Keyed,
  want: Keyed,
  apply: (moves: Move[]) => void,
): number {
  let cycles = 0;
  const L = slots.length;
  for (let guard = 0; guard < 10 * L + 50; guard++) {
    const c = slots.map(cur), w = slots.map(want);
    let wrongCount = 0;
    for (let i = 0; i < L; i++) if (c[i] !== w[i]) wrongCount++;
    if (wrongCount === 0) return cycles;
    // collect candidate cycles i->j->k by gain
    const buckets: [number, number, number][][] = [[], [], [], []];
    for (let i = 0; i < L; i++) {
      for (let j = i + 1; j < L; j++) {
        for (let k = i + 1; k < L; k++) {
          if (k === j) continue;
          const before = (c[i] === w[i] ? 1 : 0) + (c[j] === w[j] ? 1 : 0) + (c[k] === w[k] ? 1 : 0);
          const after = (c[i] === w[j] ? 1 : 0) + (c[j] === w[k] ? 1 : 0) + (c[k] === w[i] ? 1 : 0);
          const gain = after - before;
          if (gain > 0) buckets[gain].push([i, j, k]);
        }
      }
    }
    let applied = false;
    outer: for (const depth of [1, 2]) {
      for (let gain = 3; gain >= 1; gain--) {
        for (const [i, j, k] of buckets[gain]) {
          const seq = lib.find(slots[i], slots[j], slots[k], depth);
          if (seq) {
            apply(seq);
            cycles++;
            applied = true;
            break outer;
          }
        }
      }
    }
    if (!applied) {
      const wrong = slots.filter((_, i) => c[i] !== w[i]);
      throw new Error(`no 3-cycle available for orbit (${wrong.length} wrong of ${L}; slots ${wrong.join(',')}; stickers/slot ${lib.sys.stickersPerSlot})`);
    }
  }
  throw new Error('orbit solver did not converge');
}
