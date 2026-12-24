// Plays a production many times without a screen: node scripts/check.mjs <scene folder> [games]
import { build } from 'esbuild';
import { access, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const folder = process.argv[2];
if (!folder) {
  console.error('Usage: node scripts/check.mjs <scene folder> [games]');
  process.exit(1);
}
const games = Number(process.argv[3] ?? 3000);
const out = await mkdtemp(join(tmpdir(), 'law-'));
await build({
  stdin: {
    contents: `
      import { checkScene } from '@law/stage';
      import { createProduction } from ${JSON.stringify(join(resolve(folder), 'production.ts'))};
      export const report = (games) => {
        const sample = createProduction('');
        const used = new Set();
        let saves = 0;
        const report = checkScene(() => {
          const p = createProduction('');
          return {
            scene: p.scene,
            hooks: {
              chosen: (option) => p.onChoice?.(option.id),
              noticed: (spot) => spot.fact && p.onFact?.(spot.fact),
              perform(cue) {
                if (cue.do === 'learn') p.onFact?.(cue.fact);
                if (cue.do === 'custom') p.onCustom?.(cue.id);
                if (cue.do === 'caption' || cue.do === 'say') {
                  used.add(cue.line);
                  for (const [, key] of p.lines[cue.line]?.fr.matchAll(/\\{(\\w+)\\}/g) ?? [])
                    if (!p.fill?.(key, 'fr')) throw new Error('empty {' + key + '} in ' + cue.line);
                }
                if (cue.do === 'custom' && cue.id.startsWith('read:') && !p.document?.(cue.id.slice(5), 'fr')) throw new Error('nothing to read: ' + cue.id);
                p.journal?.('fr');
                if (cue.do === 'custom' && /^(write|page)(:|$)/.test(cue.id) && !p.written?.('fr')) throw new Error('nothing to write');
              },
            },
            after(game) {
              p.epilogue?.('fr');
              const wrong = p.verify?.(game) ?? [];
              if (wrong.length) return wrong;
              // What is saved must be enough to come back.
              const again = createProduction('', JSON.parse(JSON.stringify(p.remember?.() ?? null)) ?? undefined);
              saves++;
              return JSON.stringify(again.epilogue?.('fr').blocks[0]) === JSON.stringify(p.epilogue?.('fr').blocks[0]) ? [] : ['a save loses something'];
            },
          };
        }, { lines: { has: (id) => id in sample.lines }, sets: new Set(Object.keys(sample.sets)) }, games);
        const files = Object.values(sample.sets).flatMap((s) => [s.image, s.depth, ...(s.overlays?.() ?? []).map((o) => o.image)]).filter(Boolean);
        const clips = Object.values(sample.clips ?? {}).map((c) => c.file);
        const spoken = Object.entries(sample.lines).filter(([, l]) => l.who).map(([id]) => id);
        return { ...report, saves, packed: sample.voicePack && Object.keys(sample.voicePack.parts), script: Object.fromEntries(spoken.map((id) => [id, [sample.lines[id].who, sample.lines[id].fr]])), files: [...new Set([...files, ...clips, ...Object.values(sample.cast).flatMap((c) => [c.image, c.tiles?.image]).filter(Boolean)])], spoken, unsaid: spoken.filter((id) => !used.has(id)) };
      };`,
    resolveDir: root,
    loader: 'ts',
  },
  outfile: join(out, 'check.mjs'),
  bundle: true,
  format: 'esm',
  platform: 'node',
  logLevel: 'error',
  alias: {
    '@law/core': join(root, 'core/src/index.ts'),
    '@law/stage': join(root, 'stage/src/index.ts'),
  },
});
const { report } = await import(pathToFileURL(join(out, 'check.mjs')).href);
const started = performance.now();
const result = report(games);
// LINES=<file>: every spoken line, for whoever records or generates voices.
if (process.env.LINES)
  await writeFile(process.env.LINES, JSON.stringify(result.script, null, 1));
await rm(out, { recursive: true });
const missing = [];
for (const file of result.files)
  await access(join(resolve(folder), 'assets', file)).catch(() =>
    missing.push(file),
  );
const mute = result.packed
  ? result.spoken.filter((id) => !result.packed.includes(id))
  : [];
for (const id of result.packed ? [] : result.spoken)
  await access(join(resolve(folder), 'assets/voix', `${id}.mp3`)).catch(() =>
    mute.push(id),
  );
const seconds = ((performance.now() - started) / 1000).toFixed(1);
console.log(
  `${games} parties en ${seconds} s, ${result.beats.size} temps joués`,
);
for (const [id, count] of [...result.beats]
  .sort((a, b) => a[1] - b[1])
  .slice(0, 8))
  console.log(`  le plus rare : ${id} ${count}`);
if (missing.length) console.log(`images absentes : ${missing.join(', ')}`);
if (mute.length)
  console.log(`voix absentes : ${mute.length} sur ${result.spoken.length}`);
if (result.unsaid.length)
  console.log(`jamais dites : ${result.unsaid.join(', ')}`);
for (const error of result.errors) console.log(`ERREUR ${error}`);
process.exitCode = result.errors.length || missing.length ? 1 : 0;
