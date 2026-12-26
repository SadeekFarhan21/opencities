// Seattle's Museum of Pop Culture: its folded roofs, measured by the public laser scan and drawn as plain smooth shells.
// Run with: node site/scripts/art/seattle-mopop.mjs OUT_FOLDER
// Then put it on the map with npm run landmark. The command is printed.
// Laser scan: USGS 3DEP, King County 2021, https://s3-us-west-2.amazonaws.com/usgs-lidar-public/WA_KingCo_1_2021/ept.json. Outline, monorail and color names: OpenStreetMap.
// Photo: "Aerial view of EMPSFM" by EMP|SFM (2008), CC BY-SA 3.0, https://commons.wikimedia.org/wiki/File:Aerial_view_of_EMPSFM.jpg
// seattle-mopop.json holds the measurements. The roofs are from the scan: one surface for each volume, on a grid of 1 m or half a meter, with the sharpest folds as lines of their own. Points known from the scan showed where the photo was taken from, to about a meter on the building, and that camera gave what the scan can't see: how the walls belly out and tuck in, the flat cut at the street with its window, the creases of the gold shell, the canopy at the street, and where the glass bands run. The scan's points on the glass gave the bands their height.
// The building is recent (Frank Gehry, 2000), so on purpose there are only its large shapes and colors: no panels, seams, signs, doors or steel frames, and the glass bands are strips of broad cells of an estimated size, with gaps that let you see through.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { ShapeUtils, Vector2 } from "three";
import { cross, dot, glb, mix, shape, sub, unit } from "./tools.mjs";

const { PI, abs, ceil, floor, hypot, max, min, sin } = Math;
const SPOT = [47.6215, -122.3481], DATA = JSON.parse(readFileSync(new URL("seattle-mopop.json", import.meta.url), "utf8"));
/** Meters above the ground at SPOT: where the walls end in the ground, and the clear height over the monorail. */
const FOOT = -2, CLEAR = 15;
// Which shell has which color is from the photo and OpenStreetMap; the shades are estimated from the photo.
// Bright metal has three shades: for the roof, for the wall down to its widest line, and for the wall that tucks in below it. Polished metal mirrors a blue sky from above and a dark street from below, and this keeps silver from turning blue on top and beige on the sides. How much they differ is a choice, made beside the photo.
// The light model holds 18 colors at most, so there can't be more shades than these.
const SILVER = "metal #ffffff", BRONZE = "metal #fffffe", SHADES = { [SILVER]: ["#e6d7c2", "#c0bcb8", "#8e8e93"], [BRONZE]: ["#c69466", "#926c4c", "#5f4633"] };
const COLORS = { northwest: SILVER, "northeast-low": SILVER, northeast: SILVER, southeast: BRONZE, center: "metal #4a2430", "center roof": "dull #a48a6b", southwest: "metal #b9cae0", red: "paint #c0211b", flap: "metal #6f4a32", passage: "metal #5f4633", flat: "dull #8e8e93", cut: "paint #9c9184", window: "glass #23282c", green: "glass #86ab92", "green pale": "glass #c2d6c6", blue: "glass #7f9dc8", "blue pale": "glass #c0d2e8", pale: "glass #86ab92", "pale pale": "glass #c2d6c6" };
const linear = (hex) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));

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
function heightIn({ from: [x0, y0], wide, heights, step = 1 }) {
  const at = (i, j) => heights[j * wide + i] / 100;
  return ([x, y]) => { const u = (x - x0) / step, v = (y - y0) / step, i = max(0, min(wide - 2, floor(u))), j = max(0, min(heights.length / wide - 2, floor(v))), a = u - i, b = v - j; return mix(mix(at(i, j), at(i + 1, j), a), mix(at(i, j + 1), at(i + 1, j + 1), a), b); };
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

/** How far apart the points of a roof are, in meters, where it isn't 1.1. */
const STEPS = { center: 6, northeast: 0.9, red: 1.25, southwest: 1.4 };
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

/** Triangles between points seen from above, each as three numbers in the list, with no long thin ones where it can be helped (Delaunay). */
function net(points) {
  const far = 1e4, all = [...points, [-far, -far], [far, -far], [0, far]], n = points.length;
  const round = (a, b, c) => { const [[p, q], [r, s], [t, u]] = [all[a], all[b], all[c]], d = 2 * (p * (s - u) + r * (u - q) + t * (q - s)), k = p * p + q * q, l = r * r + s * s, m = t * t + u * u, x = (k * (s - u) + l * (u - q) + m * (q - s)) / d, y = (k * (t - r) + l * (p - t) + m * (r - p)) / d; return { f: [a, b, c], x, y, r: hypot(x - p, y - q) }; };
  let list = [round(n, n + 1, n + 2)];
  points.forEach(([x, y], i) => {
    const open = new Map(), kept = [];
    for (const t of list) {
      if (hypot(t.x - x, t.y - y) >= t.r) { kept.push(t); continue; }
      t.f.forEach((a, k) => { const b = t.f[(k + 1) % 3]; if (!open.delete(`${b},${a}`)) open.set(`${a},${b}`, [a, b]); });
    }
    list = [...kept, ...[...open.values()].map(([a, b]) => round(a, b, i))];
  });
  return list.map((t) => t.f).filter((f) => max(...f) < n);
}
/** A fold in a roof: lines beside each other, from one foot over the top to the other foot, each with a point about every `step` meters. */
const foldLines = (rows, step) => { const n = ceil(max(...rows.map((r) => r.slice(1).reduce((d, p, i) => d + hypot(p[0] - r[i][0], p[1] - r[i][1]), 0))) / step); return rows.map((r) => Array.from({ length: n + 1 }, (_, k) => { const at = (k / n) * (r.length - 1), i = min(r.length - 2, floor(at)); return r[i].map((v, j) => mix(v, r[i + 1][j], at - i)); })); };

/** One shell: its measured roof, and walls that bend over from the roof edge, swell, and tuck in at the foot. */
function shell(s, name) {
  const data = DATA.volumes[name], height = heightIn(data), m = COLORS[name], roof = COLORS[`${name} roof`] ?? m, parts = runs(turned(data.edge), 0.9), ring = parts.flatMap((r) => r.slice(0, -1));
  const slope = ([x, y]) => { const d = 0.7; return [(height([x + d, y]) - height([x - d, y])) / (2 * d), (height([x, y + d]) - height([x, y - d])) / (2 * d)]; }, lean = (p) => { const [a, b] = slope(p); return unit([-a, 1, b]); };
  const step = STEPS[name] ?? 1.1, folds = (data.folds ?? []).map((rows) => foldLines(rows, 0.8)), edge = [], sharp = new Set();
  const ends = [];
  for (const part of parts) {
    // Where the way through begins, the line gets a point that both ends the wall down to the ground and starts the one over the train.
    const line = [], over = [];
    part.forEach((p, i) => {
      const q = part[i - 1], under = inside(p, TUNNEL);
      if (q && under !== over.at(-1)) { const at = crossing(q, p, TUNNEL); line.push(at, at); over.push(!under, under); }
      line.push(p); over.push(under);
    });
    edge.push(...line.slice(0, -1).filter((p, i) => !i || hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) > 1e-6));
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
      // Behind another shell, fewer rows will do.
      return { p, rows, plain: Object.entries(DATA.volumes).some(([other, { edge: e }]) => other !== name && inside(p, e) && height(p) < heightIn(DATA.volumes[other])(p) + 1), soft, under, lean: lean(p) };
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
      const last = a.rows.length - 1, jump = a.plain && b.plain ? 4 : 1;
      for (let k = 0; k < last; k += jump) {
        const l = min(last, k + jump), [p, q, r, t] = [a.rows[l], b.rows[l], b.rows[k], a.rows[k]], [np, nq, nr, nt] = [facing[i][l], facing[i + 1][l], facing[i + 1][k], facing[i][k]];
        const [up, down] = [k, l].map((v) => (v <= (a.soft > 0.3 ? 1 : 0) ? 0 : v <= UPPER || a.under ? 1 : 2));
        s.lit(m, [p, q, r].map(point), [np, nq, nr], [down, down, up]); s.lit(m, [p, r, t].map(point), [np, nr, nt], [down, up, up]);
      }
    }
  }
  if (ends.top) street(s, ends, height);
  // The roof: a net between its edge, its folds and points spread evenly over the rest. Sides of its triangles run along every fold, so the folds stay sharp.
  const holes = [...folds.map((rows) => [...rows[0], ...[...rows.at(-1)].reverse()]), ...(name === "center" ? [WELL] : [])], sill = name === "center" ? WELL.flatMap((p, i) => { const q = WELL[(i + 1) % 4], n = ceil(hypot(q[0] - p[0], q[1] - p[1])); return Array.from({ length: n }, (_, k) => mix2(p, q, k / n)); }) : [];
  const points = edge.map((p) => [...p, height(p)]);
  for (const p of folds.flat(2)) if (inside(p, edge) && nearest(p, edge).off > 0.35) { sharp.add(points.length); points.push(p); }
  for (const p of sill) points.push([...p, height(p)]);
  const fixed = points.slice(edge.length), xs = edge.map((p) => p[0]), ys = edge.map((p) => p[1]);
  for (let j = 0, y = min(...ys); y < max(...ys); y += step * 0.866, j++) for (let x = min(...xs) + (j % 2) * step * 0.5; x < max(...xs); x += step) {
    const p = [x + sin(j * 7 + x * 5) * 0.02, y + sin(x * 9 + j) * 0.02];
    if (inside(p, edge) && nearest(p, edge).off > step * 0.55 && !holes.some((h) => inside(p, h)) && !fixed.some((q) => hypot(p[0] - q[0], p[1] - q[1]) < step * 0.6)) points.push([...p, height(p)]);
  }
  const up = ([x, y, h]) => [x, h, -y], faces = net(points).filter((f) => { const c = [0, 1].map((j) => f.reduce((t, i) => t + points[i][j], 0) / 3); return inside(c, edge) && !(name === "center" && inside(c, WELL)); }).map((f) => { const [a, b, c] = f.map((i) => up(points[i])), n = cross(sub(b, a), sub(c, a)); return n[1] < 0 ? { f: [f[0], f[2], f[1]], n: n.map((v) => -v) } : { f, n }; });
  // Beside a fold, faces share their light only with those that lie almost the same way. Elsewhere the measured slope tells.
  const around = new Map(), touches = new Set();
  for (const { f, n } of faces) for (const i of f) { if (!around.has(i)) around.set(i, []); around.get(i).push(n); if (f.some((k) => sharp.has(k))) touches.add(i); }
  for (const { f, n } of faces) s.lit(roof, f.map((i) => up(points[i])), f.map((i) => (touches.has(i) && i >= edge.length ? unit(around.get(i).filter((o) => dot(unit(o), unit(n)) > 0.75).reduce((t, o) => t.map((v, j) => v + o[j]), [0, 0, 0])) : lean(points[i]))), f.map(() => (n[1] / hypot(...n) > 0.4 ? 0 : 1)));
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
/** The red canopy at the street, from the photo, as two rows of [east, north, height] points. How far it stands out is estimated. */
const CANOPY = [
  [[22.6, 20.6, 4.2], [22.6, 26.4, 4.4], [22.4, 33, 4.3]],
  [[26.6, 22, 1.9], [26.3, 27, 2.1], [26.1, 31.8, 1.8]],
];
function canopy(s) {
  const at = ([x, y, h]) => [x, h, -y];
  const [top, low] = CANOPY, end = top.at(-1), tip = low.at(-1), left = low[0];
  for (let k = 0; k < 2; k++) s.quad(COLORS.red, at(low[k]), at(low[k + 1]), at(top[k + 1]), at(top[k]));
  s.tri(COLORS.red, at(tip), at([23, 34.2, 3.2]), at(end));
  // Its south end comes down to the ground.
  s.quad(COLORS.red, at([22.4, 20.8, FOOT]), at([left[0], left[1], FOOT]), at(left), at(top[0]));
}
/** The bands of green and blue glass that lie over the red and gold shells, as plain strips one cell long: every second pair of cells is paler, as if it mirrored the sky. */
function bands(s) {
  s.glass = new Map();
  for (const { color, wide, line } of DATA.bands) {
    // A smooth line through the measured points, cut into even lengths.
    const fine = [], list = [], n = line.length, at = (i) => line[max(0, min(n - 1, i))];
    for (let i = 0; i + 1 < n; i++) for (let k = 0; k < 8; k++) { const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], t = k / 8; fine.push(b.map((v, j) => v + 0.5 * t * (c[j] - a[j] + t * (2 * a[j] - 5 * v + 4 * c[j] - d[j] + t * (3 * (v - c[j]) + d[j] - a[j]))))); }
    fine.push(line.at(-1));
    const far = [0];
    for (let i = 1; i < fine.length; i++) far.push(far[i - 1] + hypot(...sub(fine[i], fine[i - 1])));
    const many = max(1, Math.round(far.at(-1) / CELL));
    for (let i = 0, k = 1; i <= many; i++) { const d = (far.at(-1) * i) / many; while (k + 1 < far.length && far[k] < d) k++; list.push(fine[k].map((v, j) => mix(fine[k - 1][j], v, min(1, (d - far[k - 1]) / (far[k] - far[k - 1] || 1))))); }
    let last;
    const sides = list.map((_, i) => { const a = list[max(0, i - 2)], b = list[min(list.length - 1, i + 2)], l = hypot(b[0] - a[0], b[1] - a[1]); last = l > 1.3 ? [(b[1] - a[1]) / l, (a[0] - b[0]) / l] : last; return last; });
    const edge = (i, k) => { const [x, y, h] = list[i], [u, v] = sides[i] ?? sides.find(Boolean); return [x + (u * k * wide) / 2, h, -(y + (v * k * wide) / 2)]; };
    const across = Math.round(wide / CELL);
    for (let i = 0; i < many; i++) {
      const m = COLORS[`${color}${floor(i / 2 + 0.5) % 2 ? " pale" : ""}`], set = s.glass.get(m) ?? s.glass.set(m, { position: [], uv: [] }).get(m), [a, b, c, d] = [edge(i, 1), edge(i + 1, 1), edge(i + 1, -1), edge(i, -1)];
      set.position.push(...a, ...b, ...c, ...a, ...c, ...d); set.uv.push(0, 0, 0, 1, across, 1, 0, 0, across, 1, across, 0);
    }
  }
}
/** One cell of the glass bands, in meters: broad on purpose. The picture is a pane with a gap around it, so what lies behind a band shows through. */
const CELL = 1.3;
async function finish(s) {
  const file = glb(s);
  const size = 64, gap = 3, pane = Buffer.alloc(size * size * 4, 255);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) pane[(y * size + x) * 4 + 3] = min(x, y, size - 1 - x, size - 1 - y) < gap ? 0 : 236;
  const png = await sharp(pane, { raw: { width: size, height: size, channels: 4 } }).png().toBuffer(), long = file.readUInt32LE(12), g = JSON.parse(file.subarray(20, 20 + long).toString()), chunks = [file.subarray(28 + long)];
  let at = chunks[0].length;
  const add = (b) => { const more = Buffer.alloc((4 - (b.length % 4)) % 4), view = g.bufferViews.push({ buffer: 0, byteOffset: at, byteLength: b.length }) - 1; chunks.push(b, more); at += b.length + more.length; return view; };
  const list = (v, type, n) => g.accessors.push({ bufferView: add(Buffer.from(new Float32Array(v).buffer)), componentType: 5126, count: v.length / n, type }) - 1, line = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  // Bright metal has its own shade at each corner.
  [...s.sets.keys()].forEach((m, i) => { if (s.tints.has(m)) g.meshes[0].primitives[i].attributes.COLOR_0 = list(s.tints.get(m), "VEC3", 3); });
  g.images = [{ mimeType: "image/png", bufferView: add(png) }]; g.textures = [{ source: 0 }];
  for (const [m, { position, uv }] of s.glass) {
    const [name, hex] = m.split(" "), material = g.materials.push({ name, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, baseColorFactor: [...[1, 3, 5].map((k) => line(parseInt(hex.slice(k, k + 2), 16) / 255)), 1], metallicFactor: 0 } }) - 1;
    g.meshes[0].primitives.push({ attributes: { POSITION: list(position, "VEC3", 3), TEXCOORD_0: list(uv, "VEC2", 2) }, material });
  }
  g.buffers[0].byteLength = at;
  let head = JSON.stringify(g); head += " ".repeat((4 - (Buffer.byteLength(head) % 4)) % 4);
  const u = (...v) => Buffer.from(new Uint32Array(v).buffer);
  return Buffer.concat([u(0x46546c67, 2, 28 + head.length + at, head.length, 0x4e4f534a), Buffer.from(head), u(at, 0x004e4942), ...chunks]);
}
export function museum() {
  const s = shape(), ready = [];
  /** A triangle that already knows how it catches the light. */
  s.tints = new Map();
  s.lit = (m, corners, normals, shades) => { if (SHADES[m]) (s.tints.get(m) ?? s.tints.set(m, []).get(m)).push(...shades.flatMap((k) => linear(SHADES[m][k]))); const list = s.sets.get(m) ?? s.sets.set(m, []).get(m); ready.push([m, list.length, normals.flat()]); s.tri(m, ...corners); };
  for (const name of Object.keys(DATA.volumes)) { const ring = shell(s, name); if (name.startsWith("south")) passage(s, ring, name === "southeast" ? COLORS.passage : COLORS[name]); }
  well(s);
  for (const [ring, top, color = "flat"] of FLAT) { const r = turned(ring); s.skin(COLORS[color], [FOOT, top].map((h) => r.map(([x, y]) => [x, h, -y])), {}); }
  s.skin(COLORS.red, [FOOT, 13, LID].map((h) => BOX.map(([x, y]) => [x, h, -y])), {});
  sheets(s); canopy(s); bands(s);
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
  writeFileSync(file, await finish(s));
  console.log([...s.sets].map(([m, p]) => `${m}: ${p.length / 9}`).join("\n"));
  console.log(`npm run landmark -- places/us/seattle ${file} --building w161587742 --at="${SPOT.join(", ")}" --name "Museum of Pop Culture" --license MIT --source https://github.com/william-wei-zhu/opencities/blob/main/site/scripts/art/seattle-mopop.mjs`);
}
