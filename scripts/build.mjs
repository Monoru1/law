// Builds one scene: node scripts/build.mjs <scene folder> [output folder]
// SITE=https://... gives the address used by shared links.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import {
  cp,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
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
  minify: true,
  legalComments: 'none',
  charset: 'utf8',
  format: 'esm',
  target: 'es2022',
  alias: {
    '@law/core': join(root, 'core/src/index.ts'),
    '@law/stage': join(root, 'stage/src/index.ts'),
    '@law/web/app': join(root, 'web/src/app.ts'),
    '@law/web/production': join(root, 'web/src/production.ts'),
  },
});
for (const file of ['style.css', 'fonts', 'manifest.webmanifest', '_headers'])
  await cp(join(root, 'web', file), join(out, file), { recursive: true });
// Icons and shared picture of this scene.
await cp(join(resolve(scene), 'site'), out, { recursive: true }).catch(
  (error) => {
    if (error.code !== 'ENOENT') throw error;
  },
);

// Pictures, voices and films live under a name that changes with them:
// browsers may keep them forever and never mix two versions.
const files = (
  await readdir(join(resolve(scene), 'assets'), {
    recursive: true,
    withFileTypes: true,
  })
)
  .filter((item) => /\.(webp|mp3|mp4)$/.test(item.name))
  .map((item) => join(item.parentPath, item.name))
  .sort();
const from = join(resolve(scene), 'assets');
const digest = createHash('sha256');
for (const file of files) {
  digest.update(file.slice(from.length)).update(await readFile(file));
  await cp(file, join(out, 'a/next', file.slice(from.length)));
}
const assets = `a/${digest.digest('hex').slice(0, 10)}`;
await rename(join(out, 'a/next'), join(out, assets));

const stamp = async (file) =>
  createHash('sha256')
    .update(await readFile(join(out, file)))
    .digest('hex')
    .slice(0, 10);
const html = (await readFile(join(root, 'web/index.html'), 'utf8'))
  .replace('<html lang="fr">', `<html lang="fr" data-assets="${assets}/">`)
  .replaceAll('%SITE%', process.env.SITE ?? '')
  .replace('"main.js"', `"main.js?v=${await stamp('main.js')}"`)
  .replace('"style.css"', `"style.css?v=${await stamp('style.css')}"`);
await writeFile(join(out, 'index.html'), html);
const git = (...args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
await writeFile(
  join(out, 'version.json'),
  JSON.stringify({
    engine: git('rev-parse', 'HEAD') + (git('status', '--porcelain') && '+'),
    assets,
    script: await stamp('main.js'),
  }),
);
console.log(`Built ${out}: ${files.length} files in ${assets}`);
