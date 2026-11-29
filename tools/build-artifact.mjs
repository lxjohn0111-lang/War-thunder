// Builds a self-contained web page of the game for hosting as a Claude artifact
// (or any static host that forbids third-party scripts except public CDNs):
//   node tools/build-artifact.mjs <outDir>
// - three.js is imported from jsDelivr instead of being bundled
// - CSS is inlined, fonts come from Google Fonts
// - the CrazyGames SDK tag is dropped (the game runs in standalone mode)
import { build } from 'esbuild';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(process.argv[2] || resolve(root, 'dist-artifact'));
const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';
rmSync(out, { recursive: true, force: true });
mkdirSync(resolve(out, 'js'), { recursive: true });

await build({
  entryPoints: [resolve(root, 'js/main.js')],
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2020',
  outfile: resolve(out, 'js/game.js'),
  legalComments: 'none',
  logLevel: 'info',
  plugins: [{ name: 'three-cdn', setup(b) { b.onResolve({ filter: /^three$/ }, () => ({ path: THREE_URL, external: true })); } }],
});

const css = readFileSync(resolve(root, 'css/style.css'), 'utf8').replace(/@font-face\s*{[^}]*}\s*/g, '');
const html = readFileSync(resolve(root, 'index.html'), 'utf8');
const body = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'))
  .replace('<script type="module" src="js/main.js"></script>', '<script type="module" src="js/game.js"></script>');

const page = `<title>Iron Rumble</title>
<meta name="description" content="Cartoon tank battles with real armour, crews and modules.">
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Lilita+One&family=Nunito:wght@700;900&display=swap" rel="stylesheet">
<style>
/* VOICE occasion: a game that opens mid-battle
   IDEA a toy-box tank war: chunky cartoon armour fighting with real armour maths
   PICTURE the live 3D battlefield itself, full screen, with the HUD over it
   COLOUR ink #1b1820 outlines, panel navy, gold #ffd34d accent, team blue and red
   TYPE Lilita One for display, Nunito for text
   LAYOUT full-screen canvas on laptop and phone; HUD corners shrink for touch */
html,body{height:100%;background:#0e141c;color:#f7f1e3}
#game{cursor:crosshair}
${css}
</style>
${body.trim()}
`;
writeFileSync(resolve(out, 'index.html'), page);
console.log(`✔ artifact page written to ${out}`);
