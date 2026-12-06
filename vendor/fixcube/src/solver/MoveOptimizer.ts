import { Move, groupWide, optimizeMoves } from '../cube/CubeMoveEngine';

/**
 * Move optimizer: merges and cancels consecutive turns of the same layer
 * (same-axis turns commute, so whole same-axis runs are folded), then regroups
 * adjacent layers turned together into wide moves for display/animation.
 */
export function optimize(n: number, moves: Move[]): Move[] {
  return groupWide(n, optimizeMoves(moves));
}

