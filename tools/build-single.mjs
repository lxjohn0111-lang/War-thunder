// Builds ONE self-contained index.html for CrazyGames (everything inlined:
// three.js, game code, CSS and fonts) plus a zip that contains only that file.
//   node tools/build-single.mjs
// Output: crazygames-upload/index.html and crazygames-upload/iron-rumble-crazygames.zip
// The only external request is the official CrazyGames SDK script, which
// CrazyGames requires to be loaded from their CDN.
import { build } from 'esbuild';
import { mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, 'crazygames-upload');
mkdirSync(out, { recursive: true });

const res = await build({
  entryPoints: [resolve(root, 'js/main.js')],
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2020',
  write: false,
  alias: { three: resolve(root, 'lib/three.module.min.js') },
  legalComments: 'none',
});
// make the code safe to embed inside a <script> element
const js = res.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');

// CSS with fonts embedded as data URIs
let css = readFileSync(resolve(root, 'css/style.css'), 'utf8');
css = css.replace(/url\('\.\.\/fonts\/([^']+)'\)/g, (m, f) => `url(data:font/woff2;base64,${readFileSync(resolve(root, 'fonts', f)).toString('base64')})`);

let html = readFileSync(resolve(root, 'index.html'), 'utf8');
html = html
  .replace('<link rel="stylesheet" href="css/style.css">', () => `<style>\n${css}\n</style>`)
  .replace(/\s*<script type="importmap">[\s\S]*?<\/script>/, '')
  .replace('<script type="module" src="js/main.js"></script>', () => `<script type="module">\n${js}\n</script>`);
if (/src="js\/|href="css\/|fonts\//.test(html.replace(/data:font[^)]*/g, ''))) throw new Error('external local reference left in index.html');
writeFileSync(resolve(out, 'index.html'), html);

const zip = resolve(out, 'iron-rumble-crazygames.zip');
if (existsSync(zip)) rmSync(zip);
execSync(`zip -q -j "${zip}" "${resolve(out, 'index.html')}"`);
const list = execSync(`unzip -l "${zip}"`).toString();
console.log(list);
console.log(`✔ single-file build: ${(html.length / 1024).toFixed(0)} KB index.html, zipped to crazygames-upload/iron-rumble-crazygames.zip`);
