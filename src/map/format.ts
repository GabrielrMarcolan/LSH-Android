// Pure text and colour helpers for the MAPA tab. Everything shown comes from the server's payload; the colour
// constants and wording are copied from the PC (qt_map.py, qt_app.py). No game rule here.
import type { ManualRecon, MapPlot } from '../api/map';

export const OWNER_COLORS: Record<string, string> = { NEUTRAL: '#e6c45a', LSH: '#45db88', ENEMY: '#ed4245', GOVERNMENT: '#a678df' };
export const OWNER_TAGS: Record<string, string> = { NEUTRAL: 'NEUTRAL', LSH: 'LSH', ENEMY: 'ENEMY', GOVERNMENT: 'GOV' };
export const MISSION_COLORS: Record<string, string> = { LOW: '#45db88', MEDIUM: '#e6c45a', HIGH: '#ff9d45', EXTREME: '#ff4d5a' };
export const PING_COLORS: Record<string, string> = { auto: '#ff4d5a', ping: '#4aa8ff', manual: '#4aa8ff', done: '#9fb3a6' };
export const PING_LABELS: Record<string, string> = {
  auto: 'AUTO RECON', ping: 'MANUAL PING', manual: 'MANUAL INTEL', mission: 'MISSION', done: 'MISSION DONE',
};
export const ACCENT = '#54f5a1';
export const SELECT_PLOT = 'Select a plot before performing this action.';
/** What the PC's MANUAL RECON line shows in orange when it is not available, green when it is. */
export const RECON_NO = '#ff9d45';

export type PingKind = 'auto' | 'ping' | 'manual' | 'mission' | 'done';

const HEX = /^#[0-9a-fA-F]{6}$/;

export const plotOwner = (plot: MapPlot): string => String(plot.owner ?? 'NEUTRAL').toUpperCase();

/** Owner colour; LSH plots may use their custom palette colour (only while LSH holds the plot). */
export function plotColor(plot: MapPlot): string {
  const owner = plotOwner(plot);
  const custom = String(plot.custom_color ?? '');
  if (owner === 'LSH' && HEX.test(custom)) return custom;
  return OWNER_COLORS[owner] ?? OWNER_COLORS.NEUTRAL;
}

/** The edge colour: the fill mixed 25% with white (the PC's _mix). */
export function mixWhite(hex: string, amount = 0.25): string {
  if (!HEX.test(hex)) return hex;
  const ch = (i: number) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - amount) + 255 * amount);
  return `#${[1, 3, 5].map((i) => ch(i).toString(16).padStart(2, '0')).join('')}`;
}

/** Which marker a plot's mission shows, or null when nothing is known (mission_ping_kind). */
export function pingKind(mission: any): PingKind | null {
  if (!mission) return null;
  if (!(mission.revealed || mission.system_recon || mission.manual_ping)) return null;
  if (mission.completed) return 'done';
  if (mission.system_recon) return 'auto';
  if (mission.manual_ping && !mission.revealed) return 'ping';
  if (String(mission.intel_level ?? '').toUpperCase() === 'MANUAL') return 'manual';
  return 'mission';
}

export function pingColor(mission: any): string {
  const kind = pingKind(mission);
  if (kind === 'mission') return MISSION_COLORS[String(mission.relocation_risk || 'LOW').toUpperCase()] ?? MISSION_COLORS.LOW;
  return (kind && PING_COLORS[kind]) || '#45db88';
}

/** The plate's second line: owner tag, then the mission marker (and its risk for MISSION / MANUAL INTEL). */
export function labelTag(plot: MapPlot): string {
  const owner = plotOwner(plot);
  const parts = [OWNER_TAGS[owner] ?? owner];
  const kind = pingKind(plot.mission);
  if (kind) {
    let text = PING_LABELS[kind];
    if ((kind === 'mission' || kind === 'manual') && plot.mission.relocation_risk) text += ` ${String(plot.mission.relocation_risk).toUpperCase()}`;
    parts.push(text);
  }
  return parts.join('  ·  ');
}

/** Players see a name plate only on LSH plots (the PC's rule for a non-admin map). */
export const showsLabel = (plot: MapPlot): boolean => plotOwner(plot) === 'LSH';

/** MapLegend's rows, in the PC's order. */
export type LegendRow = { kind: 'fill' | 'ping'; color: string; text: string; ping?: PingKind };
export function legendRows(): LegendRow[] {
  const fills: LegendRow[] = Object.keys(OWNER_COLORS).map((o) => ({
    kind: 'fill', color: OWNER_COLORS[o], text: o === 'GOVERNMENT' ? 'GOVERNMENT' : OWNER_TAGS[o],
  }));
  const pings: [PingKind, string, string][] = [
    ['auto', 'AUTO RECON', PING_COLORS.auto], ['ping', 'MANUAL PING', PING_COLORS.ping], ['manual', 'MANUAL INTEL', PING_COLORS.manual],
    ['mission', 'MISSION (RISK)', MISSION_COLORS.LOW], ['done', 'COMPLETED', PING_COLORS.done],
  ];
  return [...fills, ...pings.map(([ping, text, color]): LegendRow => ({ kind: 'ping', color, text, ping }))];
}

// ---------------------------------------------------------------- header
/** The PC's map BP line, for a player. `userId` = the signed-in user. */
export function balanceLine(operation: any, balances: any, userId: number): string {
  if (operation && operation.status === 'ACTIVE') {
    if (operation.present) {
      const mine = (Array.isArray(balances) ? balances : []).find((r: any) => Number(r?.id) === userId);
      return `YOUR OPERATION BP // ${Number(mine?.balance ?? 0)} BP`;
    }
    return 'YOUR OPERATION BP // NOT ASSIGNED';
  }
  return 'NO ACTIVE OPERATION // PLAYER BP: 0';
}

/** The PC's OPERATIONS status line. */
export function operationLine(operation: any): string {
  if (operation && operation.present) return `ACTIVE // ${operation.title || 'OPERATION'}`;
  if (operation) return 'AN OPERATION IS ACTIVE // YOU ARE NOT A PARTICIPANT';
  return 'NO ACTIVE OPERATION';
}

/** Attendees of the running operation who are online (the ids the server says are). */
export function onlineCount(operation: any, online: number[] | undefined): number {
  const on = new Set(online ?? []);
  const people = Array.isArray(operation?.attendees) ? operation.attendees : [];
  return people.filter((p: any) => on.has(Number(p?.id))).length;
}

export type AttendeeRow = { id: number; name: string; balance: number; online: boolean };
export function attendeeRows(operation: any, online: number[] | undefined): AttendeeRow[] {
  const on = new Set(online ?? []);
  return (Array.isArray(operation?.attendees) ? operation.attendees : []).map((p: any) => ({
    id: Number(p.id), name: String(p.display_name || p.username || ''), balance: Number(p.balance ?? 0), online: on.has(Number(p.id)),
  }));
}

/** LEADER / ATTENDEES / SYSTEM MISSION, as _operation_briefing_html. null = nothing to brief. */
export function briefingLines(operation: any): string[] | null {
  if (!operation || !operation.present) return null;
  const leader = operation.leader || operation.leader_npc;
  const lines = [`LEADER: ${leader?.display_name ?? 'none'}`, `ATTENDEES: ${(operation.attendees ?? []).length}`];
  const m = operation.system_mission;
  if (m) lines.push(`SYSTEM MISSION: ${m.title || '-'} @ ${m.plot_name || '?'} // RISK ${m.relocation_risk || '?'}`);
  return lines;
}

// ---------------------------------------------------------------- plot panel
export type InfoSection = {
  heading: string;
  /** A coloured status line (mission kind, manual recon availability). */
  status?: { text: string; color: string };
  rows?: [string, string][];
  text?: string;
};
export type PlotInfo = { name: string; id: number; owner: string; ownerColor: string; sections: InfoSection[] };

/** The PC's plot card, from the server's fields only. `recon` = the manual-recon answer for the selected plot. */
export function plotInfo(plot: MapPlot, recon: ManualRecon | null | undefined): PlotInfo {
  const m = plot.mission;
  const kind = pingKind(m);
  const sections: InfoSection[] = [];
  if (!m) {
    sections.push({ heading: 'MISSION', text: 'No active mission.' });
  } else {
    const s: InfoSection = { heading: 'MISSION', status: { text: `◆ ${kind ? PING_LABELS[kind] : 'NO INTEL'}`, color: kind ? pingColor(m) : '#91a99b' } };
    if (m.revealed) {
      const risk = String(m.relocation_risk || 'Unknown');
      s.rows = [
        ['TITLE', String(m.title || '-')],
        ['DANGER', String(m.danger || 'Unknown')],
        ['RELOCATION RISK', risk],
      ];
      if (m.recommended_team) s.rows.push(['TEAM', String(m.recommended_team)]);
      if (m.completed) s.rows.push(['STATUS', 'Completed' + (m.extracted ? ' // extracted' : '')]);
      sections.push(s);
      for (const [heading, key] of [['BRIEFING', 'description'], ['THREATS', 'threats'], ['INTEL', 'intel'], ['REWARDS', 'rewards']] as const) {
        const value = String(m[key] ?? '').trim();
        if (value) sections.push({ heading, text: value });
      }
    } else {
      s.text = 'Mission intel is hidden. Recon the plot or the owning faction to reveal details.';
      sections.push(s);
    }
  }
  const known = recon && recon.plot_id === plot.id ? recon : null;
  sections.push({
    heading: 'MANUAL RECON',
    status: known
      ? { text: `${known.available ? '● ' : '○ '}${known.text}`, color: known.available ? OWNER_COLORS.LSH : RECON_NO }
      : { text: 'Checking...', color: '#91a99b' },
  });
  const owner = plotOwner(plot);
  return { name: String(plot.name ?? 'Plot'), id: plot.id, owner: OWNER_TAGS[owner] ?? owner, ownerColor: plotColor(plot), sections };
}

// ---------------------------------------------------------------- actions
export type ActionOption = { code: string; label: string; enabled: boolean; reason: string | null };
const PLOT_ACTIONS = ['manual_recon', 'conquer', 'defend', 'extract'];
export const needsPlot = (code: string): boolean => PLOT_ACTIONS.includes(code);
/** Done on the PC this stage: not offered on the phone at all. */
const PC_ONLY = ['complete_mission'];

/**
 * The picker's entries from the server's `actions`, in its order (label with the cost). A disabled entry shows the
 * server's reason; MANUAL RECON is also disabled, with the server's text, when the answer for the selected plot says
 * it is not available.
 */
export function actionOptions(actions: any, recon: ManualRecon | null | undefined, selectedPlotId: number | null): ActionOption[] {
  const list: any[] = Array.isArray(actions) ? actions : [];
  return list.filter((a) => a && !PC_ONLY.includes(a.code)).map((a) => {
    let enabled = a.enabled !== false;
    let reason: string | null = a.reason ?? null;
    if (enabled && a.code === 'manual_recon' && selectedPlotId !== null && recon && recon.plot_id === selectedPlotId && !recon.available) {
      enabled = false;
      reason = recon.text;
    }
    return { code: String(a.code), label: String(a.label ?? a.code), enabled, reason };
  });
}

/** The PC's status-bar text after an action: "key: value, ..." (+ the Discord note). */
export function resultText(result: any, announced: boolean): string {
  let text: string;
  if (result && typeof result === 'object' && !Array.isArray(result)) {
    text = Object.entries(result).map(([k, v]) => `${k}: ${typeof v === 'object' && v !== null ? JSON.stringify(v) : v}`).join(', ');
  } else {
    text = result === null || result === undefined ? '' : String(result);
  }
  text = text || 'Done.';
  return announced ? `${text} // CAPTURE POSTED TO DISCORD` : text;
}

// ---------------------------------------------------------------- action log
export type HistoryRow = { key: string; when: string; by: string; action: string; plot: string; bp: string; details: string };
/** One ACTION LOG entry as the PC's table lists it (OP, TIME, BY, ACTION, PLOT, BP, DETAILS). */
export function historyRow(e: any, index: number): HistoryRow {
  return {
    key: String(e?.id ?? index),
    when: String(e?.created_at ?? '').slice(0, 16).replace('T', ' '),
    by: String(e?.display_name ?? ''),
    action: String(e?.action ?? '').replace(/_/g, ' '),
    plot: String(e?.plot_name ?? ''),
    bp: e?.points_spent === null || e?.points_spent === undefined ? '' : String(e.points_spent),
    details: String(e?.details ?? ''),
  };
}
export function historyNote(count: number): string {
  return count ? `${count} most recent actions across operations.` : 'No actions recorded yet.';
}
