// Builds one scene: node scripts/build.mjs <scene folder> [output folder]
import { build } from 'esbuild';
import { cp, mkdir, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const scene = process.argv[2];
if (!scene) {
  console.error('Usage: node scripts/build.mjs <scene folder> [output folder]');
  process.exit(1);
}
const out = resolve(process.argv[3] ?? join(root, 'dist'));
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await build({
  entryPoints: [join(resolve(scene), 'main.ts')],
  outfile: join(out, 'main.js'),
  bundle: true,
  format: 'esm',
  target: 'es2022',
  alias: {
    '@law/core': join(root, 'core/src/index.ts'),
    '@law/stage': join(root, 'stage/src/index.ts'),
    '@law/web/app': join(root, 'web/src/app.ts'),
    '@law/web/production': join(root, 'web/src/production.ts'),
  },
});
for (const file of ['index.html', 'style.css'])
  await cp(join(root, 'web', file), join(out, file));
await cp(join(resolve(scene), 'assets'), join(out, 'assets'), {
  recursive: true,
});
console.log(`Built ${out}`);
