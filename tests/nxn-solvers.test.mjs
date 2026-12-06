import assert from "node:assert/strict";
import test from "node:test";
import { CubeState, getLayout, solveCube } from "../dist/solver-core.mjs";

function scramble(n) {
  let seed = 0x9e3779b9 + n;
  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed;
  };
  const moves = [];
  for (let index = 0; index < 20; index += 1) {
    const axis = next() % 3;
    const lo = n < 4 ? (next() % 2) * (n - 1) : next() % (n - 1);
    const hi = n < 4 ? lo : Math.min(n - 1, lo + (next() % 2));
    moves.push({ axis, lo, hi, turns: (next() % 3) + 1 });
  }
  return new CubeState(n).applyAll(moves);
}

for (const n of [2, 3, 4, 5]) {
  test(`solves and replay-verifies a legal ${n}×${n} scramble`, () => {
    const state = scramble(n);
    assert.equal(state.isSolved(), false);

    const result = solveCube(state);

    assert.equal(result.n, n);
    assert.equal(result.verified, true);
    assert.equal(state.clone().applyAll(result.moves).isSolved(), true);
  });
}

test("rejects an impossible color count instead of returning a solution", () => {
  const state = new CubeState(5);
  state.stickers[0] = 1;
  assert.throws(() => solveCube(state), /Illegal cube state/);
});

test("rejects a color-balanced but physically impossible twisted corner", () => {
  const state = new CubeState(5);
  const [a, b, c] = getLayout(5).corners[0];
  const firstColor = state.stickers[a];
  state.stickers[a] = state.stickers[b];
  state.stickers[b] = state.stickers[c];
  state.stickers[c] = firstColor;

  assert.throws(() => solveCube(state), /Illegal cube state/);
});
