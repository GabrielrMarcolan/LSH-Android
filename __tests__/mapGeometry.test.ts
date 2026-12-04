import {
  clampView, fitScale, fitView, hitPlot, limitsFor, panBy, pinchView, pointInPolygon, polygonAnchor, toImage, toScreen, zoomAt,
  MAP_HEIGHT, MAP_WIDTH,
} from '../src/map/geometry';

const box = { w: 400, h: 300 };
const limits = limitsFor(box);
const square = [[100, 100], [200, 100], [200, 200], [100, 200]];

test('fit: whole map centred', () => {
  const v = fitView(box);
  expect(v.scale).toBeCloseTo(fitScale(box));
  expect(v.scale).toBeCloseTo(400 / MAP_WIDTH);
  expect(v.tx).toBeCloseTo(0);
  expect(v.ty).toBeCloseTo((300 - MAP_HEIGHT * v.scale) / 2);
});

test('toImage / toScreen are inverses', () => {
  const v = { scale: 2, tx: -30, ty: 12 };
  const p = toScreen({ x: 150, y: 90 }, v);
  expect(toImage(p, v)).toEqual({ x: 150, y: 90 });
});

test('pan clamps to the map edge', () => {
  const z = { scale: 1, tx: 0, ty: 0 };
  const moved = panBy(z, 500, 500, box, limits);
  expect(moved.tx).toBe(0);
  expect(moved.ty).toBe(0);
  const far = panBy(z, -99999, -99999, box, limits);
  expect(far.tx).toBe(box.w - MAP_WIDTH);
  expect(far.ty).toBe(box.h - MAP_HEIGHT);
});

test('zoom keeps the focal map point still and respects limits', () => {
  const v = { scale: 1, tx: -200, ty: -100 };
  const focal = { x: 150, y: 120 };
  const before = toImage(focal, v);
  const z = zoomAt(v, 2, focal, box, limits);
  expect(z.scale).toBe(2);
  const after = toImage(focal, z);
  expect(after.x).toBeCloseTo(before.x);
  expect(after.y).toBeCloseTo(before.y);
  expect(zoomAt(v, 1000, focal, box, limits).scale).toBe(limits.max);
  expect(zoomAt(v, 0.0001, focal, box, limits).scale).toBe(limits.min);
});

test('pinch scales by the finger distance ratio around the midpoint', () => {
  const start = { scale: 1, tx: -300, ty: -200 };
  const a0 = { x: 100, y: 100 }, b0 = { x: 200, y: 100 };
  const m0img = toImage({ x: 150, y: 100 }, start);
  const v = pinchView(start, a0, b0, { x: 50, y: 100 }, { x: 250, y: 100 }, box, limits);
  expect(v.scale).toBeCloseTo(2);
  const under = toImage({ x: 150, y: 100 }, v);
  expect(under.x).toBeCloseTo(m0img.x);
  expect(under.y).toBeCloseTo(m0img.y);
  // fingers moving together = a pan
  const moved = pinchView(start, a0, b0, { x: 110, y: 90 }, { x: 210, y: 90 }, box, limits);
  expect(moved.scale).toBeCloseTo(1);
  expect(moved.tx).toBeCloseTo(-290);
  expect(moved.ty).toBeCloseTo(-210);
});

test('clampView centres a map smaller than the box', () => {
  const v = clampView({ scale: limits.min, tx: 999, ty: -999 }, box, limits);
  expect(v.tx).toBeCloseTo((box.w - MAP_WIDTH * limits.min) / 2);
});

test('pointInPolygon', () => {
  expect(pointInPolygon({ x: 150, y: 150 }, square)).toBe(true);
  expect(pointInPolygon({ x: 250, y: 150 }, square)).toBe(false);
});

test('hitPlot undoes the view transform; the last overlapping plot wins; empty map = null', () => {
  const v = { scale: 2, tx: -100, ty: -50 };
  const plots = [
    { id: 1, polygon: square },
    { id: 2, polygon: [[150, 150], [300, 150], [300, 300], [150, 300]] },
    { id: 3, polygon: [] },
    { id: 4 },
  ];
  expect(hitPlot(toScreen({ x: 120, y: 120 }, v), plots, v)).toBe(1);
  expect(hitPlot(toScreen({ x: 180, y: 180 }, v), plots, v)).toBe(2);
  expect(hitPlot(toScreen({ x: 20, y: 20 }, v), plots, v)).toBeNull();
  // the same screen point misses once the view moved
  expect(hitPlot(toScreen({ x: 120, y: 120 }, v), plots, { scale: 1, tx: 300, ty: 300 })).toBeNull();
});

test('polygonAnchor: centroid, or an interior point for a concave shape', () => {
  expect(polygonAnchor(square)).toEqual({ x: 150, y: 150 });
  const ell = [[0, 0], [100, 0], [100, 20], [20, 20], [20, 100], [0, 100]];
  expect(pointInPolygon(polygonAnchor(ell), ell)).toBe(true);
  expect(polygonAnchor([])).toEqual({ x: 0, y: 0 });
});

test('plot space is the PC scene (operations.MAP_WIDTH x MAP_HEIGHT), not the image pixels', () => {
  // The PC validates boundaries against 1374x831 and fits any image into that scene (qt_map.set_map_image).
  expect([MAP_WIDTH, MAP_HEIGHT]).toEqual([1374, 831]);
  expect(fitView({ w: MAP_WIDTH, h: MAP_HEIGHT })).toEqual({ scale: 1, tx: 0, ty: 0 });
});
