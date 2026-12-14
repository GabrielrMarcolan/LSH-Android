// The map: the cached image (or a dark ground), the plot polygons as an SVG in image coordinates, name plates and
// mission pings at a constant screen size, one-finger pan, two-finger pinch, +/- buttons, tap to select.
// Gestures use RN's PanResponder (react-native-gesture-handler / reanimated are not installed) over the tested
// helpers in geometry.ts.
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, PanResponder, Pressable, Text, View, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, Polygon, Polyline } from 'react-native-svg';
import type { MapPlot } from '../api/map';
import { colors, font, spacing } from '../theme';
import {
  MAP_HEIGHT, MAP_WIDTH, clampView, fitView, hitPlot, limitsFor, panBy, pinchView, polygonAnchor, toImage, toScreen, zoomAt,
  type Box, type Point, type View as MapView,
} from './geometry';
import { ACCENT, labelTag, legendRows, mixWhite, pingColor, pingKind, plotColor, showsLabel, type PingKind } from './format';

const TAP_SLOP = 10;
const TAP_MS = 500;
const COMPACT_BELOW = 0.55; // (name only when zoomed far out, like the PC)

const Polygons = memo(function Polygons({ plots, selected, scale }: { plots: MapPlot[]; selected: number | null; scale: number }) {
  const px = (n: number) => n / scale; // (the PC's pens are cosmetic: a fixed width on screen)
  return (
    <Svg width={MAP_WIDTH} height={MAP_HEIGHT} viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} pointerEvents="none">
      {plots.map((p) => {
        const poly = p.polygon as number[][] | undefined;
        if (!Array.isArray(poly) || poly.length < 3) return null;
        const points = poly.map(([x, y]) => `${x},${y}`).join(' ');
        const isSel = p.id === selected;
        const fill = plotColor(p);
        return (
          <React.Fragment key={p.id}>
            <Polygon points={points} fill={fill} fillOpacity={isSel ? 150 / 255 : 98 / 255} stroke="rgba(0,0,0,0.67)" strokeWidth={px(4.5)} strokeLinejoin="round" />
            {isSel ? <Polygon points={points} fill="none" stroke={ACCENT} strokeOpacity={0.35} strokeWidth={px(9)} strokeLinejoin="round" /> : null}
            <Polygon points={points} fill="none" stroke={isSel ? ACCENT : mixWhite(fill)} strokeWidth={px(isSel ? 3 : 1.6)} strokeLinejoin="round" />
          </React.Fragment>
        );
      })}
    </Svg>
  );
});

/** The boundary being drawn (map space): the line so far, closed once it has 3 points, and a dot per vertex. */
const Draft = memo(function Draft({ points, scale }: { points: number[][]; scale: number }) {
  const px = (n: number) => n / scale;
  const list = points.map(([x, y]) => `${x},${y}`).join(' ');
  return (
    <Svg width={MAP_WIDTH} height={MAP_HEIGHT} viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }}>
      {points.length >= 3 ? <Polygon points={list} fill={ACCENT} fillOpacity={0.25} stroke={ACCENT} strokeWidth={px(2.5)} strokeLinejoin="round" /> : null}
      {points.length === 2 ? <Polyline points={list} fill="none" stroke={ACCENT} strokeWidth={px(2.5)} /> : null}
      {points.map(([x, y], i) => <Circle key={i} cx={x} cy={y} r={px(i === points.length - 1 ? 7 : 5)} fill={i === 0 ? '#ffffff' : ACCENT} stroke="#000" strokeWidth={px(1.5)} />)}
    </Svg>
  );
});

const GLYPH: Record<PingKind, string> = { auto: '+', ping: '?', manual: '◆', mission: '◆', done: '✓' };

function Ping({ at, mission }: { at: Point; mission: any }) {
  const color = pingColor(mission);
  const kind = pingKind(mission) as PingKind;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: at.x - 9, top: at.y - 9, width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: color, backgroundColor: 'rgba(5,9,8,0.92)', alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color, fontSize: 10, fontWeight: '700', lineHeight: 12 }}>{GLYPH[kind]}</Text>
    </View>
  );
}

function Plate({ at, plot, selected, below, compact }: { at: Point; plot: MapPlot; selected: boolean; below: boolean; compact: boolean }) {
  const color = plotColor(plot);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: at.x - 90, width: 180, top: at.y + (below ? 15 : -14), alignItems: 'center' }}>
      <View style={{ backgroundColor: 'rgba(5,9,8,0.91)', borderRadius: 4, borderWidth: selected ? 2 : 1, borderColor: selected ? ACCENT : color, paddingHorizontal: 6, paddingVertical: 1 }}>
        <Text style={{ color: '#eef4ef', fontSize: 11, fontWeight: '700' }} numberOfLines={1}>{String(plot.name ?? '')}</Text>
        {compact ? null : <Text style={{ color, fontSize: 8, fontWeight: '600' }} numberOfLines={1}>{labelTag(plot)}</Text>}
      </View>
    </View>
  );
}

/** `onMapTap` (drawing): a tap is reported as a MAP-space point (the same transform that draws the polygons) instead
 *  of selecting a plot; `draft` is the boundary being drawn, in map space. */
export function MapCanvas({ plots, imageUri, selected, onSelect, onMapTap, draft }: {
  plots: MapPlot[]; imageUri: string | null; selected: number | null; onSelect: (id: number | null) => void;
  onMapTap?: (point: Point) => void; draft?: number[][];
}) {
  const [box, setBox] = useState<Box>({ w: 0, h: 0 });
  const [view, setView] = useState<MapView>({ scale: 1, tx: 0, ty: 0 });
  const [keyOpen, setKeyOpen] = useState(true);
  const live = useRef({ box, view, plots, onSelect, onMapTap });
  live.current = { box, view, plots, onSelect, onMapTap };
  const fitted = useRef(false);
  const holder = useRef<React.ComponentRef<typeof View>>(null);
  const origin = useRef<Point>({ x: 0, y: 0 }); // the container's page position (same space as the touches' pageX/pageY)
  const measure = useCallback(() => {
    holder.current?.measure((_x: number, _y: number, _w: number, _h: number, px: number, py: number) => {
      origin.current = { x: px, y: py };
    });
  }, []);

  const limits = useMemo(() => limitsFor(box), [box]);
  const apply = useCallback((v: MapView) => { live.current.view = v; setView(v); }, []);

  useEffect(() => { // first layout: the whole map; a resize keeps the zoom but re-clamps
    if (box.w <= 0) return;
    if (!fitted.current) { fitted.current = true; apply(fitView(box)); } else apply(clampView(live.current.view, box, limits));
  }, [box, limits, apply]);

  const g = useRef({ origin: { x: 0, y: 0 }, last: null as Point | null, down: 0, moved: false, tap: { x: 0, y: 0 }, pinch: null as null | { v: MapView; a: Point; b: Point } });
  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e: GestureResponderEvent) => {
      const t = e.nativeEvent;
      measure(); // (re-read for next time; the layout-time value is what this gesture uses)
      const o = origin.current;
      g.current = { origin: o, last: { x: t.pageX, y: t.pageY }, down: Date.now(), moved: false, tap: { x: t.pageX - o.x, y: t.pageY - o.y }, pinch: null };
    },
    onPanResponderMove: (e: GestureResponderEvent) => {
      const s = g.current;
      const ts = e.nativeEvent.touches;
      const { box: b, view: v } = live.current;
      const lim = limitsFor(b);
      if (ts.length >= 2) {
        s.moved = true;
        const a = { x: ts[0].pageX - s.origin.x, y: ts[0].pageY - s.origin.y };
        const c = { x: ts[1].pageX - s.origin.x, y: ts[1].pageY - s.origin.y };
        if (!s.pinch) s.pinch = { v, a, b: c };
        apply(pinchView(s.pinch.v, s.pinch.a, s.pinch.b, a, c, b, lim));
        s.last = null;
        return;
      }
      if (s.pinch) { s.pinch = null; s.last = { x: ts[0].pageX, y: ts[0].pageY }; return; } // a finger lifted: pan on
      const now = { x: ts[0].pageX, y: ts[0].pageY };
      if (s.last) {
        const dx = now.x - s.last.x;
        const dy = now.y - s.last.y;
        if (s.moved || Math.hypot(dx, dy) > 0) {
          if (!s.moved && Math.hypot(now.x - (s.origin.x + s.tap.x), now.y - (s.origin.y + s.tap.y)) < TAP_SLOP) return;
          s.moved = true;
          apply(panBy(v, dx, dy, b, lim));
        }
      }
      s.last = now;
    },
    onPanResponderRelease: () => {
      const s = g.current;
      if (!s.moved && Date.now() - s.down < TAP_MS) {
        const { plots: ps, view: v, onSelect: pick, onMapTap: tapMap } = live.current;
        if (tapMap) tapMap(toImage(s.tap, v));
        else pick(hitPlot(s.tap, ps, v));
      }
    },
  }), [apply, measure]);

  const step = (factor: number) => apply(zoomAt(live.current.view, factor, { x: box.w / 2, y: box.h / 2 }, box, limits));
  const compact = view.scale < COMPACT_BELOW;
  const marks = useMemo(() => plots.filter((p) => Array.isArray(p.polygon) && p.polygon.length >= 3).map((p) => ({ plot: p, anchor: polygonAnchor(p.polygon as number[][]) })), [plots]);

  return (
    <View style={{ flex: 1, backgroundColor: '#050806', overflow: 'hidden' }} ref={holder} onLayout={(e) => { setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height }); measure(); }} {...responder.panHandlers}>
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: MAP_WIDTH, height: MAP_HEIGHT, transformOrigin: 'top left', transform: [{ translateX: view.tx }, { translateY: view.ty }, { scale: view.scale }] }}>
        {imageUri ? <Image source={{ uri: imageUri }} style={{ position: 'absolute', width: MAP_WIDTH, height: MAP_HEIGHT }} resizeMode="contain" /> : null}
        <Polygons plots={plots} selected={selected} scale={Math.round(view.scale * 50) / 50} />
        {draft && draft.length ? <Draft points={draft} scale={Math.round(view.scale * 50) / 50} /> : null}
      </View>
      {marks.map(({ plot, anchor }) => {
        const mission = plot.mission;
        const ping = pingKind(mission);
        const at = toScreen(anchor, view);
        return (
          <React.Fragment key={plot.id}>
            {ping ? <Ping at={at} mission={mission} /> : null}
            {showsLabel(plot) ? <Plate at={at} plot={plot} selected={plot.id === selected} below={!!ping} compact={compact} /> : null}
          </React.Fragment>
        );
      })}
      {!imageUri ? <Text pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: spacing.sm, textAlign: 'center', color: colors.muted, fontFamily: font.mono, fontSize: 11 }}>NO MAP IMAGE</Text> : null}
      <View style={{ position: 'absolute', right: spacing.sm, top: spacing.sm, gap: spacing.xs }}>
        {['+', '−', '⌖'].map((s) => (
          <Pressable key={s} onPress={() => (s === '⌖' ? apply(fitView(box)) : step(s === '+' ? 1.4 : 1 / 1.4))} accessibilityLabel={s === '⌖' ? 'CENTER MAP' : s === '+' ? 'ZOOM IN' : 'ZOOM OUT'}
            style={{ width: 40, height: 40, borderRadius: 6, borderWidth: 1, borderColor: colors.line, backgroundColor: 'rgba(14,22,18,0.92)', alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: colors.green, fontSize: 20, fontFamily: font.mono }}>{s}</Text>
          </Pressable>
        ))}
      </View>
      <View pointerEvents="box-none" style={{ position: 'absolute', left: spacing.sm, top: spacing.sm, backgroundColor: 'rgba(14,22,18,0.92)', borderWidth: 1, borderColor: colors.line, borderRadius: 6, padding: spacing.xs }}>
        <Pressable onPress={() => setKeyOpen((o) => !o)} accessibilityLabel="MAP KEY">
          <Text style={{ color: colors.muted, fontFamily: font.mono, fontSize: 10, fontWeight: '700' }}>MAP KEY {keyOpen ? '−' : '+'}</Text>
        </Pressable>
        {keyOpen ? legendRows().map((r) => (
          <View key={r.text} pointerEvents="none" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 }}>
            <View style={{ width: 12, height: 12, borderRadius: r.kind === 'ping' ? 6 : 2, backgroundColor: r.kind === 'fill' ? r.color : 'transparent', borderWidth: r.kind === 'ping' ? 2 : 0, borderColor: r.color }} />
            <Text style={{ color: colors.text, fontFamily: font.mono, fontSize: 10 }}>{r.text}</Text>
          </View>
        )) : null}
      </View>
    </View>
  );
}
