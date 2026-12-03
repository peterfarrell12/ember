// @ts-check
// Measuring food from a depth map, on the phone. An iPhone with a LiDAR sensor hands over the distance to
// each point it can see (EmberDepthPlugin.swift); these functions find the surface the food stands on, work
// out how far each point rises above it, and add that up into a volume for each ingredient Ember AI placed
// in the picture. Functions only, with no screen and no network, so they can be tested on made-up scenes.
//
// The rules:
// - The depth map never leaves the phone. Nothing here sends anything anywhere.
// - A volume is not a weight. Grams come from the volume and a density, and stay an estimate.
// - Depth cannot see below a surface, so food in a bowl, a pan or a glass is not measured, and neither is
//   anything too small or too thin for the sensor. Those keep the amount judged by eye.
// - When a measurement cannot be trusted (too side-on, too far, no flat surface found, too few points) it is
//   not used, and the amount judged by eye stands.
//
// Coordinates: the depth map is in the camera sensor's own orientation (landscape). A point is (x right,
// y down, z away from the camera), in metres.

/** Heights below this are sensor noise and count as the surface itself (metres). */
export const DM_FLOOR = 0.004;
/** The smallest volume worth calling measured (millilitres). */
export const DM_MIN_ML = 12;
/** Past this angle from straight above, the far side of a mound hides too much (degrees). */
export const DM_MAX_TILT = 50;
/** Food may stand on a plate whose surface is up to this far above the table (metres). */
const DISH_MAX = 0.035;

/**
 * @typedef {{ dw: number, dh: number, z: Float32Array, conf: Uint8Array | null, fx: number, fy: number,
 *   cx: number, cy: number, up: number[], rot: number }} DepthMap
 */

/**
 * The depth map as the phone sent it, checked and unpacked, or null when it is not usable.
 * `depth` is base64 of little-endian 16-bit millimetres, `conf` base64 of one byte a point (0 low, 2 high).
 * @param {any} d
 * @returns {DepthMap | null}
 */
export function depthUnpack(d) {
  if (!d || typeof d !== 'object') return null;
  const dw = d.dw | 0,
    dh = d.dh | 0;
  if (dw < 32 || dh < 32 || dw * dh > 1 << 20) return null;
  const nums = [d.fx, d.fy, d.cx, d.cy];
  if (nums.some(x => typeof x !== 'number' || !Number.isFinite(x)) || d.fx <= 0 || d.fy <= 0) return null;
  const up = Array.isArray(d.up) && d.up.length === 3 ? d.up.map(Number) : null;
  if (!up || up.some(x => !Number.isFinite(x))) return null;
  const len = Math.hypot(up[0], up[1], up[2]);
  if (len < 0.5) return null;
  let raw, cf;
  try {
    raw = bytes(d.depth);
    cf = d.conf ? bytes(d.conf) : null;
  } catch (e) {
    return null;
  }
  if (raw.length !== dw * dh * 2) return null;
  const z = new Float32Array(dw * dh);
  for (let i = 0; i < z.length; i++) z[i] = (raw[2 * i] | (raw[2 * i + 1] << 8)) / 1000;
  return {
    dw,
    dh,
    z,
    conf: cf && cf.length === dw * dh ? cf : null,
    fx: d.fx,
    fy: d.fy,
    cx: d.cx,
    cy: d.cy,
    up: up.map(x => x / len),
    rot: [0, 90, 180, 270].includes(d.rot) ? d.rot : 0,
  };
}
const bytes = (/** @type {string} */ b64) => {
  const s = atob(String(b64));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
};

/**
 * A box in the upright photo, as fractions [left, top, right, bottom], turned into the same box on the
 * sensor's own picture. `rot` is how far the sensor's picture was turned clockwise to stand the photo upright.
 * @param {number[]} b
 * @param {number} rot
 */
export function boxToSensor(b, rot) {
  const pt = (/** @type {number} */ u, /** @type {number} */ v) =>
    rot === 90 ? [v, 1 - u] : rot === 180 ? [1 - u, 1 - v] : rot === 270 ? [1 - v, u] : [u, v];
  const [x0, y0] = pt(b[0], b[1]),
    [x1, y1] = pt(b[2], b[3]);
  return [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)];
}

const dot = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (/** @type {number[]} */ a, /** @type {number[]} */ b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (/** @type {number[]} */ a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/* The same scene must always give the same answer, so the "random" picks come from a fixed sequence. */
const seq = (/** @type {number} */ seed) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};

/**
 * The flat surface the food stands on: the plane, roughly level, that the most points lie on.
 * Returns its normal (pointing up, towards the camera) and offset, so that a point's height above it is
 * n·P + d, or null when no level surface holds enough of the picture.
 * @param {DepthMap} m
 * @returns {{ n: number[], d: number, share: number } | null}
 */
export function findSurface(m) {
  const { dw, dh, z, conf, fx, fy, cx, cy, up } = m;
  /* a sample of the trustworthy points, in metres */
  const pts = [];
  const stride = Math.max(1, Math.round(Math.sqrt((dw * dh) / 6000)));
  for (let y = 0; y < dh; y += stride)
    for (let x = 0; x < dw; x += stride) {
      const i = y * dw + x,
        Z = z[i];
      if (!(Z > 0.12 && Z < 2) || (conf && conf[i] < 1)) continue;
      pts.push([((x - cx) * Z) / fx, ((y - cy) * Z) / fy, Z]);
    }
  if (pts.length < 200) return null;
  const rnd = seq(20261203);
  const TOL = 0.006,
    LEVEL = Math.cos((22 * Math.PI) / 180);
  let best = null,
    bestN = 0;
  for (let k = 0; k < 300; k++) {
    const a = pts[(rnd() * pts.length) | 0],
      b = pts[(rnd() * pts.length) | 0],
      c = pts[(rnd() * pts.length) | 0];
    let n = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
    if (Math.hypot(n[0], n[1], n[2]) < 1e-7) continue;
    n = unit(n);
    if (dot(n, up) < 0) n = [-n[0], -n[1], -n[2]];
    if (dot(n, up) < LEVEL) continue; // a wall, the side of a box: not what food stands on
    const d = -dot(n, a);
    let cnt = 0;
    for (const p of pts) if (Math.abs(dot(n, p) + d) < TOL) cnt++;
    if (cnt > bestN) {
      bestN = cnt;
      best = { n, d };
    }
  }
  if (!best || bestN < Math.max(120, pts.length * 0.12)) return null;
  /* settle it on every point that agrees: least squares for height along the first normal, over two axes across it */
  const n0 = best.n,
    e1 = unit(cross(n0, Math.abs(n0[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0])),
    e2 = cross(n0, e1);
  let sxx = 0,
    sxy = 0,
    sx = 0,
    syy = 0,
    sy = 0,
    s1 = 0,
    sxh = 0,
    syh = 0,
    sh = 0;
  for (const p of pts) {
    const h = dot(n0, p) + best.d;
    if (Math.abs(h) >= TOL) continue;
    const u = dot(e1, p),
      v = dot(e2, p);
    sxx += u * u;
    sxy += u * v;
    sx += u;
    syy += v * v;
    sy += v;
    s1 += 1;
    sxh += u * h;
    syh += v * h;
    sh += h;
  }
  const sol = solve3(
    [
      [sxx, sxy, sx],
      [sxy, syy, sy],
      [sx, sy, s1],
    ],
    [sxh, syh, sh],
  );
  if (!sol) return { n: n0, d: best.d, share: bestN / pts.length };
  /* h = a·u + b·v + c  is the plane  (n0 - a·e1 - b·e2)·P + d0 - c = 0 */
  const raw = [
    n0[0] - sol[0] * e1[0] - sol[1] * e2[0],
    n0[1] - sol[0] * e1[1] - sol[1] * e2[1],
    n0[2] - sol[0] * e1[2] - sol[1] * e2[2],
  ];
  const l = Math.hypot(raw[0], raw[1], raw[2]);
  return { n: [raw[0] / l, raw[1] / l, raw[2] / l], d: (best.d - sol[2]) / l, share: bestN / pts.length };
}
function solve3(/** @type {number[][]} */ A, /** @type {number[]} */ b) {
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < 3; c++) {
    let p = c;
    for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < 3; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k < 4; k++) M[r][k] -= f * M[c][k];
    }
  }
  return [M[0][3] / M[0][0], M[1][3] / M[1][1], M[2][3] / M[2][2]];
}

/**
 * The volume standing in each region of the picture.
 * A region is one ingredient, or several mixed together: a list of boxes on the upright photo.
 * @param {DepthMap} m
 * @param {number[][][]} regions
 * @returns {{ ok: boolean, why: string, tilt: number, far: number, items: { ml: number, px: number, base: number, sure: number }[] }}
 */
export function measure(m, regions) {
  const none = (/** @type {string} */ why, tilt = 0, far = 0) => ({ ok: false, why, tilt, far, items: [] });
  if (!m) return none('nodepth');
  const s = findSurface(m);
  if (!s) return none('nosurface');
  const tilt = (Math.acos(Math.min(1, Math.abs(s.n[2]))) * 180) / Math.PI;
  /* how far away the surface is, straight ahead */
  const far = Math.abs(s.n[2]) > 1e-6 ? -s.d / s.n[2] : 0;
  if (tilt > DM_MAX_TILT) return none('sideon', tilt, far);
  if (!(far > 0.15 && far < 1.2)) return none(far <= 0.15 ? 'near' : 'far', tilt, far);

  const { dw, dh, z, conf, fx, fy, cx, cy, rot } = m;
  const boxes = regions.map(r => r.map(b => boxToSensor(b, rot)));
  const inBox = (/** @type {number[]} */ b, /** @type {number} */ u, /** @type {number} */ v) =>
    u >= b[0] && u <= b[2] && v >= b[1] && v <= b[3];
  /* which region each point belongs to: where boxes overlap, the one whose middle is nearest */
  const own = new Int16Array(dw * dh).fill(-1);
  const h = new Float32Array(dw * dh);
  const ok = new Uint8Array(dw * dh);
  for (let y = 0; y < dh; y++)
    for (let x = 0; x < dw; x++) {
      const i = y * dw + x,
        Z = z[i];
      if (!(Z > 0.1 && Z < 2.5)) continue;
      ok[i] = conf && conf[i] < 1 ? 1 : 2;
      h[i] = s.n[0] * (((x - cx) * Z) / fx) + s.n[1] * (((y - cy) * Z) / fy) + s.n[2] * Z + s.d;
      const u = (x + 0.5) / dw,
        v = (y + 0.5) / dh;
      let bestD = Infinity;
      boxes.forEach((bs, r) => {
        for (const b of bs)
          if (inBox(b, u, v)) {
            const d = Math.hypot((u - (b[0] + b[2]) / 2) / (b[2] - b[0]), (v - (b[1] + b[3]) / 2) / (b[3] - b[1]));
            if (d < bestD) {
              bestD = d;
              own[i] = r;
            }
          }
      });
    }
  /* the level of a plate, where the food is on one: the commonest low height outside every region */
  const lows = [];
  for (let i = 0; i < own.length; i++)
    if (ok[i] === 2 && own[i] < 0 && h[i] > 0.002 && h[i] < DISH_MAX) lows.push(h[i]);

  const items = boxes.map((bs, r) => {
    /* the surface just around this region: a band outside its boxes, not inside anybody else's */
    let l = 1,
      t = 1,
      rr = 0,
      bb = 0;
    for (const b of bs) {
      l = Math.min(l, b[0]);
      t = Math.min(t, b[1]);
      rr = Math.max(rr, b[2]);
      bb = Math.max(bb, b[3]);
    }
    const padX = Math.max((rr - l) * 0.2, 6 / dw),
      padY = Math.max((bb - t) * 0.2, 6 / dh);
    const ring = [];
    const x0 = Math.max(0, Math.floor((l - padX) * dw)),
      x1 = Math.min(dw - 1, Math.ceil((rr + padX) * dw)),
      y0 = Math.max(0, Math.floor((t - padY) * dh)),
      y1 = Math.min(dh - 1, Math.ceil((bb + padY) * dh));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const i = y * dw + x;
        if (ok[i] === 2 && own[i] < 0 && h[i] > -0.01 && h[i] < DISH_MAX) ring.push(h[i]);
      }
    let base = 0;
    if (ring.length >= 25) base = pct(ring, 0.25);
    else if (lows.length >= 200) base = pct(lows, 0.5);
    base = Math.min(DISH_MAX, Math.max(0, base));
    let vol = 0,
      px = 0,
      good = 0;
    for (let y = 0; y < dh; y++)
      for (let x = 0; x < dw; x++) {
        const i = y * dw + x;
        if (own[i] !== r || !ok[i]) continue;
        px++;
        if (ok[i] === 2) good++;
        const up = h[i] - base;
        if (up <= DM_FLOOR) continue;
        const Z = z[i],
          dx = (x - cx) / fx,
          dy = (y - cy) / fy;
        /* the patch of surface this point stands for, laid on the plane */
        const area = (Z * Z) / (fx * fy) / Math.max(0.2, Math.abs(s.n[0] * dx + s.n[1] * dy + s.n[2]));
        vol += Math.min(up, 0.25) * area;
      }
    return { ml: vol * 1e6, px, base, sure: px ? good / px : 0 };
  });
  return { ok: true, why: '', tilt, far, items };
}
function pct(/** @type {number[]} */ a, /** @type {number} */ p) {
  const s = Float64Array.from(a).sort();
  return s[Math.min(s.length - 1, Math.max(0, Math.round((s.length - 1) * p)))];
}

/* Where depth can be believed: food standing on something flat. */
const FLAT = ['plate', 'board', 'table', ''];

/**
 * Which of a photo's items can be measured, grouped into regions. Items mixed together in one place are one
 * region, measured as a whole and shared out afterwards.
 * @param {{ how: string, box: number[] | null, on: string, gml: number | null }[]} infos one for each item, in order
 * @returns {number[][]} regions, each a list of item indexes
 */
export function depthRegions(infos) {
  const can = infos.map(
    p => !!p && !!p.box && (p.how === 'mound' || p.how === 'mix') && FLAT.includes(p.on || '') && p.gml != null,
  );
  /** @type {number[][]} */
  const groups = [];
  infos.forEach((p, i) => {
    if (!can[i]) return;
    const g =
      p.how === 'mix'
        ? groups.find(g =>
            g.some(
              j =>
                infos[j].how === 'mix' &&
                overlap(/** @type {number[]} */ (infos[j].box), /** @type {number[]} */ (p.box)) > 0.5,
            ),
          )
        : null;
    if (g) g.push(i);
    else groups.push([i]);
  });
  return groups;
}
/* How much of the smaller box lies inside the other. */
function overlap(/** @type {number[]} */ a, /** @type {number[]} */ b) {
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]),
    hgt = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  if (w <= 0 || hgt <= 0) return 0;
  const small = Math.min((a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1]));
  return small > 0 ? (w * hgt) / small : 0;
}

/**
 * Grams for each measured item: the measured volume, shared between the items of a region in the proportions
 * Ember AI saw, times each one's density. An item that could not be measured is left out of the answer.
 * @param {{ grams: number, gml: number | null }[]} items the amounts judged by eye, and each food's grams per millilitre
 * @param {number[][]} groups from depthRegions
 * @param {{ ml: number, px: number, sure: number }[]} measured from measure(), one for each group
 * @returns {Map<number, { grams: number, ml: number }>}
 */
export function depthGrams(items, groups, measured) {
  const out = new Map();
  groups.forEach((g, k) => {
    const m = measured[k];
    if (!m || !(m.ml >= DM_MIN_ML) || m.ml > 4000 || m.px < 40 || m.sure < 0.6) return;
    const vols = g.map(i => {
      const it = items[i];
      return it && it.gml && it.gml > 0 && it.grams > 0 ? it.grams / it.gml : 0;
    });
    const sum = vols.reduce((a, b) => a + b, 0);
    if (vols.some(v => !(v > 0)) || !(sum > 0)) return;
    g.forEach((i, n) => {
      const ml = (m.ml * vols[n]) / sum;
      out.set(i, { grams: Math.max(1, Math.round(ml * /** @type {number} */ (items[i].gml))), ml });
    });
  });
  return out;
}

/** What to tell the person when a measurement was not used. */
export function depthWhy(/** @type {string} */ why) {
  return (
    {
      sideon: 'The phone was too side-on to measure, so amounts are by eye. Hold it more directly above next time.',
      far: 'The food was too far away to measure, so amounts are by eye. About 30 to 40 cm above works best.',
      near: 'The phone was too close to measure, so amounts are by eye. About 30 to 40 cm above works best.',
      nosurface: 'No flat surface was found under the food, so amounts are by eye.',
      nodepth: 'The depth sensor gave nothing usable, so amounts are by eye.',
    }[why] || ''
  );
}
