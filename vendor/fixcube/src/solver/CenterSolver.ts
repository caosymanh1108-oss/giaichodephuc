import { getGeometry } from '../cube/CubeGeometry';
import { Move } from '../cube/CubeMoveEngine';
import { getLayout } from '../cube/CubePieces';
import { CubeState } from '../cube/CubeState';
import { CycleLibrary, PieceSystem, commutator, solveOrbit } from './CommutatorLibrary';

/**
 * Center reduction for NxN (N >= 4).
 *
 * Centers split into orbits of 24 stickers (x-centers, +-centers, obliques ...);
 * pieces never leave their orbit. Each orbit is solved independently with pure
 * center 3-cycles  [ S U^a S', E ]  (S = inner slice, E = perpendicular inner
 * slice), conjugated by setup moves. Because every cycle is pure, solving one
 * orbit never disturbs another one, nor any edge or corner.
 */

interface CenterData { sys: PieceSystem; lib: CycleLibrary; orbits: number[][] }
const cache = new Map<number, CenterData>();

const orbitCache = new Map<number, number[][]>();

export function centerOrbits(n: number): number[][] {
  const hit = orbitCache.get(n);
  if (hit) return hit;
  const g = getGeometry(n);
  const lay = getLayout(n);
  const parent = new Int32Array(g.count).map((_, i) => i);
  const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  for (let idx = 0; idx < 3 * n; idx++) {
    const src = g.layerSrc[idx], dst = g.layerDst[idx][0];
    for (let k = 0; k < src.length; k++) parent[find(src[k])] = find(dst[k]);
  }
  const groups = new Map<number, number[]>();
  for (const s of lay.centers) {
    const r = find(s);
    const arr = groups.get(r) ?? [];
    arr.push(s);
    groups.set(r, arr);
  }
  const out = [...groups.values()];
  orbitCache.set(n, out);
  return out;
}

export function getCenterData(n: number): CenterData {
  const hit = cache.get(n);
  if (hit) return hit;
  const g = getGeometry(n);
  const lay = getLayout(n);
  const stickerToSlot = new Int16Array(g.count).fill(-1);
  const slotRep = new Int16Array(g.count);
  for (const s of lay.centers) { stickerToSlot[s] = s; slotRep[s] = s; }
  const sys: PieceSystem = { n, slotCount: g.count, stickerToSlot, slotRep, stickersPerSlot: 1 };
  const candidates: Move[][] = [];
  for (let k = 1; k <= n - 2; k++)
    for (const p of [1, 3] as const)
      for (const a of [1, 2, 3] as const)
        for (let j = 1; j <= n - 2; j++)
          for (const q of [1, 2, 3] as const) {
            const X: Move[] = [
              { axis: 0, lo: k, hi: k, turns: p },
              { axis: 1, lo: n - 1, hi: n - 1, turns: a },
              { axis: 0, lo: k, hi: k, turns: (4 - p) as 1 | 3 },
            ];
            candidates.push(commutator(X, [{ axis: 1, lo: j, hi: j, turns: q }]));
          }
  const lib = new CycleLibrary(sys, candidates);
  const data = { sys, lib, orbits: centerOrbits(n) };
  cache.set(n, data);
  return data;
}

export interface StageReport { moves: Move[]; cycles: number; notes: string[] }

export function solveCenters(work: CubeState, scheme: number[]): StageReport {
  const n = work.n;
  const g = work.g;
  const { lib, orbits } = getCenterData(n);
  const moves: Move[] = [];
  let cycles = 0;
  const st = work.stickers;
  for (const orbit of orbits) {
    cycles += solveOrbit(
      orbit,
      lib,
      (s) => st[s],
      (s) => scheme[g.face[s]],
      (seq) => { work.applyAll(seq); moves.push(...seq); },
    );
  }
  return { moves, cycles, notes: [`${orbits.length} center orbit${orbits.length === 1 ? '' : 's'}, ${cycles} pure 3-cycles`] };
}
