// The battle board: SVG cells (tiles, walls / doors / water / cover, the server's fog, effects, move / aim overlays,
// pins) drawn in board units inside one transformed group, so it stays sharp at any zoom. One-finger pan,
// two-finger pinch, +/- buttons, tap = the cell under the finger (battle/board.ts cellAt). Gestures use RN's
// PanResponder over the tested helpers in map/geometry.ts (gesture-handler / reanimated are not installed).
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, Text, View, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, ClipPath, Defs, G, Image as SvgImage, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { colors, radius, spacing } from '../theme';
import { panBy, pinchView, zoomAt, type Box, type Point, type View as BoardView } from '../map/geometry';
import { CELL, boardLimits, cellAt, clampBoard, fitBoard, type Cell } from './board';
import {
  ACCENT, EFFECT_COLORS, FLOOR, GRID_LINE, KIND_COLORS, STATE_COLORS, TARGET_COLORS, cellsPath, conditionTags, fogRuns,
  fvBar, hpBar, initials, tileColor, tokenUri, type Overlay,
} from './format';

const TAP_SLOP = 10;
const TAP_MS = 500;

type Loose = { [key: string]: any };

type Background = { image_b64: string; opacity: number };

const Ground = memo(function Ground({ cols, rows, tiles, terrains, fog, fogOpacity, background }: { cols: number; rows: number; tiles: Record<string, string>; terrains: { name: string; color: string }[]; fog: { on: boolean; revealed: string[] }; fogOpacity: number; background: Background | null }) {
  const w = cols * CELL, h = rows * CELL;
  const lines = useMemo(() => {
    const p: string[] = [];
    for (let x = 0; x <= cols; x++) p.push(`M${x * CELL} 0V${h}`);
    for (let y = 0; y <= rows; y++) p.push(`M0 ${y * CELL}H${w}`);
    return p.join('');
  }, [cols, rows, w, h]);
  const entries = useMemo(() => Object.entries(tiles).filter(([, t]) => t && t !== 'FLOOR'), [tiles]);
  const fogPath = useMemo(() => {
    if (!fog.on) return '';
    return fogRuns(cols, rows, fog.revealed).map(([x, y, n]) => `M${x * CELL} ${y * CELL}h${n * CELL}v${CELL}h${-n * CELL}z`).join('');
  }, [fog, cols, rows]);
  return (
    <G>
      <Rect x={0} y={0} width={w} height={h} fill={FLOOR} />
      {background ? ( // (stretched over the board and drawn under the tiles, as the PC)
        <SvgImage x={0} y={0} width={w} height={h} href={{ uri: tokenUri(background.image_b64) }} preserveAspectRatio="none" opacity={Math.max(0.1, Math.min(1, Number(background.opacity || 70) / 100))} />
      ) : null}
      {entries.map(([key, tile]) => {
        const [x, y] = key.split(',').map(Number);
        const color = tileColor(tile, terrains);
        const door = tile === 'DOOR' || tile === 'DOOR_OPEN';
        return (
          <Rect key={key} x={x * CELL} y={y * CELL} width={CELL} height={CELL} fill={color} fillOpacity={tile === 'DOOR_OPEN' ? 0.35 : tile === 'HAZARD' ? 0.7 : 1}
            stroke={door ? '#d9a35b' : undefined} strokeWidth={door ? 3 : 0} strokeDasharray={tile === 'DOOR_OPEN' ? '6 4' : undefined} />
        );
      })}
      <Path d={lines} stroke={GRID_LINE} strokeWidth={1} fill="none" />
      {fogPath ? <Path d={fogPath} fill="#030504" fillOpacity={fogOpacity} /> : null}
    </G>
  );
});

const Effects = memo(function Effects({ effects }: { effects: Loose[] }) {
  return (
    <G>
      {effects.map((e) => {
        const color = EFFECT_COLORS[e.kind] ?? '#ffffff';
        const d = cellsPath((e.cells ?? []).map((c: number[]) => `${c[0]},${c[1]}`), CELL);
        return d ? <Path key={e.id} d={d} fill={color} fillOpacity={e.kind === 'BARREIRA' ? 0.6 : 0.3} stroke={color} strokeWidth={1.5} /> : null;
      })}
    </G>
  );
});

const Overlays = memo(function Overlays({ o }: { o: Overlay }) {
  const reach = useMemo(() => cellsPath(o.reach.keys(), CELL), [o.reach]);
  const sets: [Iterable<string>, string, number, string?][] = [
    [o.valid, TARGET_COLORS.valid, 0.2, TARGET_COLORS.valid],
    [o.fire, TARGET_COLORS.valid, 0.08],
    [o.blocked, TARGET_COLORS.invalid, 0.4],
    [o.swept, TARGET_COLORS.affected, 0.18],
    [o.lasting, '#b05cff', 0.3],
    [o.path, TARGET_COLORS.trajectory, 0.5],
    [o.area, TARGET_COLORS.affected, 0.5, TARGET_COLORS.affectedEdge],
    [o.barrier, EFFECT_COLORS.BARREIRA, 0.3],
  ];
  return (
    <G pointerEvents="none">
      {reach ? <Path d={reach} fill={ACCENT} fillOpacity={0.22} stroke={ACCENT} strokeOpacity={0.6} strokeWidth={1.5} /> : null}
      {sets.map(([cells, fill, opacity, edge], i) => {
        const d = cellsPath(cells, CELL);
        return d ? <Path key={i} d={d} fill={fill} fillOpacity={opacity} stroke={edge} strokeWidth={edge ? 1.5 : 0} /> : null;
      })}
      {o.chain.map(([a, b], i) => (
        <Line key={i} x1={a[0] * CELL + CELL / 2} y1={a[1] * CELL + CELL / 2} x2={b[0] * CELL + CELL / 2} y2={b[1] * CELL + CELL / 2} stroke={TARGET_COLORS.chain} strokeWidth={2.4} />
      ))}
      {o.aim ? <Rect x={o.aim[0] * CELL + 1.5} y={o.aim[1] * CELL + 1.5} width={CELL - 3} height={CELL - 3} fill="none" stroke={TARGET_COLORS.selected} strokeWidth={2.5} /> : null}
      {o.origin ? <Rect x={o.origin[0] * CELL + 1} y={o.origin[1] * CELL + 1} width={CELL - 2} height={CELL - 2} fill="none" stroke="#ffffff" strokeWidth={1.5} strokeDasharray="5 4" /> : null}
    </G>
  );
});

const R = CELL * 0.45;

function Token({ pin, current, selected, picture }: { pin: Loose; current: boolean; selected: boolean; picture: string | null }) {
  const cx = Number(pin.grid_x) * CELL + CELL / 2;
  const cy = Number(pin.grid_y) * CELL + CELL / 2;
  const kind = KIND_COLORS[pin.kind] ?? '#888888';
  const down = pin.state === 'DEFEATED';
  const ring = STATE_COLORS[pin.state] ?? kind;
  const hp = hpBar(pin);
  const fv = fvBar(pin);
  const tags = conditionTags(pin);
  const clip = `clip-${pin.id}`;
  return (
    <G opacity={down ? 0.6 : pin.hidden ? 0.55 : 1}>
      {current ? <Circle cx={cx} cy={cy} r={R + 5} fill="none" stroke={ACCENT} strokeOpacity={0.5} strokeWidth={6} /> : null}
      {selected ? <Circle cx={cx} cy={cy} r={R + 3} fill="none" stroke="#ffffff" strokeWidth={1.5} strokeDasharray="4 3" /> : null}
      <Circle cx={cx} cy={cy} r={R} fill={down ? '#3a3f3a' : kind} fillOpacity={down ? 1 : 0.65} />
      {picture ? (
        <>
          <Defs><ClipPath id={clip}><Circle cx={cx} cy={cy} r={R - 1.2} /></ClipPath></Defs>
          <SvgImage x={cx - R} y={cy - R} width={R * 2} height={R * 2} href={{ uri: picture }} preserveAspectRatio="xMidYMid slice" clipPath={`url(#${clip})`} />
        </>
      ) : (
        <SvgText x={cx} y={cy + 5} fontSize={14} fontWeight="bold" fill="#f2f6f0" textAnchor="middle">{initials(pin.name)}</SvgText>
      )}
      <Circle cx={cx} cy={cy} r={R} fill="none" stroke={ring} strokeWidth={3} strokeDasharray={pin.state === 'HURT' ? '6 4' : undefined} />
      {down ? <><Line x1={cx - R * 0.6} y1={cy - R * 0.6} x2={cx + R * 0.6} y2={cy + R * 0.6} stroke="#e6e6e6" strokeWidth={2.4} /><Line x1={cx - R * 0.6} y1={cy + R * 0.6} x2={cx + R * 0.6} y2={cy - R * 0.6} stroke="#e6e6e6" strokeWidth={2.4} /></> : null}
      {pin.own ? <Circle cx={cx + R * 0.72} cy={cy - R * 0.72} r={4} fill="#ffd54a" /> : null}
      {pin.awaiting_roll ? <><Rect x={cx - R - 2} y={cy - R - 7} width={30} height={16} rx={6} fill="#ffd54a" /><SvgText x={cx - R + 13} y={cy - R + 5} fontSize={12} fontWeight="bold" fill="#2a2105" textAnchor="middle">d20</SvgText></> : null}
      {tags.length ? <><Rect x={cx - (tags.join(' ').length * 3.6 + 6)} y={cy - R - 17} width={tags.join(' ').length * 7.2 + 12} height={16} rx={6} fill={colors.overlay} /><SvgText x={cx} y={cy - R - 5} fontSize={12} fontWeight="bold" fill="#ff9d45" textAnchor="middle">{tags.join(' ')}</SvgText></> : null}
      {hp ? (
        <>
          <Rect x={cx - R} y={cy + R + 2} width={R * 2} height={4} fill="#000000" fillOpacity={0.7} />
          <Rect x={cx - R} y={cy + R + 2} width={R * 2 * hp.fraction} height={4} fill={hp.color} />
        </>
      ) : null}
      {fv !== null ? (
        <>
          <Rect x={cx - R} y={cy + R + 7} width={R * 2} height={3} fill="#000000" fillOpacity={0.7} />
          <Rect x={cx - R} y={cy + R + 7} width={R * 2 * fv} height={3} fill="#4aa3ff" />
        </>
      ) : null}
      <Rect x={cx - (String(pin.name ?? '').slice(0, 14).length * 3.4 + 5)} y={cy + R + (hp ? 18 : 14) + (fv !== null ? 4 : 0) - 12} width={String(pin.name ?? '').slice(0, 14).length * 6.8 + 10} height={16} rx={6} fill={colors.overlay} />
      <SvgText x={cx} y={cy + R + (hp ? 18 : 14) + (fv !== null ? 4 : 0)} fontSize={12} fill="#eef4ef" textAnchor="middle">{String(pin.name ?? '').slice(0, 14)}</SvgText>
    </G>
  );
}

const Pins = memo(function Pins({ pins, turnPin, selectedPin, pictures }: { pins: Loose[]; turnPin: number | null; selectedPin: number | null; pictures: Record<number, string> }) {
  return (
    <G pointerEvents="none">
      {pins.map((p) => (
        <Token key={p.id} pin={p} current={p.id === turnPin} selected={p.id === selectedPin} picture={p.sheet_id && p.token_version ? pictures[p.sheet_id] ?? null : null} />
      ))}
    </G>
  );
});

export function BoardCanvas({ cols, rows, tiles, terrains, fog, effects, pins, turnPin, selectedPin, tokens, overlay, onCell, background = null, fogOpacity = 0.97 }: {
  cols: number; rows: number; tiles: Record<string, string>; terrains: { name: string; color: string }[];
  fog: { on: boolean; revealed: string[] }; effects: Loose[]; pins: Loose[]; turnPin: number | null; selectedPin: number | null;
  tokens: Record<string, { version: number; image: string }>; overlay: Overlay; onCell: (cell: Cell | null) => void;
  /** The battle's background picture, and how dark the fog is (the GM sees through it). */
  background?: Background | null; fogOpacity?: number;
}) {
  const [box, setBox] = useState<Box>({ w: 0, h: 0 });
  const [view, setView] = useState<BoardView>({ scale: 1, tx: 0, ty: 0 });
  const dims = useRef({ cols, rows });
  dims.current = { cols, rows };
  const live = useRef({ box, view, onCell });
  live.current = { box, view, onCell };
  const fitted = useRef<string>('');
  const holder = useRef<React.ComponentRef<typeof View>>(null);
  const origin = useRef<Point>({ x: 0, y: 0 });
  const measure = useCallback(() => {
    holder.current?.measure((_x: number, _y: number, _w: number, _h: number, px: number, py: number) => { origin.current = { x: px, y: py }; });
  }, []);
  const limits = useMemo(() => boardLimits(box, cols, rows), [box, cols, rows]);
  const apply = useCallback((v: BoardView) => { live.current.view = v; setView(v); }, []);

  useEffect(() => { // first layout of a board size: the whole board; later resizes keep the zoom
    if (box.w <= 0) return;
    const sig = `${cols}x${rows}`;
    if (fitted.current !== sig) { fitted.current = sig; apply(fitBoard(box, cols, rows)); } else apply(clampBoard(live.current.view, box, limits, cols, rows));
  }, [box, cols, rows, limits, apply]);

  const lastPage = useRef<Point>({ x: 0, y: 0 });
  const g = useRef({ origin: { x: 0, y: 0 }, last: null as Point | null, down: 0, moved: false, tap: { x: 0, y: 0 }, pinch: null as null | { v: BoardView; a: Point; b: Point } });
  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e: GestureResponderEvent) => {
      const t = e.nativeEvent;
      measure();
      const o = origin.current;
      lastPage.current = { x: t.pageX, y: t.pageY };
      g.current = { origin: o, last: { x: t.pageX, y: t.pageY }, down: Date.now(), moved: false, tap: { x: t.pageX - o.x, y: t.pageY - o.y }, pinch: null };
    },
    onPanResponderMove: (e: GestureResponderEvent) => {
      const s = g.current;
      const ts = e.nativeEvent.touches;
      const { box: b, view: v } = live.current;
      const { cols: c, rows: r } = dims.current;
      const lim = boardLimits(b, c, r);
      const content = { w: c * CELL, h: r * CELL };
      if (ts.length >= 2) {
        s.moved = true;
        const a = { x: ts[0].pageX - s.origin.x, y: ts[0].pageY - s.origin.y };
        const d = { x: ts[1].pageX - s.origin.x, y: ts[1].pageY - s.origin.y };
        if (!s.pinch) s.pinch = { v, a, b: d };
        apply(pinchView(s.pinch.v, s.pinch.a, s.pinch.b, a, d, b, lim, content));
        s.last = null;
        return;
      }
      if (s.pinch) { s.pinch = null; s.last = { x: ts[0].pageX, y: ts[0].pageY }; return; }
      const now = { x: ts[0].pageX, y: ts[0].pageY };
      if (s.last) {
        const dx = now.x - s.last.x;
        const dy = now.y - s.last.y;
        if (s.moved || Math.hypot(dx, dy) > 0) {
          if (!s.moved && Math.hypot(now.x - (s.origin.x + s.tap.x), now.y - (s.origin.y + s.tap.y)) < TAP_SLOP) return;
          s.moved = true;
          apply(panBy(v, dx, dy, b, lim, content));
        }
      }
      s.last = now;
    },
    onPanResponderRelease: () => {
      const s = g.current;
      if (!s.moved && Date.now() - s.down < TAP_MS) {
        const page = lastPage.current;
        const done = (o: Point) => {
          const { view: v, onCell: tapped } = live.current;
          tapped(cellAt({ x: page.x - o.x, y: page.y - o.y }, v, dims.current.cols, dims.current.rows));
        };
        if (holder.current) holder.current.measure((_x: number, _y: number, _w: number, _h: number, px: number, py: number) => { origin.current = { x: px, y: py }; done(origin.current); });
        else done(s.origin);
      }
    },
  }), [apply, measure]);

  const step = (factor: number) => apply(zoomAt(live.current.view, factor, { x: box.w / 2, y: box.h / 2 }, box, limits, { w: cols * CELL, h: rows * CELL }));
  const pictures = useMemo(() => {
    const out: Record<number, string> = {};
    for (const [sheet, pic] of Object.entries(tokens)) out[Number(sheet)] = tokenUri(pic.image);
    return out;
  }, [tokens]);

  return (
    <View style={{ flex: 1, backgroundColor: '#050806', overflow: 'hidden' }} ref={holder} onLayout={(e) => { setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height }); measure(); }} {...responder.panHandlers}>
      {box.w > 0 ? (
        <Svg width={box.w} height={box.h} pointerEvents="none">
          <G transform={`translate(${view.tx} ${view.ty}) scale(${view.scale})`}>
            <Ground cols={cols} rows={rows} tiles={tiles} terrains={terrains} fog={fog} fogOpacity={fogOpacity} background={background} />
            <Effects effects={effects} />
            <Overlays o={overlay} />
            <Pins pins={pins} turnPin={turnPin} selectedPin={selectedPin} pictures={pictures} />
          </G>
        </Svg>
      ) : null}
      <View style={{ position: 'absolute', right: spacing.sm, top: spacing.sm, gap: spacing.xs }}>
        {['+', '−', '⌖'].map((s) => (
          <Pressable key={s} onPress={() => (s === '⌖' ? apply(fitBoard(box, cols, rows)) : step(s === '+' ? 1.4 : 1 / 1.4))} accessibilityLabel={s === '⌖' ? 'CENTER BOARD' : s === '+' ? 'ZOOM IN' : 'ZOOM OUT'}
            style={{ width: 40, height: 40, borderRadius: radius.md, backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: colors.accent, fontSize: 20 }}>{s}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
