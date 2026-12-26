// King Street Station in Seattle: an original shape, drawn from the 2021 King County laser scan (USGS 3DEP).
// The scan is dense enough to show window sills, piers and the clock dials: https://s3-us-west-2.amazonaws.com/usgs-lidar-public/WA_KingCo_1_2021/ept.json
// Materials, and which roofs belong to the station, are from OpenStreetMap: ways 4725281, 442511849 to 442511852 and 818056094, and relation 3009054.
// Run with: node site/scripts/art/seattle-king-street-station.mjs OUT_FOLDER
// Then put it on the map with npm run landmark. The command is printed.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { box, grow, lift, masonry, sides } from "./masonry.mjs";

const { PI, cos, sin, abs, max, min, round: near } = Math;

// Meters east and north of SPOT, before the whole station is turned by TURN. Heights are above the street and the tracks, which the scan has at 5.3 m above the sea.
const SPOT = [47.5985, -122.33], TURN = -1;
const BRICK = "brick #965b4a", ASHLAR = "ashlar #c9c3b5", STONE = "stone #ddd6c6", SHADE = "stone #c4bba8", TILE = "tile #59633c", PANE = "glass #2f3a42", IRON = "metal #39443d", GLAZED = "paint #b9c0bd", PAVING = "concrete #b9b4a8";

// ---- The station ----
// Its walls, cornices, roof planes and window sills are all in the scan. The corner pavilions stand 0.45 m out.
const E = 25.1, N = 19.2, S = -36.1, W = -16.35, IN_N = -12.55, IN_W = 1.95, OUT = 0.45, PAV = 5.4;
const PLAZA = 6.35, BASE = 6.85, SILL = 7.25, SILL2 = 11.2, CORNICE = 14.1, LEDGE = 15.3, PARAPET = 16.8, RIDGE = 23;
/** The edge of the main cornice. It runs straight past the pavilions. */
const EDGE = [[26.17, -37.19], [26.17, 20.28], [1.06, 20.28], [1.06, -11.5], [-17.45, -11.5], [-17.45, -37.19]];

/** A side with its two ends pushed out, as the walls stand: [from, to, out] along the side. */
const split = (f, a, b) => { const h = f.long / 2; return [...(a ? [[-h - OUT * a, -h + PAV, OUT]] : []), [a ? -h + PAV : -h, b ? h - PAV : h, 0], ...(b ? [[h - PAV, h + OUT * b, OUT]] : [])]; };

function station(k) {
  const { s } = k, plan = [[E, S], [E, N], [IN_W, N], [IN_W, IN_N], [W, IN_N], [W, S]], [east, north, west, court, front, south] = sides(plan);
  // Middle bays: how many, and where. Counted from the scan on the east and the two west sides, and estimated on the others.
  const walls = [[east, 1, 1, 10, 4.58], [north, 1, 1, 3, 4.1], [west, 1, 0, 4, 4.67], [court, 0, 1, 1, 0], [front, 1, 1, 3, 4.75], [south, 1, 1, 7, 4.4]];
  for (const [f, a, b, count, pitch] of walls) for (const [u0, u1, d] of split(f, a, b)) {
    const pavilion = d > 0, mid = (u0 + u1) / 2, at = pavilion ? [u0 < -f.long / 2 ? (u0 + OUT + u1) / 2 : (u0 + u1 - OUT) / 2] : f === west ? [0, 1, 2, 3].map((i) => u0 + 1.9 + i * pitch) : Array.from({ length: count }, (_, i) => mid + (i - (count - 1) / 2) * pitch);
    bay(k, f, u0, u1, d, at, pavilion);
  }
  // The main cornice, its frieze and the wall above it.
  k.ledge(STONE, plan, [[0, CORNICE - 0.55], [OUT + 0.02, CORNICE - 0.55], [OUT + 0.12, CORNICE - 0.5], [OUT + 0.12, CORNICE - 0.1], [0, CORNICE - 0.1]]);
  s.skin(STONE, [[-0.62, CORNICE - 0.1], [-0.55, CORNICE + 0.25], [-0.2, CORNICE + 0.5], [-0.06, LEDGE - 0.42], [0, LEDGE - 0.38], [0, LEDGE - 0.05], [-0.06, LEDGE], [-1, LEDGE + 0.06]].map(([e, y]) => lift(grow(EDGE, e), y)), { cap: false });
  s.skin(BRICK, [[-0.95, LEDGE], [-0.95, PARAPET - 0.25]].map(([e, y]) => lift(grow(EDGE, e), y)), { cap: false });
  s.skin(STONE, [[-0.95, PARAPET - 0.25], [-0.85, PARAPET - 0.2], [-0.85, PARAPET], [-2.1, PARAPET]].map(([e, y]) => lift(grow(EDGE, e), y)), { cap: false });
  roof(s);
}

/** Two rows of windows over a plain stone storey. The scan has every edge here: sills, bars, the ledge between the rows and the flat piers between the bays. The tops of the upper windows are read from few points. */
function bay(k, f, u0, u1, d, at, pavilion) {
  const half = pavilion ? 0.7 : 1.15, deep = pavilion ? 0.8 : 0.5, pane = (h, e) => k.pane(PANE, f, h.u0, h.u1, h.y0, h.y1, e), side = pavilion ? 0.25 : 0.06, all = at.map((u) => ({ u0: u - half, u1: u + half, y0: SILL, y1: 12.45, deep: side, fill: (h, e) => k.wall(BRICK, f, h.u0, h.u1, SILL, 12.45, e, [[SILL, 9.8], [SILL2, 12.45]].map(([y0, y1]) => ({ u0: h.u0, u1: h.u1, y0, y1, deep: deep - side, fill: pane }))) }));
  k.pane(ASHLAR, f, u0, u1, -0.6, PLAZA, d);
  k.block(STONE, f, u0, u1, PLAZA, BASE, d - 0.1, d + 0.3);
  k.wall(BRICK, f, u0, u1, BASE, CORNICE, d, all);
  if (pavilion) { const a = u0 < 0 ? u1 : u0; for (const y of [[-0.6, PLAZA, ASHLAR], [BASE, CORNICE, BRICK]]) { const q = [f.at(a, y[0], 0), f.at(a, y[0], d), f.at(a, y[1], d), f.at(a, y[1], 0)]; k.s.quad(y[2], ...(u0 < 0 ? q.reverse() : q)); } return; }
  for (const u of at) { k.pane(SHADE, f, u - half, u + half, 8.8, 9.05, d - 0.3); k.block(STONE, f, u - half - 0.15, u + half + 0.15, SILL - 0.2, SILL, d, d + 0.12); }
  k.block(STONE, f, u0, u1, 10.55, 10.95, d, d + 0.25);
  at.slice(1).forEach((u, i) => k.block(BRICK, f, (u + at[i]) / 2 - 0.55, (u + at[i]) / 2 + 0.55, BASE, CORNICE - 0.55, d, d + 0.2));
}

/** Hipped tile roofs over both wings, as six planes. */
function roof(s) {
  const y = PARAPET - 0.05, [e, n, w, so, wi, ni] = [24.07, 18.18, 3.16, -35.09, -15.35, -13.6], ce = (e + w) / 2, cn = (so + ni) / 2, h = (e - w) / 2, p = (u, v, t = y) => [u, t, -v];
  const a = p(ce, n - h, RIDGE), b = p(ce, cn, RIDGE), c = p(wi + h, cn, RIDGE);
  s.quad(TILE, p(e, so), p(e, n), a, b); s.tri(TILE, p(e, n), p(w, n), a); s.quad(TILE, p(w, n), p(w, ni), b, a);
  s.quad(TILE, p(w, ni), p(wi, ni), c, b); s.tri(TILE, p(wi, ni), p(wi, so), c); s.quad(TILE, p(wi, so), p(e, so), b, c);
  // Ridge tiles.
  for (const [q, r] of [[a, b], [b, c], [a, p(e, n)], [a, p(w, n)], [b, p(e, so)], [c, p(wi, so)], [c, p(wi, ni)]]) s.bar(TILE, q, r, 0.35, 0.25);
}

// ---- The clock tower ----
const TOWER = [-2.41, -8.54];
/** Half the width of the brick shaft, which narrows on the way up. */
const wide = (y) => 5.03 - 0.0095 * y;
const square = (h) => box(TOWER[0] - h, TOWER[0] + h, TOWER[1] - h, TOWER[1] + h);
const around = (k, m, steps, cap = false) => k.s.skin(m, steps.map(([h, y]) => lift(square(h), y)), { cap });

function tower(k, dial, black) {
  const { s } = k, faces = sides(square(0.001)), top = 41.6;
  // The shaft: three tall hollow strips on each side, between flat piers.
  const strips = [[-2.75, -1.35], [-0.65, 0.65], [1.35, 2.75]], foot = 8, head = 40.2;
  around(k, ASHLAR, [[wide(0) + 0.12, -0.6], [wide(6) + 0.12, PLAZA], [wide(6) + 0.2, PLAZA], [wide(6) + 0.2, BASE], [wide(7), BASE]]);
  for (const f of faces) {
    const q = (m, a, b, y0, y1, d0 = 0, d1 = d0) => s.quad(m, f.at(a === "l" ? -wide(y0) : a, y0, wide(y0) + d0), f.at(b === "r" ? wide(y0) : b, y0, wide(y0) + d0), f.at(b === "r" ? wide(y1) : b, y1, wide(y1) + d1), f.at(a === "l" ? -wide(y1) : a, y1, wide(y1) + d1));
    q(BRICK, "l", "r", BASE, foot); q(BRICK, "l", "r", head, top);
    let a = "l";
    for (const [u, v] of strips) {
      q(BRICK, a, u, foot, head); a = v; q("brick #8a5243", u, v, foot, head, -0.22);
      for (const [e, flip] of [[u, 1], [v, 0]]) { const w = [f.at(e, foot, wide(foot)), f.at(e, foot, wide(foot) - 0.22), f.at(e, head, wide(head) - 0.22), f.at(e, head, wide(head))]; s.quad(BRICK, ...(flip ? w : w.reverse())); }
      s.quad(STONE, f.at(u, foot, wide(foot)), f.at(v, foot, wide(foot)), f.at(v, foot, wide(foot) - 0.22), f.at(u, foot, wide(foot) - 0.22));
      s.quad(BRICK, f.at(u, head, wide(head) - 0.22), f.at(v, head, wide(head) - 0.22), f.at(v, head, wide(head)), f.at(u, head, wide(head)));
    }
    q(BRICK, a, "r", foot, head);
  }
  // The ledge under the open gallery.
  around(k, STONE, [[wide(top), top], [4.75, top + 0.1], [4.75, 42.5], [4.9, 42.7], [5.2, 43.35], [5.22, 43.7], [4.62, 43.72], [4.62, 44.6], [4.85, 44.7], [4.85, 44.9], [3.4, 44.92]]);
  gallery(k, faces);
  around(k, STONE, [[4.62, 49], [4.7, 49.05], [4.7, 49.6], [4.85, 49.75], [5.4, 50.25], [5.5, 50.35], [5.5, 50.65], [5.42, 50.72], [4.25, 50.76], [4.25, 51.9], [4.7, 52.05], [4.75, 52.3], [3.65, 52.32], [3.65, 57.6], [3.8, 57.7], [3.8, 58.2], [4.4, 58.7], [4.5, 58.8], [4.5, 59], [3.6, 59.04], [3.6, 60], [3.92, 60.2], [3.92, 60.4], [2.62, 60.42], [2.62, 61.5], [3, 61.7], [3, 61.88], [2.5, 61.9]]);
  for (const f of faces) clock(k, f, dial, black);
  // Stone pieces that stand at the four corners of the clock stage.
  for (const [x, y] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) k.square(STONE, TOWER[0] + x * 3.75, TOWER[1] + y * 3.75, [[0.62, 52.3], [0.62, 52.75], [0.4, 52.8], [0.34, 53.6], [0.45, 53.75], [0.3, 54.1], [0.05, 54.4]]);
  // The pointed roof, a small gable on each side of its foot, and the finial.
  around(k, "slate #4a5250", [[2.5, 61.9], [2.42, 62.6], [0.55, 71.8]]);
  for (const f of faces) k.slab(STONE, f, [[-1.05, 61.6], [1.05, 61.6], [1.05, 62.2], [0, 62.85], [-1.05, 62.2]], 1.9, 2.75);
  k.square(STONE, ...TOWER, [[0.55, 71.7], [0.85, 72], [0.85, 72.3], [0.35, 72.4], [0.3, 73.2], [0.05, 73.4]]);
  k.turned("metal #6d7468", ...TOWER, [[0.05, 73.3], [0.3, 73.6], [0.36, 73.9], [0.25, 74.2], [0.05, 74.4], [0.04, 75.4]], 10);
}

/** The gallery: three arches on each side in front of an inner wall. The scan has its piers, floor and inner wall. */
function gallery(k, faces) {
  const lo = 44.9, hi = 49, d = 4.62;
  for (const f of faces) {
    k.wall(STONE, f, -d, d, lo, hi, d, [-1.95, 0, 1.95].map((u) => ({ u0: u - 0.62, u1: u + 0.62, y0: lo, y1: 48.4, deep: 0.45, arch: true })));
    k.pane(STONE, f, -d + 0.45, d - 0.45, 48.4, hi, d - 0.45);
    k.pane("stone #8f8878", f, -3.4, 3.4, lo, hi, 3.4);
  }
  k.lid(SHADE, square(d - 0.4), hi - 0.05, true);
}

// The dials show in the scan as dark circles 3.9 m across, a little behind the wall around them. Their marks and hands are plain stand-ins.
const DIAL = 3.9, CLOCK = 55.6, HOUR = 10, MINUTE = 10;
function clock(k, f, dial, black) {
  const R = DIAL / 2, d = 3.65;
  k.picture(dial, f, [0, CLOCK], d + 0.02, Array.from({ length: 48 }, (_, i) => [R * cos((i / 24) * PI), R * sin((i / 24) * PI)]), [DIAL, DIAL]);
  k.hoop(STONE, f, [0, CLOCK], [[R + 0.22, d], [R + 0.18, d + 0.13], [R + 0.03, d + 0.13], [R, d + 0.02]], 48);
  const hand = (turns, e, far, back, w) => k.picture(black, f, [0, CLOCK], d + e - 0.06, [[w * 0.5, -back], [w, far * 0.7], [0, far], [-w, far * 0.7], [-w * 0.5, -back]], [8, 8], turns * 2 * PI);
  hand((HOUR + MINUTE / 60) / 12, 0.16, R * 0.58, 0.4, 0.13); hand(MINUTE / 60, 0.2, R * 0.86, 0.5, 0.09);
}

// ---- Canopies and the upper plaza ----
const flat = ([u, v], y) => [u, y, -v];
/** A sloping canopy between a wall and its outer edge, with a deep front. Both lines run counterclockwise around the station. */
function canopy(k, inner, outer, high, low, deep = 0.45, top = GLAZED) {
  const { s } = k;
  for (let i = 0; i + 1 < outer.length; i++) {
    const [a, b, c, e] = [outer[i], outer[i + 1], inner[i + 1], inner[i]], h = (l, j) => (Array.isArray(l) ? l[j] : l);
    s.quad(top, flat(a, h(low, i)), flat(b, h(low, i + 1)), flat(c, h(high, i + 1)), flat(e, h(high, i)));
    s.quad(IRON, flat(e, h(high, i) - 0.25), flat(c, h(high, i + 1) - 0.25), flat(b, h(low, i + 1) - 0.25), flat(a, h(low, i) - 0.25));
    s.quad(IRON, flat(a, h(low, i) - deep), flat(b, h(low, i + 1) - deep), flat(b, h(low, i + 1) + 0.08), flat(a, h(low, i) + 0.08));
    s.quad(IRON, flat(b, h(low, i + 1) - deep), flat(a, h(low, i) - deep), flat(a, h(low, i) + 0.08), flat(b, h(low, i + 1) + 0.08));
  }
}

function outside(k) {
  const lo = 4.6, hi = PLAZA + 0.05;
  // East, south and west canopies. The west one sweeps around the tower.
  canopy(k, [[25.6, 38], [25.6, -36.6], [-16.8, -36.6], [-16.8, -12.1], [-13, -12.1], [-9.6, -12.1], [-7.4, -11.5], [-7.4, -9.5], [-7.4, -7], [-7.3, -3.6], [-7.3, -3.6], [-7.3, -3.6], [-3.2, -3.6], [-3.2, 52.5]].reverse(), [[33.43, 38], [33.43, -44.31], [-22.3, -44.31], [-22.3, -9.3], [-20, -8.9], [-18, -8], [-16.2, -7], [-14.7, -6.2], [-13.3, -5], [-12.4, -3.2], [-11.9, 0.9], [-8.42, 1], [-8.42, 1], [-8.42, 52.5]].reverse(), hi, lo);
  // A pitched canopy south of the west wing.
  const g = [-22.3, -16.85, -11.15], y = [lo, 6.13, lo - 0.1];
  for (const i of [0, 1]) canopy(k, i ? [[g[1], -52.98], [g[1], -42]] : [[g[1], -42], [g[1], -52.98]], i ? [[g[2], -52.98], [g[2], -44.3]] : [[g[0], -44.3], [g[0], -52.98]], y[1], y[i * 2]);
  k.s.quad(IRON, flat([g[0], -52.98], y[0] - 0.4), flat([g[2], -52.98], y[2] - 0.4), flat([g[1], -52.98], y[1]), flat([g[1], -52.98], y[1]));
  // The canopy over the doors on the upper plaza.
  canopy(k, [[25.6, 19.6], [1.5, 19.6], [1.5, 4.92]], [[25.6, 24.95], [-3.02, 24.95], [-3.02, 4.92]], 10.8, 10.3, 0.35, "paint #6d7573");
  // The upper plaza, level with Jackson Street, and its railing walls.
  const edge = [[1.95, -3.6], [1.95, 19.2], [25.8, 19.2], [25.8, 48], [12, 56], [-3.2, 64.8], [-3.2, -3.6]];
  k.lid(PAVING, edge, PLAZA + 0.05);
  for (const [i, f] of sides(edge).entries()) if ([2, 5].includes(i)) { k.pane(SHADE, f, -f.long / 2, f.long / 2, -0.6, PLAZA + 0.05, 0); k.block(STONE, f, -f.long / 2, f.long / 2, PLAZA, PLAZA + 1.25, -0.35, 0.02); }
}

// ---- The roofs over the platforms ----
// The map has them as solid brick buildings. The scan shows thin roofs about 7 m up: one leans to one side, and the others dip toward the middle, where the posts are drawn.
const strip = (u, v0, v1, ups) => ({ u, v0, v1, ups });
const PLATFORMS = [strip([4.4, 10.4], -363, -44.3, [6.95, 7.3]), strip([15.6, 19, 22.4], -259.1, -53.5, [7, 6.72, 7]), strip([27.4, 31, 34.4], -259.2, -53.5, [7, 6.72, 7]), strip([39.2, 42.7, 46], -198.1, -128, [7, 6.72, 7.1]), strip([42.6, 46], -128, -72, [6.72, 7.1]), strip([39.2, 42.7, 46], -72, 22, [7, 6.72, 7.1]), strip([40.1, 43, 46.1], 90.8, 109.6, [6.84, 6.84, 6.84])];
function platforms(k) {
  const { s } = k, top = "paint #d9d9d4", under = "paint #8b8a83", thick = 0.28;
  for (const { u, v0, v1, ups } of PLATFORMS) {
    for (let i = 0; i + 1 < u.length; i++) {
      const p = (j, v, d = 0) => [u[j], ups[j] - d, -v];
      s.quad(top, p(i, v0), p(i + 1, v0), p(i + 1, v1), p(i, v1));
      s.quad(under, p(i, v1, thick), p(i + 1, v1, thick), p(i + 1, v0, thick), p(i, v0, thick));
      for (const [v, q] of [[v0, 0], [v1, 1]]) { const e = [p(i, v, thick), p(i + 1, v, thick), p(i + 1, v), p(i, v)]; s.quad(under, ...(q ? e.reverse() : e)); }
    }
    for (const [j, q] of [[0, 1], [u.length - 1, 0]]) { const e = [[u[j], ups[j] - thick, -v0], [u[j], ups[j] - thick, -v1], [u[j], ups[j], -v1], [u[j], ups[j], -v0]]; s.quad(under, ...(q ? e.reverse() : e)); }
    const mid = u.length > 2 ? u[1] : (u[0] + u.at(-1)) / 2, h = (u.length > 2 ? ups[1] : (ups[0] + ups.at(-1)) / 2) - thick, n = max(1, near((v1 - v0) / 9.1));
    for (let i = 0; i <= n; i++) { const v = v0 + 1 + ((v1 - v0 - 2) * i) / n; s.bar(under, [mid, -0.4, -v], [mid, h, -v], 0.28); for (const e of [u[0] + 0.3, u.at(-1) - 0.3]) { const j = e < mid ? 0 : u.length - 1; s.bar(under, [mid, h - 0.5, -v], [e, (u.length > 2 ? ups[j] : h + thick + (e < mid ? -0.16 : 0.16)) - thick - 0.14, -v], 0.12, 0.14); }; }
  }
  // The roof that joins them behind the station.
  const plan = [[4.4, -53.5], [39.9, -53.5], [39.9, -44.2], [4.4, -44.2]];
  k.lid(top, plan, 7); k.lid(under, plan, 6.7, true); s.skin(under, [6.7, 7].map((y) => lift(plan, y)), { cap: false });
  for (const u of [7.4, 19, 31]) for (const v of [-52, -45.7]) s.bar(under, [u, -0.4, -v], [u, 6.75, -v], 0.28);
}

const NOTES = "Drawn for OpenCities from the 2021 King County laser scan (USGS 3DEP): walls, windows, roofs, canopies, each step of the tower, its three openings a side and the 3.9 m dials. No photo could be opened. Brick, slate and the green roof are from OpenStreetMap. Estimated: other colors, the pale stone, the round tops of the tower's openings, the dials' marks and hands (stopped at 10:10), all posts, and the north and south windows. The storey under the canopies is left plain. The scan's top is 75.4 m; the map says 74 m. Also replaces the map's canopies, which were solid blocks.";

const picture = (svg) => sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer();
export async function kingStreetStation() {
  const k = masonry(), R = 512, dial = k.addPicture(await picture(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="-512 -512 1024 1024"><rect x="-512" y="-512" width="1024" height="1024" fill="#1d1c19"/><circle r="488" fill="#f1ede0"/>${Array.from({ length: 12 }, (_, i) => `<path d="M0 -${i % 3 ? 400 : 370}V-455" stroke="#1d1c19" stroke-width="${i % 3 ? 20 : 34}" transform="rotate(${i * 30})"/>`).join("")}</svg>`), "lamp"), black = k.addPicture(await picture(`<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="#17160f"/></svg>`));
  station(k); tower(k, dial, black); outside(k); platforms(k);
  k.turn(TURN);
  return k;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const out = process.argv[2] ?? "models", file = join(out, "king-street-station.glb"), k = await kingStreetStation();
  mkdirSync(out, { recursive: true });
  writeFileSync(file, k.save());
  console.log(`${near([...k.s.sets.values()].reduce((n, l) => n + l.length / 9, 0))} triangles`);
  console.log(`npm run landmark -- places/us/seattle ${file} --building w4725281 --replaces w818056094,r3009054 --at="${SPOT.join(", ")}" --name "King Street Station" --by your-github-username --credit "OpenCities, original landmark shapes" --license MIT --source https://github.com/william-wei-zhu/opencities/blob/main/site/scripts/art/seattle-king-street-station.mjs --notes "${NOTES}"`);
}
