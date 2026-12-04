import {
  actionOptions, attendeeRows, balanceLine, briefingLines, historyNote, historyRow, labelTag, legendRows, mixWhite, needsPlot,
  onlineCount, operationLine, pingColor, pingKind, plotColor, plotInfo, resultText, showsLabel,
} from '../src/map/format';

test('plot colours: owner colours, custom colour only while LSH holds it', () => {
  expect(plotColor({ id: 1, owner: 'ENEMY' })).toBe('#ed4245');
  expect(plotColor({ id: 1, owner: 'weird' })).toBe('#e6c45a');
  expect(plotColor({ id: 1, owner: 'LSH', custom_color: '#112233' })).toBe('#112233');
  expect(plotColor({ id: 1, owner: 'ENEMY', custom_color: '#112233' })).toBe('#ed4245');
  expect(plotColor({ id: 1, owner: 'LSH', custom_color: 'red' })).toBe('#45db88');
  expect(mixWhite('#000000')).toBe('#404040');
});

test('ping kinds and colours follow the PC', () => {
  expect(pingKind(null)).toBeNull();
  expect(pingKind({ revealed: false })).toBeNull();
  expect(pingKind({ manual_ping: true })).toBe('ping');
  expect(pingKind({ revealed: true, completed: true })).toBe('done');
  expect(pingKind({ revealed: true, system_recon: true })).toBe('auto');
  expect(pingKind({ revealed: true, intel_level: 'manual' })).toBe('manual');
  expect(pingKind({ revealed: true })).toBe('mission');
  expect(pingColor({ revealed: true, relocation_risk: 'high' })).toBe('#ff9d45');
  expect(pingColor({ revealed: true, completed: true })).toBe('#9fb3a6');
});

test('label tag, label visibility and legend', () => {
  expect(labelTag({ id: 1, owner: 'LSH', mission: { revealed: true, relocation_risk: 'high' } })).toBe('LSH  ·  MISSION HIGH');
  expect(labelTag({ id: 1, owner: 'GOVERNMENT' })).toBe('GOV');
  expect(showsLabel({ id: 1, owner: 'LSH' })).toBe(true);
  expect(showsLabel({ id: 1, owner: 'NEUTRAL' })).toBe(false);
  expect(legendRows().map((r) => r.text)).toEqual(['NEUTRAL', 'LSH', 'ENEMY', 'GOVERNMENT', 'AUTO RECON', 'MANUAL PING', 'MANUAL INTEL', 'MISSION (RISK)', 'COMPLETED']);
});

const present = { id: 2, status: 'ACTIVE', present: true, title: 'Night Run', attendees: [{ id: 1, display_name: 'Ana', balance: 3 }, { id: 4, display_name: 'Bia', balance: 0 }], leader: { id: 1, display_name: 'Ana' }, system_mission: { title: 'Heist', plot_name: 'Docks', relocation_risk: 'LOW' } };
test('header lines', () => {
  expect(balanceLine(present, [{ id: 1, balance: 5 }], 1)).toBe('YOUR OPERATION BP // 5 BP');
  expect(balanceLine({ id: 2, status: 'ACTIVE', present: false, attendees: [] }, [], 1)).toBe('YOUR OPERATION BP // NOT ASSIGNED');
  expect(balanceLine(null, [], 1)).toBe('NO ACTIVE OPERATION // PLAYER BP: 0');
  expect(operationLine(present)).toBe('ACTIVE // Night Run');
  expect(operationLine({ id: 2, present: false })).toBe('AN OPERATION IS ACTIVE // YOU ARE NOT A PARTICIPANT');
  expect(operationLine(null)).toBe('NO ACTIVE OPERATION');
  expect(onlineCount(present, [1, 9])).toBe(1);
  expect(attendeeRows(present, [4]).map((r) => [r.name, r.online])).toEqual([['Ana', false], ['Bia', true]]);
  expect(briefingLines(present)).toEqual(['LEADER: Ana', 'ATTENDEES: 2', 'SYSTEM MISSION: Heist @ Docks // RISK LOW']);
  expect(briefingLines({ present: false })).toBeNull();
});

test('plot card shows only what the server gave', () => {
  const hidden = plotInfo({ id: 3, name: 'Docks', owner: 'NEUTRAL', mission: { revealed: false, system_recon: true } }, null);
  expect(hidden.owner).toBe('NEUTRAL');
  expect(hidden.sections[0].text).toMatch(/hidden/);
  expect(hidden.sections.at(-1)?.status?.text).toBe('Checking...');
  const full = plotInfo({ id: 3, name: 'Docks', owner: 'LSH', mission: { revealed: true, title: 'Heist', danger: 'High', relocation_risk: 'LOW', description: 'Go in', threats: '  ', completed: true, extracted: true } },
    { available: true, reason: 'AVAILABLE', text: 'Available // 1 BP, once per operation', plot_id: 3 });
  expect(full.sections[0].rows).toContainEqual(['STATUS', 'Completed // extracted']);
  expect(full.sections.map((s) => s.heading)).toEqual(['MISSION', 'BRIEFING', 'MANUAL RECON']); // blank THREATS skipped
  expect(full.sections.at(-1)?.status?.text).toBe('● Available // 1 BP, once per operation');
  // an answer for another plot is not used
  expect(plotInfo({ id: 9, name: 'X', owner: 'NEUTRAL', mission: null }, { available: true, reason: 'AVAILABLE', text: 't', plot_id: 3 }).sections.at(-1)?.status?.text).toBe('Checking...');
  expect(plotInfo({ id: 9, name: 'X', owner: 'NEUTRAL', mission: null }, null).sections[0].text).toBe('No active mission.');
});

test('action options: server order, cost labels, PC-only hidden, manual recon reason', () => {
  const actions = [
    { code: 'manual_recon', label: 'MANUAL RECON // 1 BP', enabled: true, reason: null },
    { code: 'complete_mission', label: 'COMPLETE MISSION // free', enabled: false, reason: 'nope' },
    { code: 'conquer', label: 'CONQUER // 2 BP', enabled: false, reason: 'No BP' },
  ];
  const off = { available: false, reason: 'USED', text: 'Already used this operation', plot_id: 3 };
  const o = actionOptions(actions, off, 3);
  expect(o.map((x) => x.code)).toEqual(['manual_recon', 'conquer']);
  expect(o[0]).toMatchObject({ enabled: false, reason: 'Already used this operation' });
  expect(o[1]).toMatchObject({ enabled: false, reason: 'No BP' });
  expect(actionOptions(actions, off, 4)[0].enabled).toBe(true);
  expect(actionOptions(undefined, null, null)).toEqual([]);
  expect(needsPlot('defend')).toBe(true);
  expect(needsPlot('recon_enemy')).toBe(false);
});

test('result text and action log rows', () => {
  expect(resultText({ owner: 'LSH', spent: 1 }, true)).toBe('owner: LSH, spent: 1 // CAPTURE POSTED TO DISCORD');
  expect(resultText(null, false)).toBe('Done.');
  expect(historyRow({ id: 5, created_at: '2026-12-04T10:20:30', display_name: 'Ana', action: 'MANUAL_RECON', plot_name: 'Docks', points_spent: 1, details: 'ok' }, 0))
    .toEqual({ key: '5', when: '2026-12-04 10:20', by: 'Ana', action: 'MANUAL RECON', plot: 'Docks', bp: '1', details: 'ok' });
  expect(historyNote(0)).toBe('No actions recorded yet.');
  expect(historyNote(3)).toBe('3 most recent actions across operations.');
});
