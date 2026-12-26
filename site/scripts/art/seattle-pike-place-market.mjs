// Pike Place Market in Seattle: the arcades along Pike Place.
// The market's signs and clock are registered trademarks, so they are left out on purpose. Please don't add them without the market's licence.
// Run with: node site/scripts/art/seattle-pike-place-market.mjs OUT_FOLDER
// Then put them on the map with npm run landmark. The commands are printed.
// The roofs and the canopy are measured in the 2021 laser scan of King County (USGS 3DEP, public domain), and the outlines are OpenStreetMap's.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { along, glb, mix, shape, sub, unit } from "./tools.mjs";

const { hypot, max, round } = Math;

// Points are [east, north] in meters from 47.6087, -122.3405, and heights are meters above the sea, as in the scan.
// The model's own spot is below the bluff, west of the arcade, where the map's ground is lowest. So nothing in it lies lower than that spot and is pulled down to the ground.
export const AT = [47.60865, -122.34138];
const OFF = [-66.06, -5.56], FOOT = 17.68, DEEP = 16.5;

const ROOF = "concrete #dedbd2", GREEN = "paint #3f6b57", ROOFGREEN = "paint #6e9079", EDGE = "metal #5c6664", BASE = "paint #2c3a34", WALL = "stone #cfc6b0", DARK = "paint #2b2a2b", TRIM = "paint #e9e4d4", GLASS = "glass #7d8f96", POST = "paint #34463e", UNIT = "metal #a9aba9";

/** A shape that takes east, north and a height above the sea. */
function site() {
  const s = shape(), p = ([e, n], z) => [e - OFF[0], z - FOOT, -(n - OFF[1])];
  const area = (r) => r.reduce((t, [x, y], i) => { const [a, b] = r[(i + 1) % r.length]; return t + x * b - a * y; }, 0) / 2, turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const ears = (ring) => {
    const left = ring.map((_, i) => i), out = [];
    while (left.length > 2) {
      const k = left.findIndex((i, j) => { const h = left.at(j - 1), l = left[(j + 1) % left.length], [a, b, c] = [ring[h], ring[i], ring[l]]; return turn(a, b, c) > 1e-9 && !left.some((o) => o !== h && o !== i && o !== l && turn(a, b, ring[o]) >= 0 && turn(b, c, ring[o]) >= 0 && turn(c, a, ring[o]) >= 0); });
      if (k < 0) { if (left.length < 5) break; throw new Error("This outline crosses itself"); }
      out.push([left.at(k - 1), left[k], left[(k + 1) % left.length]]); left.splice(k, 1);
    }
    return out;
  };
  const height = (z) => (typeof z === "function" ? z : () => z);
  const g = {
    s, p,
    /** A flat or sloping sheet. `down` is its underside. */
    sheet(m, ring, z, down = false) { const r = area(ring) < 0 ? [...ring].reverse() : ring, h = height(z); for (const t of ears(r)) { const q = (down ? [...t].reverse() : t).map((i) => p(r[i], h(r[i]))); s.tri(m, ...q); } },
    /** A wall along a line, seen from its right side when going from a to b. */
    wall(m, a, b, low, high) { const l = height(low), h = height(high); s.quad(m, p(a, l(a)), p(b, l(b)), p(b, h(b)), p(a, h(a))); },
    /** A slab: a roof, its underside and its edges. `open` lists the sides that have no edge. */
    slab(m, ring, low, high, { edge = m, under = edge, open = [] } = {}) { const r = area(ring) < 0 ? [...ring].reverse() : ring; g.sheet(m, r, high); if (under) g.sheet(under, r, low, true); r.forEach((a, i) => { if (!open.includes(i)) g.wall(edge, a, r[(i + 1) % r.length], low, high); }); },
    /** The part of an outline between two values of `f`. */
    cut(ring, f, from, to) {
      const half = (r, k) => r.flatMap((a, i) => { const b = r[(i + 1) % r.length], u = k(a), v = k(b), out = u >= 0 ? [a] : []; if ((u > 1e-9 && v < -1e-9) || (u < -1e-9 && v > 1e-9)) { const t = u / (u - v); out.push([mix(a[0], b[0], t), mix(a[1], b[1], t)]); } return out; });
      return half(half(ring, (q) => f(q) - from), (q) => to - f(q));
    },
    /** A post or beam between two points with heights. */
    bar(m, a, za, b, zb, w, h = w) { s.bar(m, p(a, za), p(b, zb), w, h); },
    /** A straight block on the line from a to b, `wide` across, centered. */
    block(m, a, b, wide, low, high) { const d = [b[0] - a[0], b[1] - a[1]], l = hypot(...d), n = [(d[1] / l) * wide / 2, (-d[0] / l) * wide / 2]; g.slab(m, [[a[0] + n[0], a[1] + n[1]], [b[0] + n[0], b[1] + n[1]], [b[0] - n[0], b[1] - n[1]], [a[0] - n[0], a[1] - n[1]]], low, high); },
  };
  return g;
}
/** A frame of its own: meters along a line and to its left. */
const frame = (o, to) => { const l = hypot(to[0] - o[0], to[1] - o[1]), u = [(to[0] - o[0]) / l, (to[1] - o[1]) / l]; return { at: (s, t) => [o[0] + u[0] * s - u[1] * t, o[1] + u[1] * s + u[0] * t], s: ([e, n]) => (e - o[0]) * u[0] + (n - o[1]) * u[1], t: ([e, n]) => (n - o[1]) * u[0] - (e - o[0]) * u[1] }; };

// ---- Two directions ----
/** Along Pike Place, from the Leland Hotel to the northwest. t runs from the street into the building. */
const P = frame([-29.1, 5.9], [-86.9, 57.7]);
/** Along the south part of the arcade, from the bluff to Pike Street. t runs from its south wall to the hotel. */
const Q = frame([-42.4, -34.1], [-42.4 + 0.84863337, -34.1 + 0.52898147]);

// ---- Measured heights ----
const STREET = [[-14, 35.51], [4, 35.33], [16, 35.13], [28, 34.94], [40, 34.75], [52, 34.54], [64, 34.35], [76, 34.13], [88, 33.84], [100, 33.71], [118, 33.4], [136, 33.2], [154, 32.96], [172, 32.7], [200, 32.3]];
const LIP = [[-14, 39.56], [-8, 39.44], [4, 39.07], [10, 39.1], [22, 38.87], [34, 38.69], [46, 38.48], [58, 38.28], [70, 38.11], [78, 37.95]], CANOPY = [[-14, 39.3], [-8, 39.06], [4, 38.89], [16, 38.68], [28, 38.49], [40, 38.31], [52, 38.11], [64, 37.91], [78, 37.7]];
const FRONT = [[0, 41.08], [10, 40.91], [22, 40.7], [34, 40.52], [46, 40.29], [58, 40.12], [70, 39.99], [78, 39.93]], TOP = [[0, 40.85], [4, 40.72], [10, 40.47], [22, 40.24], [34, 40.07], [46, 39.88], [58, 39.69], [70, 39.53], [78, 39.45]];
const SOUTH = [[0, 37.22], [5.5, 37.2], [30, 39.3], [40, 39.42], [47, 39.95]];

export function market() {
  const g = site(), { s } = g;

  // The part along Pike Place. Its flat roof falls a little toward the bluff, behind a low wall.
  const main = [[-29.1, 5.9], [-86.9, 57.7], [-91.1, 54], [-93.5, 51.8], [-90, 46], [-77.7, 26.3], [-75.3, 27.5], [-55.6, -4.7], [-53.5, -8.1], [-36.1, 1.9]];
  const roof = (q) => along(TOP, P.s(q)) - 0.045 * max(0, P.t(q) - 0.8);
  const box = [P.at(24.6, 11.7), P.at(49.6, 11.7), [-75.3, 27.5], P.at(24.6, 22)];
  for (const [a, b] of [[-5, 10], [10, 22], [22, 34], [34, 46], [46, 58], [58, 79]]) g.sheet(ROOF, g.cut(main, P.s, a, b), roof);
  main.forEach((a, i) => {
    const b = main[(i + 1) % main.length], front = i === 0, d = unit(sub(b, a)), n = [-d[1] * 0.3, d[0] * 0.3], top = front ? (q) => along(FRONT, P.s(q)) : (q) => roof(q) + 0.55, inner = [a, b].map((q) => [q[0] + n[0], q[1] + n[1]]);
    g.sheet(front ? EDGE : TRIM, [a, b, inner[1], inner[0]], top); g.wall(TRIM, inner[1], inner[0], (q) => roof(q) - 0.1, top);
    g.wall(front ? TRIM : WALL, a, b, front ? (q) => along(CANOPY, P.s(q)) - 0.35 : DEEP, top);
  });
  // Toward the water the scan shows ledges on this wall at five heights. No open photo shows its windows, so there are none.
  for (const i of [4, 6]) { const a = main[i], b = main[i + 1], w = frame(a, b), l = hypot(b[0] - a[0], b[1] - a[1]); for (const z of [24.2, 27.7, 31, 35.6, 38.2]) g.slab(TRIM, [w.at(0.3, -0.35), w.at(l - 0.3, -0.35), w.at(l - 0.3, 0), w.at(0.3, 0)], z - 0.15, z + 0.05, { under: null }); }
  // The higher room at the back, and the largest machines on the roof.
  g.slab(WALL, box, 39.6, 43.6, { under: null }); g.slab("metal #5d9184", box, 43.6, 43.9, { under: null }); g.sheet(ROOF, box, 43.92);
  for (const [a, b, c, d, high] of [[8.2, 11, 13, 22.5, 43.1], [13.8, 16, 15.5, 23.5, 43.3], [61.8, 64, 2.4, 9.4, 41.9]]) g.slab(UNIT, [P.at(a, c), P.at(b, c), P.at(b, d), P.at(a, d)], 39.4, high, { under: null });

  // The canopy over the sidewalk. Its outer edge tips up.
  const edge = [[-11, -3.4], [5.1, -3.3], [6.2, -4.3], [29, -4.2], [49.8, -3.8], [50.7, -2.8], [77.4, -3.1]], ins = (x) => along(edge, x) + 1.3;
  const steps = [-11, 0, 5.1, 6.2, 16, 29, 40, 49.8, 50.7, 64, 77.4];
  for (let i = 0; i + 1 < steps.length; i++) {
    const [a, b] = [steps[i], steps[i + 1]], z = (list) => (q) => along(list, P.s(q)), row = (t0, t1, l0, l1) => { const f = (q) => mix(along(l0, P.s(q)), along(l1, P.s(q)), (P.t(q) - t0(P.s(q))) / (t1(P.s(q)) - t0(P.s(q)) || 1)), ring = [P.at(a, t0(a)), P.at(b, t0(b)), P.at(b, t1(b)), P.at(a, t1(a))]; g.sheet(ROOF, ring, f); g.sheet(TRIM, ring, (q) => f(q) - 0.3, true); };
    const out = (x) => along(edge, x);
    row(out, ins, LIP, CANOPY); row(ins, () => 0, CANOPY, CANOPY);
    g.wall(EDGE, P.at(a, out(a)), P.at(b, out(b)), (q) => z(LIP)(q) - 0.7, z(LIP));
  }
  const post = (q, high) => g.bar(POST, q, 27, q, high, 0.3);
  // The stall fronts under the canopy's edge, as an open photo shows them: green boards with a row of small white windows above. In the middle they are short, with dark gaps between them.
  const front = (a, b) => {
    const at = (x, o = 0) => P.at(x, along(edge, x) + 0.35 - o), low = (q) => along(STREET, P.s(q)), n = max(1, round((b - a) / 3.1)), cuts = [a, ...edge.map(([x]) => x).filter((x) => x > a + 0.05 && x < b - 0.05), b];
    for (let i = 0; i + 1 < cuts.length; i++) { const u = at(cuts[i]), v = at(cuts[i + 1]); g.wall(BASE, u, v, 27, low); g.wall(GREEN, u, v, low, (q) => low(q) + 2); g.wall(GLASS, u, v, (q) => low(q) + 2, (q) => low(q) + 2.95); }
    for (const [z, h] of [[2.02, 0.12], [2.9, 0.12]]) for (let i = 0; i + 1 < cuts.length; i++) { const u = at(cuts[i], 0.03), v = at(cuts[i + 1], 0.03); g.bar(TRIM, u, low(u) + z, v, low(v) + z, 0.08, h); }
    for (let i = 0; i <= n; i++) { const q = at(a + ((b - a) * i) / n, 0.03); g.bar(TRIM, q, low(q) + 2, q, low(q) + 2.95, 0.1, 0.12); }
    for (const x of [a, b]) g.wall(GREEN, ...(x === a ? [P.at(x, -0.6), at(x)] : [at(x), P.at(x, -0.6)]), 27, (q) => low(q) + 2.95);
  };
  for (const [a, b] of [[-10.8, 4.9], [10.6, 12], [13.7, 15.1], [17.3, 18.7], [21.2, 22.6], [25, 26.4], [30, 31.4], [33.9, 35.3], [37.7, 39.1], [41.6, 43], [46.8, 48.2], [50.8, 73.6]]) front(a, b);
  // Inside it is dark.
  g.wall(DARK, P.at(-1, 2.2), P.at(77.6, 2.2), 25, 40);

  // The south part, and the canopy at the corner of Pike Street.
  const south = [Q.at(0.6, -0.3), Q.at(29.6, -0.3), Q.at(29.6, -8.2), [-6.2, -23.7], [-3.2, -21.8], [1.9, -18.8], [3.4, -17.8], [-0.1, -14.2], [-1.9, -12.3], [-3.7, -9.5], [-4.9, -9.8], [-5.7, -9.8], [-6.6, -9.4], [-9.6, -6.8], [-16.6, -0.6], [-18.5, 1], [-20.9, -1.3], [-15.9, -5.8], [-45.9, -24.5], [-47.7, -25.6]];
  const low = (q) => along(SOUTH, Q.s(q));
  for (const [a, b] of [[-3, 5.5], [5.5, 30], [30, 40], [40, 60]]) { const part = g.cut(south, Q.s, a, b); g.sheet(ROOF, part, low); if (a >= 30) g.sheet(TRIM, part, (q) => low(q) - 0.3, true); }
  south.forEach((a, i) => { const b = south[(i + 1) % south.length]; if (i === 0 || i === south.length - 1) g.wall(WALL, a, b, DEEP, (q) => low(q) + 0.1); else g.wall(i > 3 && i < 16 ? EDGE : WALL, a, b, (q) => low(q) - 0.45, (q) => low(q) + (i > 3 && i < 16 ? 0.1 : 0)); });
  g.wall(DARK, Q.at(31, -8.3), Q.at(31, 9), 25, 39.3); g.wall(WALL, Q.at(29.6, -0.3), Q.at(29.6, -8.2), 25, 39.3);
  for (const q of [[2.6, -17.9], [-1, -13.8], [-4.2, -10.4], [-9.4, -7.2], [-13.2, -3.7], [-17, -0.2]]) post(q, 39.4);
  // The plain board on the canopy's edge toward Pike Place. Its place and height are in the scan.
  const B = frame([-9.2, -7.15], [-17.25, -0.02]);
  g.slab(TRIM, [B.at(0, -0.27), B.at(10.75, -0.27), B.at(10.75, -0.15), B.at(0, -0.15)], 39.25, 40.75);
  return g;
}

// ---- The North Arcade ----
// One long gable along Pike Place. South of the 97 m mark its ridge bends toward the bluff. Each row holds, from the street to the bluff, [t, height] of the front edge, the foot of the roof, its ridge, the back foot and the back edge.
const GABLE = [
  [77.4, [-3.1, 37.55], [3.9, 37.5], [6.9, 39.05], [8.6, 38.2], [8.9, 38.1]], [80.5, [-3, 37.45], [3, 37.5], [5.9, 38.95], [8.2, 37.6], [8.4, 37.5]], [84, [-2.95, 37.4], [1.6, 37.45], [4.6, 38.9], [7.2, 37.45], [7.5, 37.4]],
  [87.5, [-2.9, 37.3], [0.4, 37.4], [3.4, 38.85], [6.1, 37.35], [7, 37.3]], [91, [-2.8, 37.2], [-0.6, 37.35], [2.4, 38.8], [5.1, 37.3], [7, 37.25]], [94.5, [-2.75, 37.15], [-1.5, 37.35], [1.65, 38.75], [4.4, 37.25], [7, 37.25]], [97.5, [-2.7, 37.1], [-2, 37.2], [1.2, 38.75], [4, 37.25], [7, 37.25]],
  [118, [-2.5, 36.65], [-2.2, 36.8], [1.2, 38.5], [4.2, 36.9], [7.2, 37]], [142, [-2.3, 36.2], [-2, 36.35], [1.35, 38], [4.4, 36.5], [7.4, 36.5]], [164, [-2, 35.95], [-1.8, 36.05], [1.55, 37.65], [4.6, 36.1], [7.6, 36.05]], [181.6, [-1.75, 35.8], [-1.6, 35.9], [1.65, 37.4], [4.75, 35.9], [8.1, 35.8]], [183.7, [-1.75, 35.75], [-1.6, 35.85], [1.7, 37.35], [4.8, 35.8], [5.3, 35.8]], [199.8, [-1.6, 35.45], [-1.5, 35.55], [1.8, 37], [4.7, 35.6], [5, 35.6]],
];
export function north() {
  const g = site(), { s } = g, quad = (m, a, b, c, d) => s.quad(m, d, c, b, a), at = (x, [t, z]) => g.p(P.at(x, t), z), fan = (m, ...q) => { for (let i = 1; i + 1 < q.length; i++) s.tri(m, ...[q[0], q[i], q[i + 1]].map(([e, z]) => g.p(e, z))); };
  for (let i = 0; i + 1 < GABLE.length; i++) {
    const [[a, ...u], [b, ...v]] = [GABLE[i], GABLE[i + 1]];
    for (let k = 0; k < 4; k++) { quad(k === 1 || k === 2 ? ROOFGREEN : ROOF, at(b, v[k]), at(a, u[k]), at(a, u[k + 1]), at(b, v[k + 1])); const d = ([t, z]) => [t, z - 0.25]; quad(TRIM, at(a, d(u[k])), at(b, d(v[k])), at(b, d(v[k + 1])), at(a, d(u[k + 1]))); }
    // The green edge toward the street, and the wall over the bluff.
    const d = ([t, z], k = 0.4) => [t, z - k];
    quad(EDGE, at(b, d(v[0])), at(a, d(u[0])), at(a, u[0]), at(b, v[0]));
    if (a < 142 || a > 163) quad(WALL, at(a, [u[4][0], DEEP]), at(b, [v[4][0], DEEP]), at(b, v[4]), at(a, u[4]));
  }
  // The far end.
  const [x, ...e] = GABLE.at(-1); for (let k = 0; k < 4; k++) quad(WALL, at(x, [e[k + 1][0], 26]), at(x, [e[k][0], 26]), at(x, e[k]), at(x, e[k + 1]));
  // The wing that crosses over Western Avenue, with a gable of its own. The scan can't see how deep it is.
  const J = [P.at(151, 1.4), 37.85], R = [P.at(159.3, 21.7), 37.7], W1 = [P.at(142.5, 8.7), 36.4], W2 = [P.at(149.4, 21.6), 36.1], E1 = [P.at(160.3, 5.2), 36.15], E2 = [P.at(168, 21.7), 36.2], F1 = [P.at(164.2, 7.6), 36.1], F2 = [P.at(171, 21.9), 36.1], A = [P.at(142, 4.6), 36.5];
  fan(ROOFGREEN, J, R, W2, W1, A); fan(ROOFGREEN, J, E1, E2, R); fan(ROOF, E1, F1, F2, E2); fan(ROOF, E1, [P.at(164, 4.6), 36.1], F1);
  for (const [a, b] of [[W2, W1], [F1, F2]]) g.wall(WALL, a[0], b[0], 32, (q) => (q === a[0] ? a[1] : b[1]));
  g.sheet(WALL, [W1[0], W2[0], F2[0], F1[0]], 32, true);
  // Posts along the street, and the dark inside.
  for (let y = 78.2; y < 199; y += 3.2) { const [t, z] = GABLE.reduce((b, r, i) => { const n = GABLE[i + 1]; return n && y >= r[0] && y <= n[0] ? [0, 1].map((k) => mix(r[1][k], n[1][k], (y - r[0]) / (n[0] - r[0]))) : b; }, [0, 0]); g.bar(POST, P.at(y, t + 0.3), 25, P.at(y, t + 0.3), z - 0.3, 0.3); }
  g.wall(DARK, P.at(77.5, 1.8), P.at(199.7, 1.8), 25, 36.9);
  return g;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const out = process.argv[2] ?? "models";
  mkdirSync(out, { recursive: true });
  for (const [name, building, make, replaces, notes] of [
    ["Pike Place Market", "w231357660", market, "w1271653801,w1275882970",
      "Drawn for OpenCities. Roofs, canopy and the plain board at the corner are measured in the 2021 laser scan (USGS 3DEP). Stall fronts and colors are read from a Wikimedia Commons photo, 'Pike Place Market from West Edge Tower' by SounderBruce (CC BY-SA 4.0). Post spots are estimated. The market's signs and clock are left out on purpose, because they are registered trademarks. Walls on the water side are plain: no open photo showed their windows. The map's ground is up to 5 m too low here, so posts and fronts reach further down. Plants, roof pipes and the bronze pig are left out."],
    ["Pike Place Market North Arcade", "w231357659", north, "",
      "Drawn for OpenCities. The gable and the wing over Western Avenue are measured in the 2021 laser scan (USGS 3DEP), and colors are read from a Wikimedia Commons photo, 'Pike Place Market from West Edge Tower' by SounderBruce (CC BY-SA 4.0). The market's sign is left out on purpose, because it is a registered trademark. The posts' spacing is estimated, and so is the wing's underside, which the scan can't see. The wing's small windows, stalls, goods and the fish on the roof are left out. The map's ground is up to 5 m too low here, so posts reach further down."],
  ]) {
    const g = make(), file = join(out, `${name.toLowerCase().replaceAll(" ", "-")}.glb`), count = [...g.s.sets.values()].reduce((t, p) => t + p.length / 9, 0);
    writeFileSync(file, glb(g.s));
    console.log(`${count} triangles`); console.log(`npm run landmark -- places/us/seattle ${file} --building ${building} ${replaces && `--replaces ${replaces} `}--at="${AT.join(", ")}" --name "${name}" --by SadeekFarhan21 --license MIT --credit "OpenCities, original landmark shapes" --notes "${notes}" --source https://github.com/william-wei-zhu/opencities/blob/main/site/scripts/art/seattle-pike-place-market.mjs`);
  }
}
