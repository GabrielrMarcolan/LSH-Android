// The battle board's geometry: a grid of square cells viewed through the same pan / pinch / zoom transform the
// map uses (src/map/geometry.ts takes the content size as a parameter, so a board is just another content box).
// Pure: the tap -> cell hit test is tested; no rule lives here.
import { clampView, fitView, limitsFor, toImage, toScreen, type Box, type Limits, type Point, type View } from '../map/geometry';

/** The size of one cell in board units (the PC's CELL). */
export const CELL = 40;

export type Cell = [number, number];

export const boardBox = (cols: number, rows: number): Box => ({ w: Math.max(1, cols) * CELL, h: Math.max(1, rows) * CELL });

/** The cell under a screen point (through the view), null off the board. */
export function cellAt(point: Point, view: View, cols: number, rows: number): Cell | null {
  const at = toImage(point, view);
  const x = Math.floor(at.x / CELL);
  const y = Math.floor(at.y / CELL);
  return x >= 0 && y >= 0 && x < cols && y < rows ? [x, y] : null;
}

/** The screen point of a cell's centre. */
export function cellCenterOnScreen(cell: Cell, view: View): Point {
  return toScreen({ x: cell[0] * CELL + CELL / 2, y: cell[1] * CELL + CELL / 2 }, view);
}

/** Zoom limits for a board: the whole board at the least, a few cells across at the most. */
export function boardLimits(box: Box, cols: number, rows: number): Limits {
  const base = limitsFor(box, boardBox(cols, rows));
  return { min: base.min, max: Math.max(base.max, base.min * 2, 2.5) };
}

export const fitBoard = (box: Box, cols: number, rows: number): View => fitView(box, boardBox(cols, rows));

export const clampBoard = (v: View, box: Box, limits: Limits, cols: number, rows: number): View =>
  clampView(v, box, limits, boardBox(cols, rows));
