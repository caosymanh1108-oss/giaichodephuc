import { B, F, U } from '../cube/CubeGeometry';
import { Move } from '../cube/CubeMoveEngine';
import { EDGE_NAMES, getLayout, permParity, readCorners, wingId } from '../cube/CubePieces';
import { CubeState } from '../cube/CubeState';
import { WingTarget, wingOrbitSlots } from './EdgePairingSolver';

/**
 * Parity handling for big cubes.
 *
 * OLL parity (edge parity): a wing orbit whose permutation (relative to the
 * pairing target) is odd can never be paired by 3-cycles, which are even. On a
 * 4x4 this is the classic "single flipped dedge" case. Fix: one quarter turn of
 * the inner slice of that orbit (a single 4-cycle of its wings) flips the
 * orbit's parity. Centers are solved afterwards, so the slice turn is free.
 *
 * PLL parity (even cubes only): once reduced, the 3x3 is unsolvable when the
 * corner permutation is odd while the composite edges are even. We detect it
 * up front from the corners and pair the edges with dedges UF and UB exchanged,
 * which is exactly the effect of the PLL-parity algorithm, so the reduced 3x3
 * is always a legal state.
 *
 * Odd cubes have midges, which fix the edge permutation, so they only need the
 * OLL-type correction.
 */

export interface ParityAnalysis {
  target: WingTarget;
  pllParity: boolean;
  oddOrbits: number[];
}

export function analyzeParity(work: CubeState, scheme: number[]): ParityAnalysis {
  const n = work.n;
  const lay = getLayout(n);
  const g = work.g;
  const st = work.stickers;
  let target: WingTarget;
  let pllParity = false;
  if (n % 2 === 1) {
    const mid = lay.midges!;
    target = (id) => {
      const e = lay.wings[id].edge;
      return [st[mid[e][0]], st[mid[e][1]]];
    };
  } else {
    const corners = readCorners(n, st, scheme);
    if (!corners) throw new Error('corner pieces are not readable');
    pllParity = permParity(corners.cp) === 1;
    const UF = EDGE_NAMES.indexOf('UF'), UB = EDGE_NAMES.indexOf('UB');
    target = (id) => {
      const w = lay.wings[id];
      if (pllParity && w.edge === UF) return [scheme[U], scheme[B]];
      if (pllParity && w.edge === UB) return [scheme[U], scheme[F]];
      return [scheme[g.face[w.s1]], scheme[g.face[w.s2]]];
    };
  }
  // freeze target colors now (midges do not move during reduction, but be explicit)
  const frozen = lay.wings.map((w) => target(w.id));
  const frozenTarget: WingTarget = (id) => frozen[id];
  const oddOrbits: number[] = [];
  for (const [orbit, slots] of wingOrbitSlots(n)) {
    if (orbitParity(work, slots, frozenTarget) === 1) oddOrbits.push(orbit);
  }
  return { target: frozenTarget, pllParity, oddOrbits };
}

/** Parity of the permutation taking the current wings of an orbit to their target slots. */
export function orbitParity(work: CubeState, slots: number[], target: WingTarget): number {
  const lay = getLayout(work.n);
  const st = work.stickers;
  const home = new Map<number, number>();
  slots.forEach((s, i) => {
    const [c1, c2] = target(s);
    home.set(wingId(lay.wings[s], c1, c2), i);
  });
  if (home.size !== slots.length) throw new Error('wing target is not a bijection');
  const perm = slots.map((s) => {
    const w = lay.wings[s];
    const h = home.get(wingId(w, st[w.s1], st[w.s2]));
    if (h === undefined) throw new Error('unknown wing piece in orbit ' + w.orbit);
    return h;
  });
  if (new Set(perm).size !== perm.length) throw new Error('duplicate wing pieces in orbit');
  return permParity(perm);
}

/** Apply the OLL-parity fix (inner slice quarter turn) for every odd orbit. */
export function fixOllParity(work: CubeState, oddOrbits: number[]): Move[] {
  const moves: Move[] = [];
  for (const orbit of oddOrbits) {
    const m: Move = { axis: 0, lo: orbit, hi: orbit, turns: 1 };
    work.apply(m);
    moves.push(m);
  }
  return moves;
}
