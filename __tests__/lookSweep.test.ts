// (no node typings in this project: the node modules are loose)
declare const __dirname: string;
const fs: any = require('fs');
const path: any = require('path');

const ROOT = path.join(__dirname, '..', 'src', 'app');

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (path.relative(ROOT, p).split(path.sep)[0] === 'gm') continue;
      walk(p, out);
    } else if (/\.tsx?$/.test(e.name)) out.push(p);
  }
  return out;
}

const files = walk(ROOT);
const rel = (f: string) => path.relative(ROOT, f);

describe('player screens look sweep', () => {
  test('no hex colour literals under src/app (outside gm)', () => {
    const bad = files.filter((f) => /#[0-9a-fA-F]{3,8}\b/.test(fs.readFileSync(f, 'utf8'))).map(rel);
    expect(bad).toEqual([]);
  });
  test('no hand-made back button; pushed screens use ScreenHeader', () => {
    const bad = files.filter((f) => /label=["']BACK["']/.test(fs.readFileSync(f, 'utf8'))).map(rel);
    expect(bad).toEqual([]);
  });
});
