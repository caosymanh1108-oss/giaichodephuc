import { Move } from '../cube/CubeMoveEngine';
import { getLayout, wingId } from '../cube/CubePieces';
import { CubeState } from '../cube/CubeState';
import { CycleLibrary, PieceSystem, commutator, solveOrbit } from './CommutatorLibrary';
import { StageReport } from './CenterSolver';

/**
 * Edge pairing for NxN (N >= 4).
 *
 * Every wing belongs to an orbit {t, N-1-t} of 24 slots. Wings are paired into
 * composite edges with pure wing 3-cycles  [ r, U R^b U' ]  (inner slice vs. a
 * conjugated outer turn overlapping in exactly one wing), plus setup moves.
 * These cycles leave centers, corners, midges and every other orbit untouched,
 * so pairing does not undo the center stage.
 *
 * The target of each slot is given as the pair of colors it must show
 * (see ParitySolver.wingTargets).
 */

interface WingData { sys: PieceSystem; lib: CycleLibrary }
const cache = new Map<number, WingData>();

export function getWingData(n: number): WingData {
  const hit = cache.get(n);
  if (hit) return hit;
  const lay = getLayout(n);
  const slotRep = Int16Array.from(lay.wings.map((w) => w.s1));
  const sys: PieceSystem = { n, slotCount: lay.wings.length, stickerToSlot: lay.stickerToWing, slotRep, stickersPerSlot: 2 };
  const candidates: Move[][] = [];
  const M = n - 1;
  const U = { axis: 1, layer: M }, F = { axis: 2, layer: M };
  const perp: Record<string, { axis: number; layer: number }[]> = {
    U: [{ axis: 0, layer: M }, { axis: 0, layer: 0 }, { axis: 2, layer: M }, { axis: 2, layer: 0 }],
    F: [{ axis: 0, layer: M }, { axis: 0, layer: 0 }, { axis: 1, layer: M }, { axis: 1, layer: 0 }],
  };
  for (let k = 1; k <= n - 2; k++) {
    if (n % 2 === 1 && k === M / 2) continue;
    for (const p of [1, 2, 3] as const)
      for (const [name, A] of [['U', U], ['F', F]] as const)
        for (const Bf of perp[name])
          for (const a of [1, 2, 3] as const)
            for (const b of [1, 2, 3] as const) {
              const Y: Move[] = [
                { axis: A.axis as 0 | 1 | 2, lo: A.layer, hi: A.layer, turns: a },
                { axis: Bf.axis as 0 | 1 | 2, lo: Bf.layer, hi: Bf.layer, turns: b },
                { axis: A.axis as 0 | 1 | 2, lo: A.layer, hi: A.layer, turns: (4 - a) as 1 | 2 | 3 },
              ];
              candidates.push(commutator([{ axis: 0, lo: k, hi: k, turns: p }], Y));
            }
  }
  const data = { sys, lib: new CycleLibrary(sys, candidates) };
  cache.set(n, data);
  return data;
}

export type WingTarget = (slotId: number) => [number, number];

export function wingOrbitSlots(n: number): Map<number, number[]> {
  const lay = getLayout(n);
  const m = new Map<number, number[]>();
  for (const w of lay.wings) {
    const arr = m.get(w.orbit) ?? [];
    arr.push(w.id);
    m.set(w.orbit, arr);
  }
  return m;
}

export function pairEdges(work: CubeState, target: WingTarget): StageReport {
  const n = work.n;
  const lay = getLayout(n);
  const { lib } = getWingData(n);
  const st = work.stickers;
  const moves: Move[] = [];
  let cycles = 0;
  const wantIds = lay.wings.map((w) => {
    const [c1, c2] = target(w.id);
    return wingId(w, c1, c2);
  });
  for (const [, slots] of wingOrbitSlots(n)) {
    cycles += solveOrbit(
      slots,
      lib,
      (s) => wingId(lay.wings[s], st[lay.wings[s].s1], st[lay.wings[s].s2]),
      (s) => wantIds[s],
      (seq) => { work.applyAll(seq); moves.push(...seq); },
    );
  }
  return { moves, cycles, notes: [`${lay.wingOrbits.length} wing orbit${lay.wingOrbits.length === 1 ? '' : 's'}, ${cycles} pure wing 3-cycles`] };
}
