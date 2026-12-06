import { CubeState } from '../cube/CubeState';
import { CORNER_FACELETS3, EDGE_FACELETS3 } from '../cube/CubePieces';
import { Move } from '../cube/CubeMoveEngine';

/**
 * Cubie-level 3x3 representation (Kociemba conventions, "replaced-by" model):
 * cp[i] = corner piece sitting at position i, co[i] its twist (0..2),
 * ep/eo likewise for the 12 edges.
 */
export class CubieCube {
  cp = new Int8Array([0, 1, 2, 3, 4, 5, 6, 7]);
  co = new Int8Array(8);
  ep = new Int8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  eo = new Int8Array(12);

  clone(): CubieCube {
    const c = new CubieCube();
    c.cp.set(this.cp); c.co.set(this.co); c.ep.set(this.ep); c.eo.set(this.eo);
    return c;
  }

  /** this := this * m (apply m after this) */
  multiply(m: CubieCube) {
    const cp = new Int8Array(8), co = new Int8Array(8), ep = new Int8Array(12), eo = new Int8Array(12);
    for (let i = 0; i < 8; i++) {
      cp[i] = this.cp[m.cp[i]];
      co[i] = (this.co[m.cp[i]] + m.co[i]) % 3;
    }
    for (let i = 0; i < 12; i++) {
      ep[i] = this.ep[m.ep[i]];
      eo[i] = (this.eo[m.ep[i]] + m.eo[i]) % 2;
    }
    this.cp = cp; this.co = co; this.ep = ep; this.eo = eo;
  }

  isSolved(): boolean {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }
}

/**
 * Build a cubie cube from 54 facelets given as face labels (0..5 = U R F D L B
 * meaning "this sticker belongs to face X when solved"). Throws on invalid pieces.
 */
export function cubieFromFacelets(fl: ArrayLike<number>): CubieCube {
  const c = new CubieCube();
  const at = (f: number, k: number) => fl[f * 9 + k];
  for (let i = 0; i < 8; i++) {
    const col = CORNER_FACELETS3[i].map(([f, k]) => at(f, k));
    const ori = col.findIndex((x) => x === 0 || x === 3);
    if (ori < 0) throw new Error('invalid corner at ' + i);
    const a = col[ori], b = col[(ori + 1) % 3], d = col[(ori + 2) % 3];
    const j = CORNER_FACELETS3.findIndex((p) => p[0][0] === a && p[1][0] === b && p[2][0] === d);
    if (j < 0) throw new Error('invalid corner colors at ' + i);
    c.cp[i] = j; c.co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    const a = at(...EDGE_FACELETS3[i][0]), b = at(...EDGE_FACELETS3[i][1]);
    let found = false;
    for (let j = 0; j < 12; j++) {
      const p = EDGE_FACELETS3[j];
      if (p[0][0] === a && p[1][0] === b) { c.ep[i] = j; c.eo[i] = 0; found = true; break; }
      if (p[0][0] === b && p[1][0] === a) { c.ep[i] = j; c.eo[i] = 1; found = true; break; }
    }
    if (!found) throw new Error('invalid edge at ' + i);
  }
  return c;
}

export function faceletsFromCubie(c: CubieCube): number[] {
  const fl = new Array(54).fill(-1);
  for (let f = 0; f < 6; f++) fl[f * 9 + 4] = f;
  for (let i = 0; i < 8; i++) {
    const piece = CORNER_FACELETS3[c.cp[i]];
    for (let k = 0; k < 3; k++) {
      const [f, idx] = CORNER_FACELETS3[i][(k + c.co[i]) % 3];
      fl[f * 9 + idx] = piece[k][0];
    }
  }
  for (let i = 0; i < 12; i++) {
    const piece = EDGE_FACELETS3[c.ep[i]];
    for (let k = 0; k < 2; k++) {
      const [f, idx] = EDGE_FACELETS3[i][(k + c.eo[i]) % 2];
      fl[f * 9 + idx] = piece[k][0];
    }
  }
  return fl;
}

/** Face quarter-turn moves as NxN engine moves on a cube of size n. index = face (U R F D L B). */
export function faceMove(face: number, power: number, n: number): Move {
  const axis = [1, 0, 2, 1, 0, 2][face] as 0 | 1 | 2;
  const positive = face < 3;
  const turns = (positive ? power : (4 - power) % 4) as 1 | 2 | 3;
  const layer = positive ? n - 1 : 0;
  return { axis, lo: layer, hi: layer, turns };
}

/**
 * The 18 face moves as cubie cubes, derived from the real sticker engine so the
 * cubie model can never drift out of sync with the move engine.
 * index = face*3 + (power-1)
 */
export const MOVE_CUBES: CubieCube[] = (() => {
  const out: CubieCube[] = [];
  for (let f = 0; f < 6; f++)
    for (let p = 1; p <= 3; p++) {
      const s = new CubeState(3).apply(faceMove(f, p, 3));
      out.push(cubieFromFacelets(s.stickers));
    }
  return out;
})();
