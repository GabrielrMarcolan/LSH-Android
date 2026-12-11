// Pure map geometry: the view transform (pan / zoom / pinch) and the tap hit test. No rendering, no rules:
// the plots and their polygons are exactly what the server gave (fog of war already applied).

/** The PC's scene size (operations.MAP_WIDTH / MAP_HEIGHT): plot polygons are in these coordinates. */
export const MAP_WIDTH = 1374;
export const MAP_HEIGHT = 831;

export type Point = { x: number; y: number };
/** screen = image * scale + (tx, ty). */
export type View = { scale: number; tx: number; ty: number };
export type Box = { w: number; h: number };
export type Limits = { min: number; max: number };
export type PlotShape = { id: number; polygon?: number[][] | null };

/** The scale that fits the whole map in the box (the PC's CENTER MAP). */
export function fitScale(box: Box, map: Box = { w: MAP_WIDTH, h: MAP_HEIGHT }): number {
  if (box.w <= 0 || box.h <= 0) return 1;
  return Math.min(box.w / map.w, box.h / map.h);
}

/** Zoom limits: the whole map at the least, a few times closer than the PC's top zoom at the most. */
export function limitsFor(box: Box, map: Box = { w: MAP_WIDTH, h: MAP_HEIGHT }): Limits {
  const fit = fitScale(box, map);
  return { min: fit, max: Math.max(fit * 6, 5) };
}

/** Keeps the map from being dragged away: smaller than the box = centred, larger = no empty edge. */
export function clampView(v: View, box: Box, limits: Limits, map: Box = { w: MAP_WIDTH, h: MAP_HEIGHT }): View {
  const scale = Math.min(limits.max, Math.max(limits.min, v.scale));
  const axis = (t: number, size: number, content: number): number => {
    const scaled = content * scale;
    if (scaled <= size) return (size - scaled) / 2;
    return Math.min(0, Math.max(size - scaled, t));
  };
  return { scale, tx: axis(v.tx, box.w, map.w), ty: axis(v.ty, box.h, map.h) };
}

/** The whole map, centred. */
export function fitView(box: Box, map: Box = { w: MAP_WIDTH, h: MAP_HEIGHT }): View {
  const scale = fitScale(box, map);
  return { scale, tx: (box.w - map.w * scale) / 2, ty: (box.h - map.h * scale) / 2 };
}

/** The screen point -> the map (image) point. */
export function toImage(p: Point, v: View): Point {
  return { x: (p.x - v.tx) / v.scale, y: (p.y - v.ty) / v.scale };
}

/** The map point -> the screen point. */
export function toScreen(p: Point, v: View): Point {
  return { x: p.x * v.scale + v.tx, y: p.y * v.scale + v.ty };
}

/** Moves the view by (dx, dy) screen pixels. */
export function panBy(v: View, dx: number, dy: number, box: Box, limits: Limits, map: Box = { w: MAP_WIDTH, h: MAP_HEIGHT }): View {
  return clampView({ ...v, tx: v.tx + dx, ty: v.ty + dy }, box, limits, map);
}

/** Zooms by `factor` keeping the map point under `focal` (a screen point) where it is. */
export function zoomAt(v: View, factor: number, focal: Point, box: Box, limits: Limits, map: Box = { w: MAP_WIDTH, h: MAP_HEIGHT }): View {
  const scale = Math.min(limits.max, Math.max(limits.min, v.scale * factor));
  const k = scale / v.scale;
  return clampView({ scale, tx: focal.x - (focal.x - v.tx) * k, ty: focal.y - (focal.y - v.ty) * k }, box, limits, map);
}

const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * Two fingers: `start` is the view when both went down at (a0, b0); now they are at (a1, b1). The map point that
 * was under the first midpoint ends under the new one, scaled by how the fingers' distance changed.
 */
export function pinchView(start: View, a0: Point, b0: Point, a1: Point, b1: Point, box: Box, limits: Limits, map: Box = { w: MAP_WIDTH, h: MAP_HEIGHT }): View {
  const d0 = dist(a0, b0);
  const ratio = d0 < 1 ? 1 : dist(a1, b1) / d0;
  const scale = Math.min(limits.max, Math.max(limits.min, start.scale * ratio));
  const m0 = mid(a0, b0);
  const m1 = mid(a1, b1);
  const k = scale / start.scale;
  return clampView({ scale, tx: m1.x - (m0.x - start.tx) * k, ty: m1.y - (m0.y - start.ty) * k }, box, limits, map);
}

/** Ray casting, as the PC's operations.point_in_polygon. */
export function pointInPolygon(p: Point, polygon: number[][]): boolean {
  let inside = false;
  for (let i = 0; i < polygon.length; i++) {
    const [x1, y1] = polygon[i];
    const [x2, y2] = polygon[(i + 1) % polygon.length];
    if ((y1 > p.y) !== (y2 > p.y)) {
      const cx = ((x2 - x1) * (p.y - y1)) / (y2 - y1) + x1;
      if (p.x < cx) inside = !inside;
    }
  }
  return inside;
}

/**
 * The plot under a tap: `point` is a screen point, undone through the view onto the server's coordinates. The
 * last plot in the list wins where they overlap (the PC's plot_at); null = empty map (clears the selection).
 */
export function hitPlot(point: Point, plots: PlotShape[], view: View): number | null {
  const at = toImage(point, view);
  for (let i = plots.length - 1; i >= 0; i--) {
    const poly = plots[i].polygon;
    if (Array.isArray(poly) && poly.length >= 3 && pointInPolygon(at, poly)) return plots[i].id;
  }
  return null;
}

function segmentDistance(p: Point, a: number[], b: number[]): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const f = len2 ? Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.y - a[1]) * dy) / len2)) : 0;
  return Math.hypot(p.x - (a[0] + f * dx), p.y - (a[1] + f * dy));
}

/** A point well inside the polygon for its label and ping (the PC's polygon_anchor). */
export function polygonAnchor(points: number[][]): Point {
  if (!points.length) return { x: 0, y: 0 };
  const mean = { x: points.reduce((s, p) => s + p[0], 0) / points.length, y: points.reduce((s, p) => s + p[1], 0) / points.length };
  if (points.length < 3) return mean;
  let area = 0, cx = 0, cy = 0;
  points.forEach(([x0, y0], i) => {
    const [x1, y1] = points[(i + 1) % points.length];
    const cross = x0 * y1 - x1 * y0;
    area += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  });
  if (Math.abs(area) > 1e-6) {
    const centroid = { x: cx / (3 * area), y: cy / (3 * area) };
    if (pointInPolygon(centroid, points)) return centroid;
  }
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  let best: Point | null = null;
  let bestDistance = -1;
  const steps = 14;
  for (let i = 1; i < steps; i++) {
    for (let j = 1; j < steps; j++) {
      const c = { x: Math.min(...xs) + ((Math.max(...xs) - Math.min(...xs)) * i) / steps, y: Math.min(...ys) + ((Math.max(...ys) - Math.min(...ys)) * j) / steps };
      if (!pointInPolygon(c, points)) continue;
      const d = Math.min(...points.map((p, k) => segmentDistance(c, p, points[(k + 1) % points.length])));
      if (d > bestDistance) { best = c; bestDistance = d; }
    }
  }
  return best ?? mean;
}
