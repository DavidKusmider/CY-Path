// Copies the libraries and the fonts from node_modules to the site, so that a browser never asks another server
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url).pathname;
const site = `${root}web/src/main/resources/static/`;
mkdirSync(`${site}vendor`, { recursive: true });
mkdirSync(`${site}fonts`, { recursive: true });

const { version } = JSON.parse(readFileSync(`${root}node_modules/three/package.json`));
await build({
  entryPoints: [`${root}tools/vendor/three.js`],
  outfile: `${site}vendor/three.js`,
  bundle: true, minify: true, format: 'esm', target: 'es2022', legalComments: 'none',
  banner: { js: `/* three.js ${version}, MIT license, see three.LICENSE.txt. Made by tools/vendor/build.mjs */` },
});
copyFileSync(`${root}node_modules/three/LICENSE`, `${site}vendor/three.LICENSE.txt`);
for (const font of ['unbounded', 'figtree']) {
  const from = `${root}node_modules/@fontsource-variable/${font}`;
  copyFileSync(`${from}/files/${font}-latin-wght-normal.woff2`, `${site}fonts/${font}.woff2`);
  copyFileSync(`${from}/LICENSE`, `${site}fonts/${font}.LICENSE.txt`);
}
