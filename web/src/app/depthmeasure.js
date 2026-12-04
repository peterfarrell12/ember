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
export const DM_MAX_TILT = 40;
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
 * @param {boolean[]} [dish] for each region, true when Ember AI saw it standing on a plate
 * @returns {{ ok: boolean, why: string, tilt: number, far: number, items: { ml: number, px: number, base: number, flat: boolean, sure: number }[] }}
 */
export function measure(m, regions, dish) {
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
  /* where each point stands on the surface, along two directions that lie in it */
  const gu = new Float32Array(dw * dh),
    gv = new Float32Array(dw * dh);
  const k0 = Math.hypot(1 - s.n[0] * s.n[0], s.n[0] * s.n[1], s.n[0] * s.n[2]) || 1;
  const e1 = [(1 - s.n[0] * s.n[0]) / k0, (-s.n[0] * s.n[1]) / k0, (-s.n[0] * s.n[2]) / k0];
  const e2 = [s.n[1] * e1[2] - s.n[2] * e1[1], s.n[2] * e1[0] - s.n[0] * e1[2], s.n[0] * e1[1] - s.n[1] * e1[0]];
  const ok = new Uint8Array(dw * dh);
  for (let y = 0; y < dh; y++)
    for (let x = 0; x < dw; x++) {
      const i = y * dw + x,
        Z = z[i];
      if (!(Z > 0.1 && Z < 2.5)) continue;
      ok[i] = conf && conf[i] < 1 ? 1 : 2;
      const X = ((x - cx) * Z) / fx,
        Y = ((y - cy) * Z) / fy;
      h[i] = s.n[0] * X + s.n[1] * Y + s.n[2] * Z + s.d;
      gu[i] = e1[0] * X + e1[1] * Y + e1[2] * Z;
      gv[i] = e2[0] * X + e2[1] * Y + e2[2] * Z;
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
  /* The same heights with the sensor's noise averaged away over the points around each one, for finding
     the level things stand on. The food itself is added up from the heights as they came. */
  const hm = new Float32Array(dw * dh);
  {
    const W = dw + 1,
      sum = new Float64Array(W * (dh + 1)),
      cnt = new Int32Array(W * (dh + 1));
    for (let y = 0; y < dh; y++)
      for (let x = 0; x < dw; x++) {
        const i = y * dw + x,
          j = (y + 1) * W + x + 1;
        sum[j] = (ok[i] ? h[i] : 0) + sum[j - 1] + sum[j - W] - sum[j - W - 1];
        cnt[j] = (ok[i] ? 1 : 0) + cnt[j - 1] + cnt[j - W] - cnt[j - W - 1];
      }
    for (let y = 0; y < dh; y++)
      for (let x = 0; x < dw; x++) {
        const xa = Math.max(0, x - 2),
          xb = Math.min(dw, x + 3),
          ya = Math.max(0, y - 2),
          yb = Math.min(dh, y + 3);
        const n = cnt[yb * W + xb] - cnt[ya * W + xb] - cnt[yb * W + xa] + cnt[ya * W + xa];
        hm[y * dw + x] = n ? (sum[yb * W + xb] - sum[ya * W + xb] - sum[yb * W + xa] + sum[ya * W + xa]) / n : 0;
      }
  }
  /* When something lies well below the surface that was found, that surface is itself a plate or a board
     seen from close up, with the table beyond it: the food stands on it directly. */
  let under = 0,
    all = 0;
  for (let i = 0; i < own.length; i++)
    if (ok[i] === 2) {
      all++;
      if (h[i] < -0.004) under++;
    }
  const raisedSurface = all > 0 && under / all > 0.015;
  /* heights outside every region that could be the surface of a plate */
  const lows = [];
  for (let i = 0; i < own.length; i++)
    if (ok[i] === 2 && own[i] < 0 && hm[i] > 0.003 && hm[i] < DISH_MAX) lows.push(hm[i]);

  /* Each line of sight leaves the camera at its own angle, so on a slope, or up the side of something tall,
     the points land closer together or further apart on the surface than they would on the flat. The volume
     is therefore added up from where the points really stand (below), not by counting each as the same patch,
     which would add to a tall food seen from the side and take from a mound. */
  /* which way round the two directions run in the picture */
  const turn = e1[0] * e2[1] - e1[1] * e2[0] >= 0 ? 1 : -1;

  const seen = new Int32Array(dw * dh).fill(-1);
  const items = boxes.map((bs, r) => {
    /* the part of the picture this region may draw on: its boxes and a band around them */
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
    const x0 = Math.max(0, Math.floor((l - padX) * dw)),
      x1 = Math.min(dw - 1, Math.ceil((rr + padX) * dw)),
      y0 = Math.max(0, Math.floor((t - padY) * dh)),
      y1 = Math.min(dh - 1, Math.ceil((bb + padY) * dh));
    /* what the food stands on. Beside the boxes is the best witness. On a plate the table may be in the band
       too, and a loose box may take in the whole plate, so there the plate's own level is looked for: the
       lowest level above the table that a fair share of the points sit at. */
    const ring = [],
      near = [];
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const i = y * dw + x;
        if (ok[i] !== 2 || (own[i] !== r && own[i] >= 0)) continue;
        if (own[i] < 0 && hm[i] > -0.01 && hm[i] < DISH_MAX) ring.push(hm[i]);
        if (hm[i] > 0.003 && hm[i] < DISH_MAX) near.push(hm[i]);
      }
    let base = ring.length >= 25 ? pct(ring, 0.25) : 0;
    let flat = true;
    if (dish && dish[r] && !raisedSurface) {
      const needNear = Math.max(25, (x1 - x0 + 1) * (y1 - y0 + 1) * 0.06),
        needAll = Math.max(200, dw * dh * 0.03);
      const flatLvl = level(near, needNear, true) ?? level(lows, needAll, true);
      const lvl = flatLvl ?? level(near, needNear, false) ?? level(lows, needAll, false);
      if (lvl != null) base = lvl;
      /* The well of a plate is the lowest thing above the table, with the rim rising from it. When no flat
         part is in view, or the only flat part stands well above the lowest points (the top of the rim), the
         food may hide the well altogether and how deep it goes below the rim cannot be known. */
      const from = near.length >= 25 ? near : lows;
      flat = lvl == null || (flatLvl != null && (from.length < 25 || flatLvl - pct(from, 0.03) < 0.005));
    }
    base = Math.min(DISH_MAX, Math.max(0, base));
    /* the food itself: what rises above that surface in one piece from the middle of a box. A plate's rim at
       the edge of a loose box is a piece of its own and is left out; food that runs a little past a tight
       box is still part of its piece and is taken in. */
    const mid = bs.map(b => {
      const w = (b[2] - b[0]) * 0.2,
        hh = (b[3] - b[1]) * 0.2;
      return [b[0] + w, b[1] + hh, b[2] - w, b[3] - hh];
    });
    const raised = (/** @type {number} */ i) => ok[i] > 0 && (own[i] === r || own[i] < 0) && h[i] - base > DM_FLOOR;
    let vol = 0,
      px = 0,
      good = 0;
    const stack = [];
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const i0 = y * dw + x;
        if (seen[i0] === r || !raised(i0)) continue;
        const u0 = (x + 0.5) / dw,
          v0 = (y + 0.5) / dh;
        if (
          !mid.some(
            b => Math.hypot((u0 - (b[0] + b[2]) / 2) / (b[2] - b[0]), (v0 - (b[1] + b[3]) / 2) / (b[3] - b[1])) <= 0.5,
          )
        )
          continue;
        stack.push(i0);
        seen[i0] = r;
        while (stack.length) {
          const i = /** @type {number} */ (stack.pop());
          const px0 = i % dw,
            py0 = (i - px0) / dw;
          px++;
          if (ok[i] === 2) good++;
          for (const [ax, ay] of [
            [px0 - 1, py0],
            [px0 + 1, py0],
            [px0, py0 - 1],
            [px0, py0 + 1],
          ]) {
            if (ax < x0 || ax > x1 || ay < y0 || ay > y1) continue;
            const j = ay * dw + ax;
            if (seen[j] === r || !raised(j)) continue;
            seen[j] = r;
            stack.push(j);
          }
        }
      }
    /* Add it up square by square: four neighbouring points, the patch of surface between where they stand,
       and the food's height over it. */
    const up = (/** @type {number} */ i) => (seen[i] === r ? Math.min(h[i] - base, 0.25) : 0);
    for (let y = Math.max(0, y0 - 1); y <= Math.min(dh - 2, y1); y++)
      for (let x = Math.max(0, x0 - 1); x <= Math.min(dw - 2, x1); x++) {
        const a = y * dw + x,
          b = a + 1,
          c = a + dw + 1,
          d = a + dw;
        if (seen[a] !== r && seen[b] !== r && seen[c] !== r && seen[d] !== r) continue;
        if (!ok[a] || !ok[b] || !ok[c] || !ok[d]) continue;
        const area = (((gu[c] - gu[a]) * (gv[d] - gv[b]) - (gu[d] - gu[b]) * (gv[c] - gv[a])) / 2) * turn;
        const ha = up(a),
          hb = up(b),
          hc = up(c),
          hd = up(d);
        const mean = (ha + hb + hc + hd) / 4,
          low = Math.min(ha, hb, hc, hd);
        const Z = z[a],
          usual =
            (Z * Z) / (fx * fy) / Math.max(0.2, Math.abs((s.n[0] * (x - cx)) / fx + (s.n[1] * (y - cy)) / fy + s.n[2]));
        /* sensor noise moves points about; taken with its sign, what one square gains its neighbour loses */
        if (area <= 2.5 * usual || Math.max(ha, hb, hc, hd) - low < 0.008) {
          vol += area * mean;
          continue;
        }
        /* A square far bigger than usual spans something the camera could not see: the far side of the food.
           If the food was level right up to the edge it is a drop, and nothing is behind it; if it was rising
           or falling there it is a mound, and its far side is taken to carry on as the near side did. */
        const cs = [a, b, c, d],
          hs = [ha, hb, hc, hd];
        const hi = cs[hs.indexOf(Math.max(...hs))],
          lo = cs[hs.indexOf(low)];
        const sx = Math.sign((hi % dw) - (lo % dw)),
          sy = Math.sign(Math.floor(hi / dw) - Math.floor(lo / dw));
        const px = (hi % dw) + 3 * sx,
          py = Math.floor(hi / dw) + 3 * sy;
        let w = 0.5;
        if (px >= 0 && px < dw && py >= 0 && py < dh) {
          const q = py * dw + px;
          const run = Math.hypot(gu[q] - gu[hi], gv[q] - gv[hi]);
          if (ok[q] && run > 0) w = Math.min(1, Math.max(0, (Math.abs(h[q] - h[hi]) / run - 0.15) / 0.45));
        }
        vol += area * (low + w * (mean - low));
      }
    return { ml: vol * 1e6, px, base, flat, sure: px ? good / px : 0 };
  });
  return { ok: true, why: '', tilt, far, items };
}
/**
 * How much of the surface the picture takes in: its width and height in metres, as the picture stands upright.
 * From a depth map the surface is found in it; a phone with no depth sensor sends the surface it found by
 * moving (`plane`, with `up`). Nothing when the surface is not known, is too far or too near, or the phone
 * was held too side-on for one figure to mean much.
 * @param {any} sent what the phone sent
 * @returns {{ w: number, h: number } | null}
 */
export function sceneSize(sent) {
  if (!sent || typeof sent !== 'object') return null;
  const { dw, dh, fx, fy, cx, cy } = sent;
  if (![dw, dh, fx, fy, cx, cy].every(v => typeof v === 'number' && Number.isFinite(v)) || !(fx > 0) || !(fy > 0))
    return null;
  /** @type {number[] | null} */
  let n = null,
    d = 0;
  if (sent.depth) {
    const m = depthUnpack(sent),
      s = m && findSurface(m);
    if (s) {
      n = s.n;
      d = s.d;
    }
  } else if (Array.isArray(sent.up) && sent.up.length === 3 && typeof sent.plane === 'number') {
    const len = Math.hypot(sent.up[0], sent.up[1], sent.up[2]);
    if (len > 0.5 && Number.isFinite(sent.plane)) {
      n = sent.up.map((/** @type {number} */ v) => v / len);
      d = sent.plane / len;
    }
  }
  if (!n) return null;
  const tilt = (Math.acos(Math.min(1, Math.abs(n[2]))) * 180) / Math.PI;
  const far = Math.abs(n[2]) > 1e-6 ? -d / n[2] : 0;
  if (tilt > DM_MAX_TILT || !(far > 0.15 && far < 1.2)) return null;
  /* where a point of the picture lands on the surface */
  const hit = (/** @type {number} */ x, /** @type {number} */ y) => {
    const r = [(x - cx) / fx, (y - cy) / fy, 1];
    const k = n[0] * r[0] + n[1] * r[1] + n[2] * r[2];
    if (Math.abs(k) < 1e-6) return null;
    const t = -d / k;
    return t > 0 ? [r[0] * t, r[1] * t, t] : null;
  };
  const across = (/** @type {number[] | null} */ a, /** @type {number[] | null} */ b) =>
    a && b ? Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) : 0;
  const w = across(hit(0, dh / 2), hit(dw, dh / 2)),
    h = across(hit(dw / 2, 0), hit(dw / 2, dh));
  if (!(w > 0.05 && w < 3 && h > 0.05 && h < 3)) return null;
  return sent.rot === 90 || sent.rot === 270 ? { w: h, h: w } : { w, h };
}

/* The lowest height that a fair share of the points sit at: a flat surface above the table, such as a plate. */
function level(/** @type {number[]} */ hs, /** @type {number} */ need, /** @type {boolean} */ flat) {
  const BIN = 0.002,
    n = Math.ceil(DISH_MAX / BIN) + 4;
  const count = new Int32Array(n);
  for (const v of hs) count[Math.min(n - 1, Math.max(0, Math.floor(v / BIN)))]++;
  for (let k = 0; k < n - 3; k++) {
    const here = count[k] + count[k + 1];
    if (here < need) continue;
    /* a flat surface gathers its points at one height; a slope, like a plate's rim, spreads them evenly over
       the heights above it (thin food lying on the plate is one more height, not a slope) */
    if (flat && k + 5 < n && here < 1.8 * (count[k + 2] + count[k + 3]) && here < 1.8 * (count[k + 4] + count[k + 5]))
      continue;
    /* the first heights to pass are the low edge of the surface; move up to where most of its points are */
    while (k + 2 < n && count[k + 1] + count[k + 2] > count[k] + count[k + 1]) k++;
    const lo = k * BIN,
      hi = (k + 2) * BIN;
    const inb = hs.filter(v => v >= lo && v < hi);
    return inb.length ? pct(inb, 0.5) : null;
  }
  return null;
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

/** A measured volume this many times larger or smaller than the photo suggested is not believed. */
export const DM_AGREE = 2.5;

/**
 * Grams for each measured item: the measured volume, shared between the items of a region in the proportions
 * Ember AI saw, times each one's density. An item that could not be measured is left out of the answer, and
 * so is one whose measurement is far from what the photo suggested: one of the two is badly wrong and there
 * is no telling which, so the amount by eye stands and `odd` names the item for the person to check.
 * @param {{ grams: number, gml: number | null }[]} items the amounts judged by eye, and each food's grams per millilitre
 * @param {number[][]} groups from depthRegions
 * @param {{ ml: number, px: number, sure: number, flat?: boolean }[]} measured from measure(), one for each group
 * @returns {{ got: Map<number, { grams: number, ml: number }>, odd: number[] }}
 */
export function depthGrams(items, groups, measured) {
  const got = new Map(),
    /** @type {number[]} */
    odd = [];
  groups.forEach((g, k) => {
    const m = measured[k];
    if (!m || !(m.ml >= DM_MIN_ML) || m.ml > 4000 || m.px < 40 || m.sure < 0.6) return;
    const vols = g.map(i => {
      const it = items[i];
      return it && it.gml && it.gml > 0 && it.grams > 0 ? it.grams / it.gml : 0;
    });
    const sum = vols.reduce((a, b) => a + b, 0);
    if (vols.some(v => !(v > 0)) || !(sum > 0)) return;
    if (m.flat === false || m.ml > sum * DM_AGREE || m.ml < sum / DM_AGREE) return void odd.push(...g);
    g.forEach((i, n) => {
      const ml = (m.ml * vols[n]) / sum;
      got.set(i, { grams: Math.max(1, Math.round(ml * /** @type {number} */ (items[i].gml))), ml });
    });
  });
  return { got, odd };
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
