import { Move } from '../cube/CubeMoveEngine';
import { faceOfColorMap, getLayout, getScheme, EDGE_FACELETS3, CORNER_FACELETS3 } from '../cube/CubePieces';
import { CubeState } from '../cube/CubeState';
import { validateState } from '../cube/CubeValidator';
import { solveCenters } from './CenterSolver';
import { cubieFromFacelets, faceMove } from './CubieCube';
import { pairEdges } from './EdgePairingSolver';
import { optimize } from './MoveOptimizer';
import { analyzeParity, fixOllParity } from './ParitySolver';
import { solve2x2 } from './Solver2x2';
import { solveFacelets, verifyCubie } from './Solver3x3';

/**
 * Solver front-end for every size.
 *   2x2      optimal IDA* (Solver2x2)
 *   3x3      Kociemba two-phase (Solver3x3)
 *   4x4+     reduction: parity analysis -> centers -> edge pairing -> 3x3 solve
 *
 * The solver only ever reads the current sticker state; it has no access to
 * the scramble or the move history.
 */

export type StageId = 'validate' | 'parity' | 'centers' | 'edges' | 'reduce' | 'solve3' | 'solve2';

export interface SolveStage {
  id: StageId;
  label: string;
  moves: Move[];
  notes: string[];
  ms: number;
}

export interface SolveResult {
  n: number;
  moves: Move[]; // the full optimized solution
  stages: SolveStage[]; // per-stage optimized moves (concatenation == moves)
  verified: boolean;
  ms: number;
  rawCount: number;
}

export type ProgressFn = (stage: StageId, label: string) => void;

/** Reduced 3x3 facelets (face labels) of a reduced NxN state. */
export function reducedFacelets(work: CubeState, scheme: number[]): number[] {
  const n = work.n;
  const st = work.stickers;
  const lay = getLayout(n);
  const fo = faceOfColorMap(scheme);
  const fl = new Array(54).fill(-1);
  for (let f = 0; f < 6; f++) fl[f * 9 + 4] = f;
  CORNER_FACELETS3.forEach((c, i) => c.forEach(([f, k], j) => (fl[f * 9 + k] = fo[st[lay.corners[i][j]]])));
  EDGE_FACELETS3.forEach((e, i) => {
    let s1: number, s2: number;
    if (lay.midges) [s1, s2] = lay.midges[i];
    else {
      const w = lay.wings.find((w) => w.edge === i && w.t === 1)!;
      s1 = w.s1; s2 = w.s2;
    }
    fl[e[0][0] * 9 + e[0][1]] = fo[st[s1]];
    fl[e[1][0] * 9 + e[1][1]] = fo[st[s2]];
  });
  return fl;
}

function kociembaToMoves(sol: number[], n: number): Move[] {
  return sol.map((m) => faceMove((m / 3) | 0, (m % 3) + 1, n));
}

export function solveCube(input: CubeState, onProgress?: ProgressFn): SolveResult {
  const t0 = performance.now();
  const n = input.n;
  const stages: SolveStage[] = [];
  const work = input.clone();
  let tStage = performance.now();
  const push = (id: StageId, label: string, moves: Move[], notes: string[]) => {
    const now = performance.now();
    stages.push({ id, label, moves: optimize(n, moves), notes, ms: now - tStage });
    tStage = now;
  };

  onProgress?.('validate', 'Validating state');
  const v = validateState(n, input.stickers);
  if (!v.valid) throw new Error('Illegal cube state: ' + v.errors.join('; '));

  if (n === 2) {
    onProgress?.('solve2', 'IDA* search');
    const r = solve2x2(work);
    work.applyAll(r.moves);
    push('solve2', '2x2 optimal IDA*', r.moves, [`${r.nodes} nodes searched`, 'optimal in half-turn metric']);
  } else if (n === 3) {
    onProgress?.('solve3', 'Two-phase search');
    const scheme = getScheme(3, work.stickers);
    const fo = faceOfColorMap(scheme);
    const fl = Array.from(work.stickers, (c) => fo[c]);
    const ms = kociembaToMoves(solveFacelets(fl), 3);
    work.applyAll(ms);
    push('solve3', 'Kociemba two-phase', ms, [`${ms.length} moves (HTM)`]);
  } else {
    const scheme = getScheme(n, work.stickers);
    onProgress?.('parity', 'Parity analysis');
    const pa = analyzeParity(work, scheme);
    const pm = fixOllParity(work, pa.oddOrbits);
    const pnotes: string[] = [];
    if (pa.oddOrbits.length) pnotes.push(`OLL parity: odd wing orbit${pa.oddOrbits.length > 1 ? 's' : ''} at layer ${pa.oddOrbits.map((o) => o + 1).join(', ')} -> one slice turn each`);
    else pnotes.push('no OLL parity');
    if (n % 2 === 0) pnotes.push(pa.pllParity ? 'PLL parity: odd corners -> UF/UB dedges swapped while pairing' : 'no PLL parity');
    else pnotes.push('odd cube: midges fix edge permutation');
    push('parity', 'Parity correction', pm, pnotes);

    onProgress?.('centers', 'Solving centers');
    const c = solveCenters(work, scheme);
    push('centers', 'Centers', c.moves, c.notes);

    onProgress?.('edges', 'Pairing edges');
    const e = pairEdges(work, pa.target);
    push('edges', 'Edge pairing', e.moves, e.notes);

    onProgress?.('reduce', 'Reducing to 3x3');
    const fl = reducedFacelets(work, scheme);
    const reducedErr = verifyCubie(cubieFromFacelets(fl));
    if (reducedErr) throw new Error('reduction produced an illegal 3x3: ' + reducedErr);
    push('reduce', 'Reduction to 3x3', [], ['centers solved, all edges paired', 'reduced 3x3 is legal (twist, flip, parity ok)']);

    onProgress?.('solve3', 'Solving reduced 3x3');
    const ms = kociembaToMoves(solveFacelets(fl), n);
    work.applyAll(ms);
    push('solve3', 'Reduced 3x3 (two-phase)', ms, [`${ms.length} outer-layer moves`]);
  }

  const rawCount = stages.reduce((a, s) => a + s.moves.length, 0);
  const moves = stages.flatMap((s) => s.moves);
  const check = input.clone().applyAll(moves);
  const verified = check.isSolved();
  if (!verified) throw new Error('internal error: solution did not solve the cube');
  return { n, moves, stages, verified, ms: performance.now() - t0, rawCount };
}
