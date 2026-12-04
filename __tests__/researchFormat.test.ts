import {
  costLine, statusLine, isReady, groupTrees, treeColor, tierLabel, canPickPower, choiceOptions, needsChoice, choiceLabel,
  confirmText, startedText, topLine, FALLBACK_TREE_COLOR,
} from '../src/research/format';

const n = (extra: any = {}): any => ({ node_key: 'k', name: 'Node', tree: 'bio', tier: 1, position: 0, parent_key: null, data_cost: 2,
  status: 'OPEN', reason: null, ops_left: null, choice: '', attr_cost: null, needs_choice: null, choice_options: [], ...extra });

describe('research texts', () => {
  it('cost line adds the attribute', () => {
    expect(costLine(n())).toBe('2 DATA');
    expect(costLine(n({ data_cost: 4, attr_cost: 'tecnica' }))).toBe('4 DATA + 1 TÉCNICA');
  });
  it('status line: server words and reason', () => {
    expect(statusLine(n({ status: 'DONE' }))).toBe('RESEARCHED');
    expect(statusLine(n({ status: 'ACTIVE', ops_left: 2 }))).toBe('IN THE LAB · 2 OPS LEFT');
    expect(statusLine(n({ status: 'LOCKED', reason: 'NEEDS BIO' }))).toBe('NEEDS BIO');
    expect(statusLine(n({ reason: 'NEEDS 3 DATA (you have 1)' }))).toBe('NEEDS 3 DATA (you have 1)');
    expect(statusLine(n())).toBe('READY');
    expect(isReady(n())).toBe(true);
    expect(isReady(n({ reason: 'x' }))).toBe(false);
  });
  it('tiers and colours', () => {
    expect(tierLabel(4)).toBe('IV');
    expect(treeColor('pod')).toBe('#c58cff');
    expect(treeColor('zzz')).toBe(FALLBACK_TREE_COLOR);
  });
  it('choices come from the server data', () => {
    const attr = n({ needs_choice: 'atributo', choice_options: [{ value: 'vigor', label: 'VIGOR' }], choice: 'vigor' });
    expect(needsChoice(attr)).toBe('atributo');
    expect(choiceOptions(attr)).toHaveLength(1);
    expect(choiceLabel(attr)).toBe('VIGOR');
    expect(needsChoice(n())).toBeNull();
    expect(choiceOptions(n({ choice_options: undefined }))).toEqual([]);
  });
  it('pick the power only on a done power node without a choice', () => {
    expect(canPickPower(n({ status: 'DONE', needs_choice: 'poder' }))).toBe(true);
    expect(canPickPower(n({ status: 'DONE', needs_choice: 'poder', choice: 'raio' }))).toBe(false);
    expect(canPickPower(n({ status: 'DONE', needs_choice: 'atributo' }))).toBe(false);
    expect(canPickPower(n({ status: 'OPEN', needs_choice: 'poder' }))).toBe(false);
  });
  it('confirmation shows the attribute loss from the ficha', () => {
    const ficha: any = { name: 'Kai', atributos: { vigor: 2 }, poderes: [] };
    expect(confirmText(n({ name: 'Osseo', data_cost: 4, attr_cost: 'vigor' }), ficha))
      .toBe('Spend 4 DATA + 1 VIGOR on Osseo?\n\nIt is done at once.\n\nYour main ficha Kai loses 1 VIGOR (2 → 1). You can raise it again later.');
    expect(confirmText(n({ name: 'Bio' }), null)).toBe('Spend 2 DATA on Bio?\n\nIt is done at once.');
  });
  it('started / top line', () => {
    expect(startedText(n({ name: 'A' }), 'DONE')).toBe('RESEARCH COMPLETE // A');
    expect(startedText(n({ name: 'A' }), 'ACTIVE')).toBe('RESEARCH STARTED // A');
    expect(topLine({ nodes: [], data: 5, active: null, done: 3, total: 75, ficha: null })).toBe('DATA 5 · LAB FREE · 3/75 DONE');
    expect(topLine({ nodes: [], data: 5, active: n({ name: 'X' }), done: 3, total: 75, ficha: null })).toBe('DATA 5 · IN THE LAB: X · 3/75 DONE');
  });
  it('groups by tree, nodes by position, titled by the root', () => {
    const g = groupTrees([n({ node_key: 'b', tree: 'pod', position: 5, parent_key: 'a', name: 'B' }), n({ node_key: 'x', tree: 'bio', position: 1, name: 'Bio Root' }),
      n({ node_key: 'a', tree: 'pod', position: 2, name: 'Pod Root' })]);
    expect(g.map((t) => t.tree)).toEqual(['pod', 'bio']);
    expect(g[0].nodes.map((x) => x.node_key)).toEqual(['a', 'b']);
    expect(g[0].title).toBe('POD ROOT');
    expect(g[0].color).toBe('#c58cff');
  });
});
