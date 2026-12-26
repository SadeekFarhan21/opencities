// Seattle's Museum of Pop Culture: its folded roofs, measured by the public laser scan and drawn as plain smooth shells.
// Run with: node site/scripts/art/seattle-mopop.mjs OUT_FOLDER
// Then put it on the map with npm run landmark. The command is printed.
// Laser scan: USGS 3DEP, King County 2021, https://s3-us-west-2.amazonaws.com/usgs-lidar-public/WA_KingCo_1_2021/ept.json. Outline, monorail and color names: OpenStreetMap.
// Photo: "Aerial view of EMPSFM" by EMP|SFM (2008), CC BY-SA 3.0, https://commons.wikimedia.org/wiki/File:Aerial_view_of_EMPSFM.jpg
// seattle-mopop.json holds the measurements. The roofs are from the scan: one surface for each volume, on a grid of 1 m. Points known from the scan showed where the photo was taken from, to about a meter on the building, and that camera gave what the scan can't see: how the walls belly out and tuck in, the flat cut at the street with its window, the creases of the gold shell, and where the glass bands run. The scan's points on the glass gave the bands their height.
// The building is recent (Frank Gehry, 2000), so on purpose there are only its large shapes and colors: no panels, seams, signs, doors or steel frames, and the glass bands are plain strips.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { ShapeUtils, Vector2 } from "three";
import { cross, dot, glb, mix, shape, sub, unit } from "./tools.mjs";

const { PI, abs, ceil, floor, hypot, max, min, sin } = Math;
const SPOT = [47.6215, -122.3481], DATA = JSON.parse(readFileSync(new URL("seattle-mopop.json", import.meta.url), "utf8"));
/** Meters above the ground at SPOT: where the walls end in the ground, and the clear height over the monorail. */
const FOOT = -2, CLEAR = 15;
// Which shell has which color is from the photo and OpenStreetMap; the shades are estimated from the photo.
const COLORS = { northwest: "metal #beb4a8", center: "metal #4a2430", "center roof": "dull #a48a6b", southwest: "metal #b9cae0", "northeast-low": "metal #beb4a8", northeast: "metal #beb4a8", red: "paint #c0211b", southeast: "metal #b3895f", flap: "metal #6f4a32", flat: "dull #6f6d6a", cut: "paint #9c9184", window: "glass #23282c", green: "paint #558a60", blue: "paint #4a6a96", pale: "paint #7d9f8c" };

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
/** A closed line with a point about every `step` meters: rounded, except at corners marked with a third number. Gives one open run between each two such corners, or a single closed one. */
function runs(ring, step) {
  const at = ring.findIndex((p) => p[2]), list = at < 0 ? [[...ring, ring[0]]] : [], line = at < 0 ? [] : [...ring.slice(at), ...ring.slice(0, at), ring[at]];
  for (let k = 0, from = 0; k < line.length; k++) if (k > from && line[k][2]) { list.push(line.slice(from, k + 1)); from = k; }
  return list.map((run) => {
    let r = run.map(([x, y]) => [x, y]);
    const closed = at < 0;
    for (let k = 0; k < 2; k++) {
      const next = [];
      for (let i = 0; i + 1 < r.length; i++) next.push(!closed && i === 0 ? r[0] : mix2(r[i], r[i + 1], 0.25), !closed && i + 2 === r.length ? r[i + 1] : mix2(r[i], r[i + 1], 0.75));
      if (closed) next.push(next[0]);
      r = next;
    }
    const far = [0];
    for (let i = 1; i < r.length; i++) far.push(far[i - 1] + hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]));
    const n = max(1, Math.round(far.at(-1) / step));
    let k = 1;
    return Array.from({ length: n + 1 }, (_, i) => { const d = (far.at(-1) * i) / n; while (k + 1 < far.length && far[k] < d) k++; return mix2(r[k - 1], r[k], min(1, (d - far[k - 1]) / (far[k] - far[k - 1] || 1))); });
  });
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
  const west = (line) => (line[0][0] < line.at(-1)[0] ? line : [...line].reverse()), longer = (line) => { const on = ([x, y], [p, q]) => { const l = hypot(x - p, y - q); return [x + ((x - p) / l) * 4, y + ((y - q) / l) * 4]; }; return [on(line[0], line[1]), ...line.slice(1, -1), on(line.at(-1), line.at(-2))]; }, [a, b] = [longer(west(ONE)), longer(west(TWO))].sort((p, q) => q[0][1] - p[0][1]);
  return turned([...shift(a, 2.3), ...shift(b, -2.3).reverse()]);
})();

/** Rows down a wall: from the roof edge to its widest line, and from there to the foot. */
const UPPER = 6, LOWER = 5;
const bend = (a, b, c, d, t) => a.map((v, i) => (1 - t) ** 3 * v + 3 * (1 - t) ** 2 * t * b[i] + 3 * (1 - t) * t * t * c[i] + t ** 3 * d[i]);
/** Where the wall under each point of a roof edge is widest and where its foot is, both as a way out from the edge, how round its shoulder is, and how deep a waist lies above the widest line. */
function ways(line, name, ring) {
  const { walls = [] } = DATA.volumes[name], n = line.length, closed = hypot(line[0][0] - line.at(-1)[0], line[0][1] - line.at(-1)[1]) < 1e-6;
  // Read from the photo where it shows the wall. Elsewhere the wall swells gently to the outline on the map and tucks in again: an estimate.
  const plain = line.map((p, i) => {
    const a = line[max(0, i - 1)], b = line[min(n - 1, i + 1)], l = hypot(b[0] - a[0], b[1] - a[1]) || 1, side = [(b[1] - a[1]) / l, (a[0] - b[0]) / l], q = nearest(p, DATA.outline), top = heightIn(DATA.volumes[name])(p);
    if (hidden(p, name) || name === "center") return [0, 0, top * 0.45, 0, 0, name === "center" ? 0 : 0.5, 0];
    const v = q.off < 7.5 && q.off > 0.7 && !inside(q.at, ring) ? [q.at[0] - p[0], q.at[1] - p[1]] : side.map((s) => s * 0.7);
    return [...v, top * 0.42, v[0] - side[0] * 1.5, v[1] - side[1] * 1.5, 0.8, 0];
  });
  const known = walls.map(([x, y, bx, by, bz, fx, fy, soft, waist = 0]) => { let at = 0, off = 1e9; line.forEach((p, i) => { const d = hypot(p[0] - x, p[1] - y); if (d < off) { off = d; at = i; } }); return { at, off, v: [bx - x, by - y, bz, fx - x, fy - y, soft, waist] }; }).filter((w) => w.off < 1.6).sort((a, b) => a.at - b.at);
  const REACH = 7;
  let out = plain.map((v, i) => {
    const before = known.filter((w) => w.at <= i).at(-1), after = known.find((w) => w.at >= i);
    if (before && after) { const t = (i - before.at) / (after.at - before.at || 1), k = t * t * (3 - 2 * t); if (after.at - before.at < 16) return v.map((_, j) => mix(before.v[j], after.v[j], k)); }
    const near = [before, after].filter(Boolean).sort((a, b) => abs(a.at - i) - abs(b.at - i))[0], w = near ? max(0, 1 - abs(near.at - i) / REACH) : 0;
    return v.map((u, j) => mix(u, near?.v[j] ?? 0, w));
  });
  for (let k = 0; k < 2; k++) out = out.map((v, i) => { const a = i ? out[i - 1] : closed ? out[n - 2] : v, b = i < n - 1 ? out[i + 1] : closed ? out[1] : v; return v.map((u, j) => (a[j] + 2 * u + b[j]) / 4); });
  // The way through for the train stays open.
  return out.map((v, i) => { const free = inside(line[i], TUNNEL) ? 0 : min(1, nearest(line[i], TUNNEL).off / 3); return [v[0] * free, v[1] * free, v[2], v[3] * free, v[4] * free, v[5], v[6] * free]; });
}
/** The street end of the silver shell is cut flat, leaning out: how far a point stands from its foot line, along it and out from it. */
const { corner: CORNER, along: ALONG, out: OUT, lean: [LEAN, TALL, GROUND], window: WINDOW } = DATA.cut;
const onCut = ([x, y], h) => { const off = (x - CORNER[0]) * OUT[0] + (y - CORNER[1]) * OUT[1] - (LEAN * (h - GROUND)) / TALL; return [x - OUT[0] * off, y - OUT[1] * off]; };
const cutAt = (s, h, off = 0) => { const o = (LEAN * (h - GROUND)) / TALL + off; return [CORNER[0] + ALONG[0] * s + OUT[0] * o, h, -(CORNER[1] + ALONG[1] * s + OUT[1] * o)]; };

/** One shell: its measured roof, and walls that bend over from the roof edge, swell, and tuck in at the foot. */
function shell(s, name) {
  const data = DATA.volumes[name], height = heightIn(data), m = COLORS[name], roof = COLORS[`${name} roof`] ?? m, parts = runs(turned(data.edge), 0.9), ring = parts.flatMap((r) => r.slice(0, -1));
  const up = ([x, y]) => [x, height([x, y]), -y], slope = ([x, y]) => { const d = 1; return [(height([x + d, y]) - height([x - d, y])) / (2 * d), (height([x, y + d]) - height([x, y - d])) / (2 * d)]; }, lean = (p) => { const [a, b] = slope(p); return unit([-a, 1, b]); };
  fill(ring, 1, (a, b, c) => { if (name === "center" && inside([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3], WELL)) return; s.lit(roof, [a, b, c].map(up), [a, b, c].map(lean)); });
  const ends = [];
  for (const part of parts) {
    // Where the way through begins, the line gets a point that both ends the wall down to the ground and starts the one over the train.
    const line = [], over = [];
    part.forEach((p, i) => {
      const q = part[i - 1], under = inside(p, TUNNEL);
      if (q && under !== over.at(-1)) { const at = crossing(q, p, TUNNEL); line.push(at, at); over.push(!under, under); }
      line.push(p); over.push(under);
    });
    const n = line.length, closed = parts.length === 1, cut = name === "northeast" && n < 20, clear = line.map((p) => min(1, nearest(p, TUNNEL).off / 2));
    if (cut) { ends.top = line; continue; }
    const way = ways(line, name, ring);
    const posts = line.map((p, i) => {
      const twin = (j) => line[j] && line[j][0] === p[0] && line[j][1] === p[1], before = twin(i - 1) ? i - 2 : i - 1, after = twin(i + 1) ? i + 2 : i + 1, a = line[before] ?? (closed ? line[n - 2] : p), b = line[after] ?? (closed ? line[1] : p), l = hypot(b[0] - a[0], b[1] - a[1]) || 1, side = [(b[1] - a[1]) / l, (a[0] - b[0]) / l], top = height(p), under = over[i], [bx, by, bz, fx, fy, soft, waist] = way[i], low = under ? CLEAR : FOOT, g = slope(p), fall = -(g[0] * side[0] + g[1] * side[1]);
      const wide = [p[0] + bx, p[1] + by, min(bz, top - 1.5)], drop = top - wide[2], foot = [p[0] + fx, p[1] + fy, low], rest = wide[2] - low;
      // The shoulder follows the slope of the roof at its edge, then bends down.
      const go = unit([1, max(-0.2, fall)]), out = min(go[0] * drop * 0.4, 0.9 + hypot(bx, by) * 0.5) * soft * clear[i], down = mix(0.4 * drop, max(0.12 * drop, go[1] * drop * 0.4), soft);
      const e = [p[0], p[1], top], e2 = [p[0] + side[0] * out, p[1] + side[1] * out, top - down], b1 = [wide[0], wide[1], wide[2] + drop * 0.45], b2 = [wide[0], wide[1], wide[2] - rest * 0.5], f1 = [foot[0], foot[1], low + rest * 0.3], rows = [];
      if (under) for (let k = 0; k <= UPPER + LOWER; k++) rows.push([p[0], p[1], mix(top, CLEAR, k / (UPPER + LOWER))]);
      else { for (let k = 0; k <= UPPER; k++) { const [x, y, h] = bend(e, e2, b1, wide, (k / UPPER) ** 1.3), w = waist * sin((k / UPPER) * PI); rows.push([x - side[0] * w, y - side[1] * w, h]); } for (let k = 1; k <= LOWER; k++) rows.push(bend(wide, b2, f1, foot, k / LOWER)); }
      // A lip just under the roof, so no gap opens where the wall's straight edge meets the curved one.
      const back = [p[0] - side[0] * 0.8, p[1] - side[1] * 0.8];
      return { p, rows, soft, under, lean: lean(p), lip: [...back, height(back) - 0.1] };
    });
    // The two ends beside the flat cut lie in its plane.
    if (name === "northeast") for (const post of [posts[0], posts.at(-1)]) if (hypot(post.p[0] - 23, post.p[1] - 45) < 7) { post.rows = post.rows.map(([x, y, h]) => [...onCut([x, y], h), h]); ends[post === posts[0] ? "north" : "south"] = post.rows; }
    const point = ([x, y, h]) => [x, h, -y], pick = (i) => (closed ? posts[(i + n - 1) % (n - 1)] : posts[max(0, min(n - 1, i))]);
    // Which way each point of the wall faces, from its neighbors; at a round shoulder the first row faces like the roof.
    const facing = posts.map((post, i) => post.rows.map((_, k) => {
      const near = (j) => (pick(j).under === post.under ? pick(j) : post), a = near(i - 1).rows[k], b = near(i + 1).rows[k], c = post.rows[max(0, k - 1)], d = post.rows[min(post.rows.length - 1, k + 1)], v = unit(cross(sub(point(b), point(a)), sub(point(c), point(d))));
      return k === 0 && post.soft > 0.3 ? unit(v.map((u, j) => mix(u, post.lean[j], min(1, post.soft)))) : v;
    }));
    for (let i = 0; i + 1 < n; i++) {
      const a = posts[i], b = posts[i + 1];
      if (a.under !== b.under) continue;
      s.lit(m, [a.rows[0], b.rows[0], b.lip].map(point), [facing[i][0], facing[i + 1][0], facing[i + 1][0]]); s.lit(m, [a.rows[0], b.lip, a.lip].map(point), [facing[i][0], facing[i + 1][0], facing[i][0]]);
      for (let k = 0; k + 1 < a.rows.length; k++) {
        const [p, q, r, t] = [a.rows[k + 1], b.rows[k + 1], b.rows[k], a.rows[k]], [np, nq, nr, nt] = [facing[i][k + 1], facing[i + 1][k + 1], facing[i + 1][k], facing[i][k]];
        s.lit(m, [p, q, r].map(point), [np, nq, nr]); s.lit(m, [p, r, t].map(point), [np, nr, nt]);
      }
    }
  }
  if (ends.top) street(s, ends, height);
  return ring;
}
/** The flat cut itself: closed by the roof edge above and the two walls beside it, with one large window. */
function street(s, { top, north, south }, height) {
  const flat = ([x, y, h]) => [(x - CORNER[0]) * ALONG[0] + (y - CORNER[1]) * ALONG[1], h];
  const ring = [...[...north].reverse(), ...[...top].reverse().slice(1, -1).map(([x, y]) => [x, y, height([x, y])]), ...south].map(flat);
  for (const f of ShapeUtils.triangulateShape(ring.map((p) => new Vector2(...p)), [])) s.tri(COLORS.cut, ...[f[0], f[2], f[1]].map((k) => cutAt(...ring[k])));
  for (const f of ShapeUtils.triangulateShape(WINDOW.map((p) => new Vector2(...p)), [])) s.tri(COLORS.window, ...[f[0], f[2], f[1]].map((k) => cutAt(...WINDOW[k], 0.08)));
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
  [[[-17, -17.6], [-12.4, -16.6], [-11.4, -14], [-3, -10], [-3, -6], [-17, -6]], 19.2, "red"],
  [[[-16, 4], [-8, 4], [-8, 15], [-16, 15]], 18.3],
];
/** The straight red box behind the red shell, from the scan. */
const BOX = [[-13.7, -8.8], [-9.7, -8.8], [-9.7, 4.6], [-13.7, 4.6]], LID = 26.7;
/** Two bronze sheets beside the gold shell, from the photo: one hangs over the train's way out, one stands at the corner of the red shell. Each is a line of [east, north, bottom, top]. */
const SHEETS = [
  [[15.5, -48.2, 7.8, 17.2], [14.8, -47, 7.7, 17.8], [13.2, -45.8, 7.6, 18], [11.2, -45, 7.6, 18]],
  [[20.3, -5, 3.4, 12.4], [21.2, -2.4, 1.5, 12.2], [21.8, 0.5, 0, 11.4], [21.8, 3.4, -1.5, 9.5]],
];
function sheets(s) {
  for (const line of SHEETS) for (let i = 0; i + 1 < line.length; i++) { const [a, b, c, d] = line[i], [e, f, g, h] = line[i + 1]; for (let k = 0; k < 4; k++) s.quad(COLORS.flap, [a, mix(c, d, k / 4), -b], [e, mix(g, h, k / 4), -f], [e, mix(g, h, (k + 1) / 4), -f], [a, mix(c, d, (k + 1) / 4), -b]); }
}
/** The bands of green and blue glass that lie over the red and gold shells, as plain strips. */
function bands(s) {
  for (const { color, wide, line } of DATA.bands) {
    // A smooth line through the measured points.
    const list = [], n = line.length, at = (i) => line[max(0, min(n - 1, i))];
    for (let i = 0; i + 1 < n; i++) for (let k = 0; k < 3; k++) { const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], t = k / 3; list.push(b.map((v, j) => v + 0.5 * t * (c[j] - a[j] + t * (2 * a[j] - 5 * v + 4 * c[j] - d[j] + t * (3 * (v - c[j]) + d[j] - a[j]))))); }
    list.push(line.at(-1));
    let last;
    const sides = list.map((_, i) => { const a = list[max(0, i - 3)], b = list[min(list.length - 1, i + 3)], l = hypot(b[0] - a[0], b[1] - a[1]); last = l > 1.3 ? [(b[1] - a[1]) / l, (a[0] - b[0]) / l] : last; return last; });
    const edge = (i, k) => { const [x, y, h] = list[i], [u, v] = sides[i] ?? sides.find(Boolean); return [x + (u * k * wide) / 2, h, -(y + (v * k * wide) / 2)]; };
    for (let i = 0; i + 1 < list.length; i++) s.quad(COLORS[color], edge(i, 1), edge(i + 1, 1), edge(i + 1, -1), edge(i, -1));
  }
}
export function museum() {
  const s = shape(), ready = [];
  /** A triangle that already knows how it catches the light. */
  s.lit = (m, corners, normals) => { const list = s.sets.get(m) ?? s.sets.set(m, []).get(m); ready.push([m, list.length, normals.flat()]); s.tri(m, ...corners); };
  for (const name of Object.keys(DATA.volumes)) { const ring = shell(s, name); if (name.startsWith("south")) passage(s, ring, COLORS[name]); }
  well(s);
  for (const [ring, top, color = "flat"] of FLAT) { const r = turned(ring); s.skin(COLORS[color], [FOOT, top].map((h) => r.map(([x, y]) => [x, h, -y])), {}); }
  s.skin(COLORS.red, [FOOT, 13, LID].map((h) => BOX.map(([x, y]) => [x, h, -y])), {});
  sheets(s); bands(s);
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
