// Finishes the static web build for hosting on GitHub Pages (or any static host):
// adds the app manifest and iPhone home-screen tags, and a 404.html so deep links work.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { NAMED_ADDRESSES, namedAddressPage } from './named-address.mjs';

const base = process.env.EXPO_PUBLIC_BASE_URL || '';
const dist = 'dist';
const indexPath = `${dist}/index.html`;
// Which commit this build came from, so tests can confirm they are testing the deployed code.
const commit = process.env.EXPO_PUBLIC_COMMIT || process.env.GITHUB_SHA || 'local';
if (!existsSync(indexPath)) throw new Error('dist/index.html not found; run expo export first');

const manifest = {
  name: 'MedNest',
  short_name: 'MedNest',
  start_url: `${base}/`,
  scope: `${base}/`,
  display: 'standalone',
  background_color: '#F2F2F7',
  theme_color: '#F2F2F7',
  icons: [
    { src: `${base}/icon-192.png`, sizes: '192x192', type: 'image/png' },
    { src: `${base}/icon-512.png`, sizes: '512x512', type: 'image/png' },
  ],
};
writeFileSync(`${dist}/manifest.webmanifest`, JSON.stringify(manifest, null, 2));

const tags = [
  `<link rel="manifest" href="${base}/manifest.webmanifest">`,
  `<link rel="apple-touch-icon" href="${base}/apple-touch-icon.png">`,
  '<meta name="apple-mobile-web-app-capable" content="yes">',
  '<meta name="mobile-web-app-capable" content="yes">',
  '<meta name="apple-mobile-web-app-title" content="MedNest">',
  '<meta name="theme-color" content="#F2F2F7">',
  '<meta name="apple-mobile-web-app-status-bar-style" content="default">',
  '<meta name="robots" content="noindex">',
  `<meta name="mednest-commit" content="${commit}">`,
].join('\n    ');

let html = readFileSync(indexPath, 'utf8');
// Full-screen on iPhone (content under the status bar area is handled by safe-area padding).
html = html.replace(/<meta name="viewport"[^>]*>/, '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">');
if (!html.includes('name="viewport"')) html = html.replace('</head>', '    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n  </head>');
if (!html.includes('manifest.webmanifest')) html = html.replace('</head>', `    ${tags}\n  </head>`);
html = html.replace(/<title>[^<]*<\/title>/, '<title>MedNest</title>');
writeFileSync(indexPath, html);
copyFileSync(indexPath, `${dist}/404.html`);
// Shareable names for the study link, e.g. .../MedNest/Beta_v01.23 (see named-address.mjs).
for (const name of NAMED_ADDRESSES) {
  mkdirSync(`${dist}/${name}`, { recursive: true });
  writeFileSync(`${dist}/${name}/index.html`, namedAddressPage(base));
}
writeFileSync(`${dist}/.nojekyll`, '');
writeFileSync(`${dist}/version.json`, JSON.stringify({ commit, builtAt: new Date().toISOString() }));
console.log('Web build finished for base', base || '/');

// On-device label reader (Tesseract), served with the app so scanning needs no
// third-party CDN and photos never leave the phone. The build fails if a piece is missing.
{
  const { cpSync, existsSync, mkdirSync, readdirSync, statSync } = await import('node:fs');
  const { join } = await import('node:path');
  const out = `${dist}/ocr`;
  mkdirSync(`${out}/core`, { recursive: true });
  mkdirSync(`${out}/lang`, { recursive: true });
  const need = (p) => {
    if (!existsSync(p)) throw new Error(`Label reader file missing: ${p}`);
    return p;
  };
  cpSync(need('node_modules/tesseract.js/dist/tesseract.min.js'), `${out}/tesseract.min.js`);
  cpSync(need('node_modules/tesseract.js/dist/worker.min.js'), `${out}/worker.min.js`);
  const coreDir = ['node_modules/tesseract.js/node_modules/tesseract.js-core', 'node_modules/tesseract.js-core'].find(existsSync);
  if (!coreDir) throw new Error('Label reader core (tesseract.js-core) missing');
  const cores = readdirSync(coreDir).filter((f) => /^tesseract-core.*\.(js|wasm)$/.test(f));
  if (!cores.some((f) => f.endsWith('.wasm'))) throw new Error('Label reader core has no .wasm files');
  for (const f of cores) cpSync(join(coreDir, f), `${out}/core/${f}`);
  const find = (dir) =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? find(p) : f === 'eng.traineddata.gz' ? [p] : [];
    });
  const langs = find(need('node_modules/@tesseract.js-data/eng'));
  const lang = langs.find((p) => p.includes('best_int')) ?? langs[0];
  if (!lang) throw new Error('English OCR data (eng.traineddata.gz) missing');
  cpSync(lang, `${out}/lang/eng.traineddata.gz`);
  console.log(`label reader: ${cores.length} core files, language data from ${lang}`);
}
