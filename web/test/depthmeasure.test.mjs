// Measuring food from a depth map: src/app/depthmeasure.js, on made-up scenes whose volumes are known.
// A scene is a table seen by a camera, with shapes standing on it; `render` works out what a depth sensor
// with the iPhone's resolution (256 by 192 points) would report for it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  depthUnpack,
  boxToSensor,
  findSurface,
  measure,
  depthRegions,
  depthGrams,
  sceneSize,
  depthWhy,
  DM_MIN_ML,
  DM_AGREE,
} from '../src/app/depthmeasure.js';
import { render, box, dome, disc, on } from './depth-scene.mjs';

const near = (got, want, pc, what) =>
  assert.ok(Math.abs(got - want) <= (want * pc) / 100, `${what}: ${got.toFixed(1)} against ${want} (within ${pc}%)`);

test('what the phone sends is checked before it is used', () => {
  const { sent } = render(() => 0);
  assert.ok(depthUnpack(sent));
  for (const bad of [
    null,
    {},
    { ...sent, depth: 'AAAA' },
    { ...sent, fx: 0 },
    { ...sent, up: [0, 0, 0] },
    { ...sent, dw: 5000, dh: 5000 },
  ])
    assert.equal(depthUnpack(bad), null);
  assert.equal(depthUnpack({ ...sent, rot: 45 }).rot, 0);
});

test('a box on the upright photo is found on the sensor’s own picture, whichever way the phone was held', () => {
  const b = [0.1, 0.2, 0.3, 0.6];
  assert.deepEqual(boxToSensor(b, 0), b);
  const r = boxToSensor(b, 90).map(x => Math.round(x * 100) / 100);
  assert.deepEqual(r, [0.2, 0.7, 0.6, 0.9]);
  assert.deepEqual(
    boxToSensor(b, 180).map(x => Math.round(x * 100) / 100),
    [0.7, 0.4, 0.9, 0.8],
  );
  assert.deepEqual(
    boxToSensor(b, 270).map(x => Math.round(x * 100) / 100),
    [0.4, 0.1, 0.8, 0.3],
  );
});

test('the table is found, level and at the right distance', () => {
  const { sent } = render(box(0, 0, 0.08, 0.06, 0.03));
  const s = findSurface(depthUnpack(sent));
  assert.ok(s);
  assert.ok(Math.abs(s.n[2]) > 0.999, 'facing the camera');
  near(-s.d / s.n[2], 0.4, 1, 'distance');
});

test('a box of known size on a table comes out at its volume', () => {
  const { sent, frame } = render(box(0, 0, 0.08, 0.06, 0.03)); // 144 ml
  const r = measure(depthUnpack(sent), [[frame(-0.05, -0.04, 0.05, 0.04, 0.03)]]);
  assert.equal(r.ok, true);
  near(r.items[0].ml, 144, 8, 'box');
});

test('a mound comes out at its volume, with a little sensor noise', () => {
  const { sent, frame } = render(dome(0.02, 0.01, 0.045), { noise: 0.002 }); // 190.9 ml
  const r = measure(depthUnpack(sent), [[frame(-0.035, -0.045, 0.075, 0.065, 0.045)]]);
  near(r.items[0].ml, 190.9, 10, 'mound');
});

test('food on a plate is measured from the plate, not from the table under it', () => {
  const plate = disc(0, 0, 0.13, 0.012);
  const { sent, frame } = render(on(plate, dome(-0.04, 0, 0.04), box(0.06, 0, 0.05, 0.05, 0.02))); // 134 ml and 50 ml
  const r = measure(depthUnpack(sent), [
    [frame(-0.085, -0.045, 0.005, 0.045, 0.05)],
    [frame(0.03, -0.03, 0.09, 0.03, 0.03)],
  ]);
  near(r.items[0].ml, 134, 12, 'mound on a plate');
  near(r.items[1].ml, 50, 15, 'box on a plate');
  assert.ok(
    r.items[0].base > 0.008 && r.items[0].base < 0.016,
    'the plate’s own height is taken off: ' + r.items[0].base,
  );
});

test('a loose box around the food adds nothing: empty plate is not volume', () => {
  const { sent, frame } = render(box(0, 0, 0.06, 0.06, 0.03)); // 108 ml
  const r = measure(depthUnpack(sent), [[frame(-0.07, -0.07, 0.07, 0.07, 0.03)]]);
  near(r.items[0].ml, 108, 10, 'loose box');
});

test('held at an angle it still measures, within a wider margin', () => {
  const { sent, frame } = render(dome(0, 0, 0.045), { tilt: 30 });
  const r = measure(depthUnpack(sent), [[frame(-0.055, -0.055, 0.055, 0.055, 0.045)]]);
  assert.equal(r.ok, true);
  near(r.tilt, 30, 5, 'tilt');
  near(r.items[0].ml, 190.9, 20, 'mound at 30 degrees');
});

test('the phone turned upright: boxes on the upright photo still land on the food', () => {
  const { sent, frame } = render(box(0.05, 0.02, 0.06, 0.04, 0.03), { rot: 90 }); // 72 ml
  const s = frame(0.01, -0.01, 0.09, 0.05, 0.03);
  /* the same box as the person sees it: the sensor's picture turned a quarter clockwise */
  const upright = [1 - s[3], s[0], 1 - s[1], s[2]];
  const r = measure(depthUnpack(sent), [[upright]]);
  near(r.items[0].ml, 72, 12, 'turned');
});

test('too side-on, too far or no table: nothing is measured, and the reason is said', () => {
  const side = measure(depthUnpack(render(dome(0, 0, 0.04), { tilt: 62 }).sent), [[[0.3, 0.3, 0.7, 0.7]]]);
  assert.deepEqual([side.ok, side.why], [false, 'sideon']);
  const far = measure(depthUnpack(render(dome(0, 0, 0.04), { far: 1.4 }).sent), [[[0.3, 0.3, 0.7, 0.7]]]);
  assert.deepEqual([far.ok, far.why], [false, 'far']);
  assert.deepEqual(measure(null, []).why, 'nodepth');
  for (const w of ['sideon', 'far', 'near', 'nosurface', 'nodepth']) assert.match(depthWhy(w), /by eye/);
  assert.equal(depthWhy('other'), '');
});

test('only food standing on something flat is measured: not a bowl, a pan, a count or a trace', () => {
  const b = [0.1, 0.1, 0.3, 0.3];
  const infos = [
    { how: 'mound', box: b, on: 'plate', gml: 0.8 },
    { how: 'mound', box: b, on: 'bowl', gml: 0.8 },
    { how: 'mound', box: b, on: 'pan', gml: 0.8 },
    { how: 'count', box: b, on: 'plate', gml: 1 },
    { how: 'trace', box: b, on: 'plate', gml: 0.3 },
    { how: 'mound', box: null, on: 'plate', gml: 0.8 },
    { how: 'mound', box: b, on: 'plate', gml: null },
    { how: 'mound', box: [0.6, 0.6, 0.8, 0.8], on: '', gml: 0.6 },
  ];
  assert.deepEqual(depthRegions(infos), [[0], [7]]);
});

test('ingredients mixed together in one place are one region; mixes in different places are not', () => {
  const infos = [
    { how: 'mix', box: [0.1, 0.1, 0.5, 0.5], on: 'plate', gml: 0.9 },
    { how: 'mix', box: [0.15, 0.12, 0.5, 0.5], on: 'plate', gml: 0.5 },
    { how: 'mix', box: [0.6, 0.6, 0.9, 0.9], on: 'plate', gml: 0.6 },
    { how: 'mound', box: [0.1, 0.1, 0.5, 0.5], on: 'plate', gml: 0.8 },
  ];
  assert.deepEqual(depthRegions(infos), [[0, 1], [2], [3]]);
});

test('a measured volume becomes grams by density, and a mix is shared out as Ember AI saw it', () => {
  /* rice judged at 150 g, density 0.75: the eye implied 200 ml, the sensor found 300 ml */
  const one = depthGrams([{ grams: 150, gml: 0.75 }], [[0]], [{ ml: 300, px: 900, sure: 1 }]);
  assert.deepEqual(one.got.get(0), { grams: 225, ml: 300 });
  assert.deepEqual(one.odd, []);
  /* a mix: mince 200 g at 1.0 (200 ml) and mushrooms 50 g at 0.5 (100 ml), measured together at 450 ml */
  const mix = depthGrams(
    [
      { grams: 200, gml: 1 },
      { grams: 50, gml: 0.5 },
    ],
    [[0, 1]],
    [{ ml: 450, px: 900, sure: 1 }],
  );
  assert.deepEqual(mix.got.get(0), { grams: 300, ml: 300 });
  assert.deepEqual(mix.got.get(1), { grams: 75, ml: 150 });
});

test('a measurement that cannot be trusted is not used', () => {
  const it = [{ grams: 100, gml: 0.8 }];
  for (const m of [
    { ml: DM_MIN_ML - 1, px: 900, sure: 1 },
    { ml: 300, px: 12, sure: 1 },
    { ml: 300, px: 900, sure: 0.3 },
    { ml: 9000, px: 900, sure: 1 },
  ])
    assert.equal(depthGrams(it, [[0]], [m]).got.size, 0, JSON.stringify(m));
  assert.equal(depthGrams([{ grams: 100, gml: null }], [[0]], [{ ml: 300, px: 900, sure: 1 }]).got.size, 0);
});

test('when the sensor and the photo are far apart neither is believed over the other: by eye stands, and it is said', () => {
  const it = [{ grams: 100, gml: 1 }]; // the photo suggested 100 ml
  for (const ml of [100 * DM_AGREE + 5, 100 / DM_AGREE - 2]) {
    const r = depthGrams(it, [[0]], [{ ml, px: 900, sure: 1 }]);
    assert.equal(r.got.size, 0, String(ml));
    assert.deepEqual(r.odd, [0]);
  }
  assert.equal(depthGrams(it, [[0]], [{ ml: 100 * DM_AGREE - 5, px: 900, sure: 1 }]).got.size, 1);
});

/* A dinner plate as plates are: a flat well 18 cm across, 8 mm above the table, and a rim rising to 22 mm. */
const plate = (x, y) => {
  const r = Math.hypot(x, y);
  return r > 0.135 ? 0 : r < 0.09 ? 0.008 : 0.008 + ((r - 0.09) / 0.045) * 0.014;
};
const onPlate =
  (...shapes) =>
  (x, y) => {
    const p = plate(x, y);
    return p + (p > 0 ? Math.max(0, ...shapes.map(s => s(x, y))) : 0);
  };
const rice = dome(-0.03, 0, 0.045), // 190.9 ml
  mince = box(0.045, 0.01, 0.05, 0.06, 0.025); // 75 ml
const tight = f => [[f(-0.075, -0.045, 0.015, 0.045, 0.045)], [f(0.02, -0.02, 0.07, 0.04, 0.025)]];
const grow = (b, by) => {
  const w = (b[2] - b[0]) * by,
    h = (b[3] - b[1]) * by;
  return [b[0] - w, b[1] - h, b[2] + w, b[3] + h];
};
const both = (opts, shape = b => b) => {
  const sc = render(onPlate(rice, mince), opts);
  const regs = tight(sc.frame).map(r => r.map(shape));
  return measure(depthUnpack(sc.sent), regs, [true, true]);
};

test('a plate with a rim: the boxes Ember AI draws may be loose or too small and the answer barely moves', () => {
  for (const by of [0, 0.15, 0.3, -0.1]) {
    const r = both({}, b => grow(b, by));
    near(r.items[0].ml, 190.9, 12, 'rice, boxes ' + by);
    near(r.items[1].ml, 75, 10, 'mince, boxes ' + by);
    assert.ok(
      r.items.every(x => x.flat),
      'the well of the plate was found',
    );
  }
});

test('a box drawn round the whole plate still measures the food, not the plate and its rim', () => {
  const sc = render(onPlate(rice));
  const r = measure(depthUnpack(sc.sent), [[sc.frame(-0.135, -0.135, 0.135, 0.135, 0.05)]], [true]);
  near(r.items[0].ml, 190.9, 12, 'whole-plate box');
  assert.ok(r.items[0].base > 0.006 && r.items[0].base < 0.011, 'measured from the well of the plate');
});

test('a rimmed plate at an angle, further off, and with a noisy sensor', () => {
  for (const [opts, pc] of [
    [{ tilt: 35 }, 18],
    [{ far: 0.55 }, 10],
    [{ noise: 0.005 }, 18],
  ]) {
    const r = both(opts);
    near(r.items[0].ml, 190.9, pc, 'rice ' + JSON.stringify(opts));
    near(r.items[1].ml, 75, pc, 'mince ' + JSON.stringify(opts));
  }
});

test('a plate photographed close up, with little table in view, is measured from the plate itself', () => {
  const r = both({ far: 0.22 });
  near(r.items[1].ml, 75, 10, 'mince, close up');
  assert.ok(r.items[1].base < 0.003, 'the plate is the surface: ' + r.items[1].base);
});

test('food spread thin is still measured', () => {
  const sc = render(onPlate(disc(0, 0, 0.07, 0.008))); // 123 ml
  const r = measure(depthUnpack(sc.sent), [[sc.frame(-0.07, -0.07, 0.07, 0.07, 0.01)]], [true]);
  near(r.items[0].ml, 123, 8, 'thin layer');
});

test('food that hides the whole of the plate under it cannot be measured rightly, and the guard catches it', () => {
  const sc = render(onPlate(disc(0, 0, 0.09, 0.02))); // 509 ml, filling the well to the rim
  const r = measure(depthUnpack(sc.sent), [[sc.frame(-0.09, -0.09, 0.09, 0.09, 0.03)]], [true]);
  assert.ok(r.items[0].ml < 509 / 2, 'far too little is found: ' + r.items[0].ml.toFixed(0));
  assert.equal(r.items[0].flat, false, 'no flat part of the plate was seen');
  /* so the measurement is set aside, however well it happens to agree with the photo */
  const g = depthGrams([{ grams: 160, gml: 0.8 }], [[0]], r.items);
  assert.equal(g.got.size, 0);
  assert.deepEqual(g.odd, [0]);
});

test('points the sensor was unsure of are counted, so a doubtful region is dropped', () => {
  const { sent, frame } = render(box(0, 0, 0.08, 0.06, 0.03), { lowConf: () => true });
  const r = measure(depthUnpack(sent), [[frame(-0.05, -0.04, 0.05, 0.04, 0.03)]]);
  assert.equal(r.ok, false, 'with no sure points there is no surface to find');
});

/* A second round of harder meals. */
const cone = (u, v, r, h) => (x, y) => {
  const d = Math.hypot(x - u, y - v);
  return d < r ? h * (1 - d / r) : 0;
};
const one = (shape, f, opts = {}) => {
  const sc = render(onPlate(shape), opts);
  return measure(depthUnpack(sc.sent), [[sc.frame(...f)]], [true]);
};

test('a mound is measured to within a few parts in a hundred: each point counts for where it really stands', () => {
  const r = both({});
  near(r.items[0].ml, 190.9, 3, 'a dome of rice');
  near(one(cone(0, 0, 0.05, 0.06), [-0.05, -0.05, 0.05, 0.05, 0.06]).items[0].ml, 157, 4, 'a steep heap');
  near(
    one(cone(0, 0, 0.05, 0.06), [-0.05, -0.05, 0.05, 0.05, 0.06], { tilt: 30 }).items[0].ml,
    157,
    6,
    'a steep heap, at an angle',
  );
});

test('foods that touch are told apart by their boxes, tight or loose', () => {
  const mince2 = box(0.04, 0, 0.05, 0.06, 0.025),
    veg = dome(0.02, 0.055, 0.03);
  const sc = render(onPlate(rice, mince2, veg));
  for (const pad of [0, 0.01]) {
    const r = measure(
      depthUnpack(sc.sent),
      [
        [sc.frame(-0.075 - pad, -0.045 - pad, 0.015 + pad, 0.045 + pad, 0.045)],
        [sc.frame(0.015 - pad, -0.03 - pad, 0.065 + pad, 0.03 + pad, 0.025)],
        [sc.frame(-0.01 - pad, 0.025 - pad, 0.05 + pad, 0.085 + pad, 0.03)],
      ],
      [true, true, true],
    );
    near(r.items[0].ml, 190.9, 5, 'rice, pad ' + pad);
    near(r.items[1].ml, 75, 8, 'mince, pad ' + pad);
    near(r.items[2].ml, 56.5, 12, 'vegetables, pad ' + pad);
  }
});

test('thin food lying on a plate does not hide the plate from the measuring', () => {
  const r = one(disc(0.03, 0, 0.04, 0.006), [-0.01, -0.04, 0.07, 0.04, 0.006]); // 30 ml of leaves
  assert.equal(r.items[0].flat, true);
  near(r.items[0].ml, 30.2, 10, 'leaves');
});

test('something tall and straight-sided, seen a little from the side, is not counted twice for its side', () => {
  const r = one(box(0, 0, 0.06, 0.06, 0.07), [-0.03, -0.03, 0.03, 0.03, 0.07], { tilt: 20 });
  near(r.items[0].ml, 252, 8, 'a tall block');
});

test('a noisy sensor does not pull the level of the plate down', () => {
  const r = both({ noise: 0.005 });
  assert.ok(Math.abs(r.items[0].base - 0.008) < 0.002, 'the well is found: ' + r.items[0].base);
  near(r.items[1].ml, 75, 10, 'mince');
});

test('beyond 40 degrees from straight down nothing is measured', () => {
  assert.equal(both({ tilt: 44 }).why, 'sideon');
});

test('how much of the table the picture takes in: from a depth map, and from a surface found without one', () => {
  const sc = render(box(0, 0, 0.08, 0.06, 0.03));
  const a = sceneSize(sc.sent);
  near(a.w, (256 / 212) * 0.4, 3, 'width from depth');
  near(a.h, (192 / 212) * 0.4, 3, 'height from depth');
  const flat = { dw: 256, dh: 192, fx: 212, fy: 212, cx: 128, cy: 96, up: [0, 0, -1], rot: 90, plane: 0.4 };
  const b = sceneSize(flat);
  near(b.h, (256 / 212) * 0.4, 1, 'upright: the long side is the height');
  near(b.w, (192 / 212) * 0.4, 1, 'upright: the short side is the width');
  assert.equal(sceneSize({ ...flat, plane: undefined }), null, 'no surface found yet');
  assert.equal(sceneSize({ ...flat, plane: 3 }), null, 'too far to mean anything');
  const t = (50 * Math.PI) / 180;
  assert.equal(sceneSize({ ...flat, up: [0, -Math.sin(t), -Math.cos(t)] }), null, 'too side-on');
  assert.equal(sceneSize(null), null);
});
