import { getGeometry } from './CubeGeometry';
import { CORNER_FACELETS3, EDGE_FACELETS3, faceOfColorMap, getLayout, getScheme, opposite, permParity, readCorners, wingId } from './CubePieces';
import { centerOrbits } from '../solver/CenterSolver';

/**
 * Physical-legality check of an arbitrary sticker assignment. Verifies that the
 * stickers form real pieces and that all invariants reachable by legal moves
 * hold (twist, flip and permutation parity on the 3x3 skeleton, piece
 * uniqueness for wings, center distribution per orbit).
 */

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  checks: { name: string; ok: boolean }[];
}

export function validateState(n: number, st: Uint8Array): ValidationResult {
  const g = getGeometry(n);
  const errors: string[] = [];
  const checks: { name: string; ok: boolean }[] = [];
  const check = (name: string, ok: boolean, msg?: string) => {
    checks.push({ name, ok });
    if (!ok && msg) errors.push(msg);
    return ok;
  };
  if (!check('size', st.length === g.count, `expected ${g.count} stickers, got ${st.length}`)) return { valid: false, errors, checks };
  const counts = new Array(6).fill(0);
  let badColor = false;
  for (const c of st) { if (c > 5) badColor = true; else counts[c]++; }
  if (!check('colors', !badColor && counts.every((c) => c === n * n), `each color must appear exactly ${n * n} times (got ${counts.join('/')})`))
    return { valid: false, errors, checks };

  const lay = getLayout(n);
  const scheme = getScheme(n, st);
  // The scheme must be a rotation (not a mirror image) of the reference scheme:
  // the URF triple read through it must be a real corner in the same cyclic order.
  const urf = [scheme[0], scheme[1], scheme[2]];
  const chiralOk = CORNER_FACELETS3.some((cf) => {
    const p = cf.map(([f]) => f);
    return [0, 1, 2].some((r) => p[r] === urf[0] && p[(r + 1) % 3] === urf[1] && p[(r + 2) % 3] === urf[2]);
  });
  const schemeOk = new Set(scheme).size === 6 && scheme.every((c, f) => scheme[(f + 3) % 6] === opposite(c)) && chiralOk;
  if (!check('scheme', schemeOk, 'center/reference colors do not form a valid color scheme')) return { valid: false, errors, checks };

  const corners = readCorners(n, st, scheme);
  const cornersOk = !!corners && new Set(corners.cp).size === 8;
  check('corners', cornersOk, 'corner stickers do not form 8 distinct real corners');
  let twistOk = false;
  if (corners) twistOk = corners.co.reduce((a, b) => a + b, 0) % 3 === 0;
  check('corner twist', cornersOk && twistOk, 'a corner is twisted (twist sum is not a multiple of 3)');

  if (lay.midges) {
    const fo = faceOfColorMap(scheme);
    const ep: number[] = [], eo: number[] = [];
    let ok = true;
    for (let i = 0; i < 12; i++) {
      const a = fo[st[lay.midges[i][0]]], b = fo[st[lay.midges[i][1]]];
      const j = EDGE_FACELETS3.findIndex((p) => (p[0][0] === a && p[1][0] === b) || (p[0][0] === b && p[1][0] === a));
      if (j < 0) { ok = false; break; }
      ep.push(j); eo.push(EDGE_FACELETS3[j][0][0] === a ? 0 : 1);
    }
    ok = ok && new Set(ep).size === 12;
    check('edges', ok, 'middle edge stickers do not form 12 distinct real edges');
    check('edge flip', ok && eo.reduce((a, b) => a + b, 0) % 2 === 0, 'an edge is flipped (flip parity is odd)');
    check('permutation parity', ok && cornersOk && permParity(ep) === permParity(corners!.cp), 'corner/edge permutation parity mismatch (two pieces swapped)');
  }

  if (n >= 4) {
    let wingsOk = true;
    const byOrbit = new Map<number, Set<number>>();
    for (const w of lay.wings) {
      const c1 = st[w.s1], c2 = st[w.s2];
      if (c1 === c2 || c1 === opposite(c2)) { wingsOk = false; break; }
      const set = byOrbit.get(w.orbit) ?? new Set<number>();
      set.add(wingId(w, c1, c2));
      byOrbit.set(w.orbit, set);
    }
    if (wingsOk) for (const s of byOrbit.values()) if (s.size !== 24) wingsOk = false;
    check('wings', wingsOk, 'edge wings are not a set of distinct real wing pieces');

    let centersOk = true;
    for (const orbit of centerOrbits(n)) {
      const cc = new Array(6).fill(0);
      for (const s of orbit) cc[st[s]]++;
      if (cc.some((c) => c * 6 !== orbit.length)) centersOk = false;
    }
    check('centers', centersOk, 'center pieces are not distributed like real center orbits');
  }
  return { valid: errors.length === 0, errors, checks };
}
