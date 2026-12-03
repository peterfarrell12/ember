// Made-up scenes for testing the measuring: a table seen by a camera, with shapes of known volume standing
// on it. `render` works out what a depth sensor with the iPhone's resolution (256 by 192 points) would report.
const DW = 256,
  DH = 192,
  F = 212; // about the field of view of the iPhone's wide camera at this size

/** A box standing on the table: centre (u, v), size (w, d), height h, all in metres. */
export const box = (u, v, w, d, h) => (x, y) => (Math.abs(x - u) <= w / 2 && Math.abs(y - v) <= d / 2 ? h : 0);
/** Half a ball, flat side down. */
export const dome = (u, v, r) => (x, y) => {
  const q = r * r - (x - u) ** 2 - (y - v) ** 2;
  return q > 0 ? Math.sqrt(q) : 0;
};
export const disc = (u, v, r, h) => (x, y) => ((x - u) ** 2 + (y - v) ** 2 <= r * r ? h : 0);
/** Shapes standing on a plate stand on top of it. */
export const on =
  (plate, ...shapes) =>
  (x, y) => {
    const p = plate(x, y);
    return p + (p > 0 ? Math.max(0, ...shapes.map(s => s(x, y))) : 0);
  };

/**
 * What the sensor reports. The camera is `far` metres from the table along its line of sight and tipped
 * `tilt` degrees away from straight down. Returns the packed form the phone sends, and where a point of the
 * table lands in the picture.
 */
export function render(height, { far = 0.4, tilt = 0, noise = 0, rot = 0, lowConf = null } = {}) {
  const a = (tilt * Math.PI) / 180;
  const n = [0, -Math.sin(a), -Math.cos(a)]; // the table's up, in the camera's terms
  const O = [0, 0, far];
  const dpl = -(n[0] * O[0] + n[1] * O[1] + n[2] * O[2]);
  const e1 = [1, 0, 0],
    e2 = [n[1] * e1[2] - n[2] * e1[1], n[2] * e1[0] - n[0] * e1[2], n[0] * e1[1] - n[1] * e1[0]];
  const cx = DW / 2,
    cy = DH / 2;
  const depth = new Uint8Array(DW * DH * 2),
    conf = new Uint8Array(DW * DH).fill(2);
  let seed = 7;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296 - 0.5) * 2;
  const above = t => (dx, dy) => {
    const P = [t * dx, t * dy, t];
    const h = n[0] * P[0] + n[1] * P[1] + n[2] * P[2] + dpl;
    const u = e1[0] * (P[0] - O[0]) + e1[1] * (P[1] - O[1]) + e1[2] * (P[2] - O[2]),
      v = e2[0] * (P[0] - O[0]) + e2[1] * (P[1] - O[1]) + e2[2] * (P[2] - O[2]);
    return h - height(u, v);
  };
  for (let y = 0; y < DH; y++)
    for (let x = 0; x < DW; x++) {
      const dx = (x - cx) / F,
        dy = (y - cy) / F;
      let t = 0.1,
        hit = 0;
      for (; t < 1.6; t += 0.001)
        if (above(t)(dx, dy) <= 0) {
          let lo = t - 0.001,
            hi = t;
          for (let k = 0; k < 12; k++) {
            const mid = (lo + hi) / 2;
            if (above(mid)(dx, dy) <= 0) hi = mid;
            else lo = mid;
          }
          hit = hi;
          break;
        }
      const mm = Math.max(0, Math.min(65535, Math.round((hit + (hit ? noise * rnd() : 0)) * 1000)));
      depth[2 * (y * DW + x)] = mm & 255;
      depth[2 * (y * DW + x) + 1] = mm >> 8;
      if (lowConf && lowConf(x / DW, y / DH)) conf[y * DW + x] = 0;
    }
  const b64 = u8 => Buffer.from(u8).toString('base64');
  /** where a point of the table (u, v, at height h) lands in the sensor's picture, as fractions */
  const at = (u, v, h = 0) => {
    const P = [0, 1, 2].map(k => O[k] + e1[k] * u + e2[k] * v + n[k] * h);
    return [(cx + (F * P[0]) / P[2]) / DW, (cy + (F * P[1]) / P[2]) / DH];
  };
  /** the box in the picture that holds a rectangle of the table up to height h */
  const frame = (u0, v0, u1, v1, h = 0) => {
    const c = [
      [u0, v0],
      [u1, v0],
      [u0, v1],
      [u1, v1],
    ].flatMap(([u, v]) => [at(u, v, 0), at(u, v, h)]);
    return [
      Math.min(...c.map(p => p[0])),
      Math.min(...c.map(p => p[1])),
      Math.max(...c.map(p => p[0])),
      Math.max(...c.map(p => p[1])),
    ];
  };
  return {
    sent: { dw: DW, dh: DH, depth: b64(depth), conf: b64(conf), fx: F, fy: F, cx, cy, up: n, rot },
    frame,
  };
}
