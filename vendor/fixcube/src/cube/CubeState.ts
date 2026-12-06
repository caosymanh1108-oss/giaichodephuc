import { getGeometry, Geometry } from './CubeGeometry';
import { Move, applyMoveRaw } from './CubeMoveEngine';

/**
 * Logical NxN cube: one color (0..5) per sticker. Color c is the color the
 * face with index c (U R F D L B) has in the solved state.
 * Rendering never mutates this; the camera never touches it.
 */
export class CubeState {
  readonly n: number;
  readonly g: Geometry;
  stickers: Uint8Array;

  constructor(n: number, stickers?: Uint8Array) {
    if (n < 2 || n > 10) throw new Error('cube size must be 2..10');
    this.n = n;
    this.g = getGeometry(n);
    if (stickers) {
      if (stickers.length !== this.g.count) throw new Error('sticker array has wrong length');
      this.stickers = new Uint8Array(stickers);
    } else {
      this.stickers = new Uint8Array(this.g.count);
      this.reset();
    }
  }

  reset() {
    const nn = this.n * this.n;
    for (let i = 0; i < this.g.count; i++) this.stickers[i] = Math.floor(i / nn);
  }

  clone(): CubeState {
    return new CubeState(this.n, this.stickers);
  }

  apply(m: Move): this {
    if (m.lo < 0 || m.hi >= this.n || m.lo > m.hi) throw new Error('move out of range');
    applyMoveRaw(this.g, this.stickers, m);
    return this;
  }

  applyAll(ms: Move[]): this {
    for (const m of ms) this.apply(m);
    return this;
  }

  /** Solved = every face shows a single uniform color (any orientation of the whole cube). */
  isSolved(): boolean {
    const nn = this.n * this.n;
    const seen = new Set<number>();
    for (let f = 0; f < 6; f++) {
      const c = this.stickers[f * nn];
      for (let i = 1; i < nn; i++) if (this.stickers[f * nn + i] !== c) return false;
      seen.add(c);
    }
    return seen.size === 6;
  }

  faceColors(f: number): number[] {
    const nn = this.n * this.n;
    return Array.from(this.stickers.subarray(f * nn, f * nn + nn));
  }

  equals(o: CubeState): boolean {
    if (o.n !== this.n) return false;
    for (let i = 0; i < this.stickers.length; i++) if (this.stickers[i] !== o.stickers[i]) return false;
    return true;
  }
}
