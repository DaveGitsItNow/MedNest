import { readFileSync, mkdirSync, writeFileSync, appendFileSync } from 'node:fs';

export const env = Object.fromEntries(
  readFileSync(new URL('../config/public.env', import.meta.url), 'utf8')
    .split('\n')
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
);
export const SITE = process.env.SITE_URL || 'https://davegitsitnow.github.io/MedNest';
export const OUT = new URL('../e2e-output/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const lines = [];
export function log(msg) {
  const line = `${new Date().toISOString().slice(11, 19)}Z  ${msg}`;
  console.log(line);
  lines.push(line);
}
export function result(name, ok, detail = '') {
  log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
  results.push({ name, ok, detail });
}
export const results = [];
export function save(file) {
  writeFileSync(`${OUT}${file}.json`, JSON.stringify({ results, log: lines }, null, 2));
  const md = [`### ${file}`, '', '| Check | Result | Detail |', '| --- | --- | --- |',
    ...results.map((r) => `| ${r.name} | ${r.ok ? 'PASS' : '**FAIL**'} | ${String(r.detail).replace(/\|/g, '/')} |`), ''].join('\n');
  writeFileSync(`${OUT}${file}.md`, md);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n');
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export function zoned(tz, at = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(at).map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}
export const hhmm = (min) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}:00`;
export const clock = (min) => {
  const h = Math.floor(min / 60) % 24, m = min % 60;
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
export const runTag = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
