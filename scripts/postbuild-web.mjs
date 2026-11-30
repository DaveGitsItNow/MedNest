// Finishes the static web build for hosting on GitHub Pages (or any static host):
// adds the app manifest and iPhone home-screen tags, and a 404.html so deep links work.
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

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
  background_color: '#F3F6FC',
  theme_color: '#163FA0',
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
  '<meta name="theme-color" content="#163FA0">',
  '<meta name="robots" content="noindex">',
  `<meta name="mednest-commit" content="${commit}">`,
].join('\n    ');

let html = readFileSync(indexPath, 'utf8');
if (!html.includes('manifest.webmanifest')) html = html.replace('</head>', `    ${tags}\n  </head>`);
html = html.replace(/<title>[^<]*<\/title>/, '<title>MedNest</title>');
writeFileSync(indexPath, html);
copyFileSync(indexPath, `${dist}/404.html`);
writeFileSync(`${dist}/.nojekyll`, '');
writeFileSync(`${dist}/version.json`, JSON.stringify({ commit, builtAt: new Date().toISOString() }));
console.log('Web build finished for base', base || '/');
