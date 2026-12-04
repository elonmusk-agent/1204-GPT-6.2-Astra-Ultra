import { build } from 'esbuild-wasm';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
const result = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  minify: true,
  write: false,
  legalComments: 'inline',
});
let css = await readFile('src/style.css', 'utf8');
const fonts = [
  ['Instrument Serif', 'serif', 'normal', 400],
  ['Instrument Serif', 'serif-italic', 'italic', 400],
  ['DM Sans', 'sans', 'normal', '400 800'],
];
for (const [family, id, style, weight] of fonts) {
  const bytes = await readFile('assets/' + id + '.woff2');
  css =
    `@font-face{font-family:"${family}";font-style:${style};font-weight:${weight};font-display:swap;src:url(data:font/woff2;base64,${bytes.toString('base64')}) format("woff2")}\n` +
    css;
}
const template = await readFile('index.template.html', 'utf8');
const app = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const notices = await Promise.all(
  ['node_modules/three/LICENSE', 'assets/DMSans-OFL.txt', 'assets/InstrumentSerif-OFL.txt'].map((path) =>
    readFile(path, 'utf8'),
  ),
);
const licensedTemplate = template.replace(
  '</body>',
  () =>
    '<script type="text/plain" id="third-party-licenses">' + notices.join('\n\n') + '</script>\n</body>',
);
const html = licensedTemplate.replace('/*__STYLE__*/', () => css).replace('/*__APP__*/', () => app);
await mkdir('dist', { recursive: true });
await writeFile('dist/index.html', html);
console.log('Built standalone HTML (' + (Buffer.byteLength(html) / 1024).toFixed(0) + ' KiB)');
