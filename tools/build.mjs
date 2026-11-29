// Builds a CrazyGames-ready bundle in dist/ and zips it.
//   npm install && npm run build
// The game also runs unbundled straight from index.html (ES modules + importmap).
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(root, 'dist');
rmSync(dist, { recursive: true, force: true });
mkdirSync(resolve(dist, 'js'), { recursive: true });

await build({
  entryPoints: [resolve(root, 'js/main.js')],
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2020',
  outfile: resolve(dist, 'js/game.js'),
  alias: { three: resolve(root, 'lib/three.module.min.js') },
  legalComments: 'none',
  logLevel: 'info',
});

cpSync(resolve(root, 'css'), resolve(dist, 'css'), { recursive: true });
cpSync(resolve(root, 'fonts'), resolve(dist, 'fonts'), { recursive: true });
cpSync(resolve(root, 'lib/THREE_LICENSE.txt'), resolve(dist, 'THREE_LICENSE.txt'));

let html = readFileSync(resolve(root, 'index.html'), 'utf8');
html = html
  .replace(/\s*<script type="importmap">[\s\S]*?<\/script>/, '')
  .replace('<script type="module" src="js/main.js"></script>', '<script type="module" src="js/game.js"></script>');
writeFileSync(resolve(dist, 'index.html'), html);

const zipName = 'iron-rumble-crazygames.zip';
try {
  if (existsSync(resolve(root, zipName))) rmSync(resolve(root, zipName));
  execSync(`zip -qr ../${zipName} .`, { cwd: dist, stdio: 'inherit' });
  console.log(`\n✔ dist/ built and zipped to ${zipName} – upload this file to the CrazyGames developer portal.`);
} catch (e) {
  console.log('\n✔ dist/ built. (zip tool not found – zip the contents of dist/ manually for upload.)');
}
