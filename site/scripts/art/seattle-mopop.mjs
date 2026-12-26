// Seattle's Museum of Pop Culture: its folded roofs, measured by the public laser scan and drawn as plain smooth shells.
// Run with: node site/scripts/art/seattle-mopop.mjs OUT_FOLDER
// Then put it on the map with npm run landmark. The command is printed.
// Laser scan: USGS 3DEP, King County 2021, https://s3-us-west-2.amazonaws.com/usgs-lidar-public/WA_KingCo_1_2021/ept.json. Outline, monorail and color names: OpenStreetMap.
// seattle-mopop.json holds the measured roofs: one surface for each volume, on a grid of 1 m. The scan looks down from above, so the walls below the roof edges are drawn from there to the outline on OpenStreetMap.
// The building is recent (Frank Gehry, 2000), so on purpose there are only its large shapes and colors: no panels, seams, signs, doors or windows.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { ShapeUtils, Vector2 } from "three";
import { cross, dot, glb, mix, shape, sub, unit } from "./tools.mjs";

const { PI, abs, ceil, floor, hypot, max, min, sin } = Math;
const SPOT = [47.6215, -122.3481], DATA = JSON.parse(readFileSync(new URL("seattle-mopop.json", import.meta.url), "utf8"));
/** Meters above the ground at SPOT: where the walls end in the ground, and the clear height over the monorail. */
const FOOT = -2, CLEAR = 15;
// Colors: which shell is silver, blue, red, gold or maroon is from OpenStreetMap, and agrees with a public aerial photo (USDA NAIP). The aerial photo shows a dark flat roof on the center shell.
const COLORS = { northwest: "metal #cbc8c0", center: "metal #7d4660", "center roof": "dull #5f585b", southwest: "metal #8fb0de", "northeast-low": "metal #bfc0c0", northeast: "metal #bfc0c0", red: "metal #bd342f", southeast: "metal #c2a066", flat: "dull #6f6d6a" };

const inside = ([x, y], ring) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = ring[i], [p, q] = ring[j]; if (b > y !== q > y && x < ((p - a) * (y - b)) / (q - b) + a) c = !c; } return c; };
const area = (ring) => ring.reduce((s, [x, y], i) => { const [p, q] = ring[(i + 1) % ring.length]; return s + x * q - p * y; }, 0) / 2;
/** Counterclockwise, seen from above. */
const turned = (ring) => (area(ring) < 0 ? [...ring].reverse() : ring);
/** The nearest point on a closed line. */
function nearest([x, y], ring) {
  let best;
  ring.forEach(([a, b], i) => { const [p, q] = ring[(i + 1) % ring.length], dx = p - a, dy = q - b, t = max(0, min(1, ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy || 1))), at = [a + dx * t, b + dy * t], off = hypot(at[0] - x, at[1] - y); if (!(off >= best?.off)) best = { at, off }; });
  return best;
}
/** A closed line with rounded corners and a point about every `step` meters. */
function rounded(ring, step) {
  let r = ring;
  for (let k = 0; k < 2; k++) r = r.flatMap((p, i) => { const q = r[(i + 1) % r.length]; return [[mix(p[0], q[0], 0.25), mix(p[1], q[1], 0.25)], [mix(p[0], q[0], 0.75), mix(p[1], q[1], 0.75)]]; });
  const out = [];
  let left = 0;
  r.forEach((p, i) => { const q = r[(i + 1) % r.length], long = hypot(q[0] - p[0], q[1] - p[1]); for (; left < long; left += step) out.push([mix(p[0], q[0], left / long), mix(p[1], q[1], left / long)]); left -= long; });
  return out;
}
/** The measured height at a point, in meters. */
function heightIn({ from: [x0, y0], wide, heights }) {
  const at = (i, j) => heights[j * wide + i] / 100;
  return ([x, y]) => { const u = x - x0, v = y - y0, i = max(0, min(wide - 2, floor(u))), j = max(0, min(heights.length / wide - 2, floor(v))), a = u - i, b = v - j; return mix(mix(at(i, j), at(i + 1, j), a), mix(at(i, j + 1), at(i + 1, j + 1), a), b); };
}
/** The part of a ring inside one small triangle. */
function cut(ring, tri) {
  let out = ring;
  for (let k = 0; k < 3 && out.length; k++) {
    const [a, b] = [tri[k], tri[(k + 1) % 3]], side = (p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    out = out.flatMap((p, i) => { const q = out[(i + 1) % out.length], s = side(p), t = side(q), over = () => mix2(p, q, s / (s - t)); return s >= 0 ? (t >= 0 ? [p] : [p, over()]) : t >= 0 ? [over()] : []; });
  }
  return out;
}
const mix2 = (p, q, t) => [mix(p[0], q[0], t), mix(p[1], q[1], t)];
/** Fills a ring with small triangles, and hands each to `put`. */
function fill(ring, step, put) {
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
  for (let j = floor(min(...ys) / step); j < ceil(max(...ys) / step); j++) for (let i = floor(min(...xs) / step); i < ceil(max(...xs) / step); i++) {
    const [a, b, c, d] = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map((p) => p.map((v) => v * step)), x0 = a[0] - 1e-6, x1 = c[0] + 1e-6, y0 = a[1] - 1e-6, y1 = c[1] + 1e-6;
    // Only squares that the edge runs through need cutting.
    const crossed = ring.some((p, k) => { const q = ring[(k + 1) % ring.length]; return max(p[0], q[0]) >= x0 && min(p[0], q[0]) <= x1 && max(p[1], q[1]) >= y0 && min(p[1], q[1]) <= y1; });
    for (const t of (i + j) % 2 ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]]) {
      if (!crossed) { if (inside([(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], ring)) put(...t); continue; }
      const part = cut(ring, t).filter((p, k, all) => { const q = all[(k + 1) % all.length]; return hypot(p[0] - q[0], p[1] - q[1]) > 1e-5; });
      if (part.length < 3 || abs(area(part)) < 1e-6) continue;
      if (part.length === 3) put(...part); else for (const f of ShapeUtils.triangulateShape(part.map((p) => new Vector2(...p)), [])) put(...f.map((k) => part[k]));
    }
  }
}

// ---- The way through for the monorail ----
// The train runs through the building between the pale blue and the southeast shell. The map doesn't draw its track, so the way is only left open.
const [ONE, TWO] = DATA.track;
const TUNNEL = (() => {
  const shift = (line, off) => line.map((p, i) => { const a = line[max(0, i - 1)], b = line[min(line.length - 1, i + 1)], l = hypot(b[0] - a[0], b[1] - a[1]); return [p[0] - ((b[1] - a[1]) / l) * off, p[1] + ((b[0] - a[0]) / l) * off]; });
  const west = (line) => (line[0][0] < line.at(-1)[0] ? line : [...line].reverse()), [a, b] = [west(ONE), west(TWO)].sort((p, q) => q[0][1] - p[0][1]);
  return turned([...shift(a, 2.3), ...shift(b, -2.3).reverse()]);
})();

/** How far down each row of a wall is: close together at the top, where the roof bends over into the wall. */
const DOWN = [0, 0.1, 0.35, 0.9], ROWS = 9, BEND = 0.35;
/** One shell: its measured roof, and walls from the roof edge down. Outer walls swell out to the outline on the map, inner ones drop behind the next shell. */
function shell(s, name) {
  const data = DATA.volumes[name], height = heightIn(data), m = COLORS[name], roof = COLORS[`${name} roof`] ?? m, ring = rounded(turned(data.edge), 0.9), n = ring.length;
  const up = ([x, y]) => [x, height([x, y]), -y], lean = ([x, y]) => { const d = 0.6; return unit([(height([x - d, y]) - height([x + d, y])) / (2 * d), 1, (height([x, y + d]) - height([x, y - d])) / (2 * d)]); };
  fill(ring, 1, (a, b, c) => { if (name === "center" && inside([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3], WELL)) return; s.lit(roof, [a, b, c].map(up), [a, b, c].map(lean)); });
  // How far each point of the edge moves out on its way down.
  let out = ring.map((p) => { const q = nearest(p, DATA.outline), far = inside(p, TUNNEL) ? 0 : min(1, nearest(p, TUNNEL).off / 4); return q.off < 7.5 && !hidden(p, name) ? [(q.at[0] - p[0]) * far, (q.at[1] - p[1]) * far] : [0, 0]; });
  for (let k = 0; k < 6; k++) out = out.map((v, i) => [0, 1].map((j) => (out.at(i - 1)[j] + v[j] * 2 + out[(i + 1) % n][j]) / 4));
  const post = ring.map((p, i) => { const a = ring.at(i - 1), b = ring[(i + 1) % n], l = hypot(b[0] - a[0], b[1] - a[1]) || 1; return { p, out: out[i], side: [(b[1] - a[1]) / l, (a[0] - b[0]) / l], under: inside(p, TUNNEL) }; });
  // Where the way through begins, the wall ends in a straight edge.
  const posts = post.flatMap((a, i) => {
    const b = post[(i + 1) % n];
    if (a.under === b.under) return [a];
    const at = { p: crossing(a.p, b.p, TUNNEL), out: a.out, side: a.side };
    return [a, { ...at, under: a.under }, { ...at, under: b.under, start: true }];
  });
  const rows = posts.map(({ p, out: v, side, under }) => {
    const top = height(p), low = under ? CLEAR : FOOT, rest = Array.from({ length: ROWS }, (_, k) => mix(DOWN.at(-1), top - low, (k + 1) / ROWS));
    // A lip just under the roof, so no gap opens where the wall's straight edge meets the curved one.
    const back = [p[0] - side[0] * 0.3, p[1] - side[1] * 0.3];
    return [[back[0], height(back) - 0.05, -back[1]], ...[...DOWN, ...rest].map((d) => { const w = sin(((d / (top - low)) * PI) / 2), r = BEND * Math.sqrt(1 - (1 - min(1, d / 0.9)) ** 2); return [p[0] + v[0] * w + side[0] * r, top - d, -(p[1] + v[1] * w + side[1] * r)]; })];
  });
  rows.forEach((a, i) => { const j = (i + 1) % rows.length, b = rows[j], [p, q] = [posts[i], posts[j]];
    // Closes the space between the way through, which ends at the roof edge, and the wall, which stands a little way out.
    if (q.start) { const w = p.under ? b : a; for (let k = 1; k + 1 < w.length; k++) if (w[k + 1][1] < CLEAR) s.quad(m, [p.p[0], min(CLEAR, w[k][1]), -p.p[1]], [w[k][0], min(CLEAR, w[k][1]), w[k][2]], w[k + 1], [p.p[0], w[k + 1][1], -p.p[1]]); return; }
    if (p.under) s.quad(m, [p.p[0], CLEAR, -p.p[1]], [q.p[0], CLEAR, -q.p[1]], b.at(-1), a.at(-1));
    for (let k = 0; k + 1 < a.length; k++) s.quad(m, a[k + 1], b[k + 1], b[k], a[k]); });
  return ring;
}
/** Whether an edge meets another shell, so its wall is behind that one. */
function hidden(p, name) { return Object.entries(DATA.volumes).some(([other, { edge }]) => other !== name && (nearest(p, edge).off < 1.4 || inside(p, edge))); }

/** The walls and ceiling of the way through, where it runs under a shell. */
function passage(s, ring, m) {
  const at = ([x, y], h) => [x, h, -y];
  fill(TUNNEL, 1, (a, b, c) => { const part = cut(ring, [a, b, c]); if (part.length > 2 && abs(area(part)) > 1e-4) for (const f of ShapeUtils.triangulateShape(part.map((p) => new Vector2(...p)), [])) s.tri(m, ...[f[0], f[2], f[1]].map((k) => at(part[k], CLEAR))); });
  TUNNEL.forEach((p, i) => {
    const q = TUNNEL[(i + 1) % TUNNEL.length], long = hypot(q[0] - p[0], q[1] - p[1]), n = ceil(long * 2), stops = [];
    // The two open ends have no wall.
    if (i === TUNNEL.length - 1 || i === TUNNEL.length / 2 - 1) return;
    for (let k = 0; k <= n; k++) { if (k && inside(mix2(p, q, k / n), ring) !== inside(mix2(p, q, (k - 1) / n), ring)) stops.push(crossing(mix2(p, q, (k - 1) / n), mix2(p, q, k / n), ring)); stops.push(mix2(p, q, k / n)); }
    for (let k = 0; k + 1 < stops.length; k++) if (inside(mix2(stops[k], stops[k + 1], 0.5), ring)) s.quad(m, at(stops[k + 1], FOOT), at(stops[k], FOOT), at(stops[k], CLEAR), at(stops[k + 1], CLEAR));
  });
}
/** Where a line from a to b crosses a ring. */
function crossing(a, b, ring) { let lo = 0, hi = 1; const first = inside(a, ring); for (let k = 0; k < 24; k++) { const t = (lo + hi) / 2; if (inside(mix2(a, b, t), ring) === first) lo = t; else hi = t; } return mix2(a, b, hi); }
/** The sunken yard for machines in the roof of the center shell, with three low blocks in it. All three heights are from the scan. */
const WELL = [[-31, -9], [-22, -9], [-22, 4], [-31, 4]];
function well(s) {
  const top = heightIn(DATA.volumes.center), at = ([x, y], h) => [x, h, -y];
  WELL.forEach((p, i) => { const q = WELL[(i + 1) % 4], long = hypot(q[0] - p[0], q[1] - p[1]); for (let k = 0; k < long; k++) { const a = mix2(p, q, k / long), b = mix2(p, q, (k + 1) / long); s.quad(COLORS.center, at(b, 24.8), at(a, 24.8), at(a, top(a)), at(b, top(b))); } });
  s.quad(COLORS.flat, ...WELL.map((p) => at(p, 24.8)));
  for (const [w, e, n, o, h] of [[-29, -23, -7, -4.7, 28], [-28.5, -23.2, -3, -1.6, 27.5], [-29, -23, -0.8, 1.2, 28]]) s.skin(COLORS.flat, [24.8, h].map((u) => [[w, n], [e, n], [e, o], [w, o]].map((p) => at(p, u))));
}
/** The low flat roofs between the shells: corners, and height in the scan. */
const FLAT = [
  [[[-28, -22], [-18.5, -21.6], [-16.5, -17.8], [-16, -14], [-28, -14]], 20.2],
  [[[-17, -17.6], [-12.4, -16.6], [-11.4, -14], [-3, -10], [-3, -6], [-17, -6]], 19.2],
  [[[-16, 4], [-8, 4], [-8, 15], [-16, 15]], 18.3],
];

export function museum() {
  const s = shape(), ready = [];
  /** A triangle that already knows how it catches the light. */
  s.lit = (m, corners, normals) => { const list = s.sets.get(m) ?? s.sets.set(m, []).get(m); ready.push([m, list.length, normals.flat()]); s.tri(m, ...corners); };
  for (const name of Object.keys(DATA.volumes)) { const ring = shell(s, name); if (name.startsWith("south")) passage(s, ring, COLORS[name]); }
  well(s);
  for (const [ring, top] of FLAT) { const r = turned(ring); s.skin(COLORS.flat, [FOOT, top].map((h) => r.map(([x, y]) => [x, h, -y])), {}); }
  smooth(s);
  for (const [m, at, n] of ready) n.forEach((v, i) => { s.normals.get(m)[at + i] = v; });
  return s;
}
/** Shares the light between faces that meet gently, so the shells look curved. */
function smooth(s) {
  s.normals = new Map();
  for (const [m, p] of s.sets) {
    const key = (i) => `${p[i].toFixed(2)},${p[i + 1].toFixed(2)},${p[i + 2].toFixed(2)}`, around = new Map(), own = [], out = [];
    for (let i = 0; i < p.length; i += 9) { const [a, b, c] = [0, 3, 6].map((k) => p.slice(i + k, i + k + 3)), n = cross(sub(b, a), sub(c, a)); own.push(n); for (const k of [0, 3, 6]) { const q = key(i + k); if (!around.has(q)) around.set(q, []); around.get(q).push(n); } }
    own.forEach((n, f) => { const u = unit(n); for (const k of [0, 3, 6]) { const sum = [0, 0, 0]; for (const o of around.get(key(f * 9 + k))) if (dot(unit(o), u) > 0.6) for (const j of [0, 1, 2]) sum[j] += o[j]; out.push(...(hypot(...sum) > 1e-9 ? unit(sum) : [0, 1, 0])); } });
    s.normals.set(m, out);
  }
  return s;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const out = process.argv[2] ?? "models", s = museum(), file = join(out, "museum-of-pop-culture.glb");
  mkdirSync(out, { recursive: true });
  writeFileSync(file, glb(s));
  console.log([...s.sets].map(([m, p]) => `${m}: ${p.length / 9}`).join("\n"));
  console.log(`npm run landmark -- places/us/seattle ${file} --building w161587742 --at="${SPOT.join(", ")}" --name "Museum of Pop Culture" --license MIT --source https://github.com/william-wei-zhu/opencities/blob/main/site/scripts/art/seattle-mopop.mjs`);
}
