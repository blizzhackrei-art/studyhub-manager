#!/usr/bin/env node
/**
 * Copy the canonical web app into each native shell.
 *
 *   root index.html / sw.js / manifest.json / native-bridge.js / icons/
 *        → platform/windows/renderer/
 *        → platform/android/www/
 *
 * The root copy stays untouched so the PWA keeps working exactly as before.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const FILES = ['index.html', 'sw.js', 'manifest.json', 'native-bridge.js'];
const DIRS = ['icons'];

const TARGETS = [
  path.join(ROOT, 'platform', 'windows', 'renderer'),
  path.join(ROOT, 'platform', 'android', 'www'),
];

function copyFile(src, destDir) {
  const dest = path.join(destDir, path.basename(src));
  fs.copyFileSync(src, dest);
  console.log('  copied', path.relative(ROOT, src), '→', path.relative(ROOT, dest));
}

function copyDir(src, destDir) {
  const name = path.basename(src);
  const out = path.join(destDir, name);
  fs.mkdirSync(out, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(out, entry.name);
    if (entry.isDirectory()) copyDir(s, out);
    else fs.copyFileSync(s, d);
  }
  console.log('  copied', path.relative(ROOT, src) + '/', '→', path.relative(ROOT, out) + '/');
}

for (const target of TARGETS) {
  console.log('\n→ ' + path.relative(ROOT, target));
  fs.mkdirSync(target, { recursive: true });
  for (const f of FILES) copyFile(path.join(ROOT, f), target);
  for (const d of DIRS) {
    const src = path.join(ROOT, d);
    if (fs.existsSync(src)) copyDir(src, target);
  }
}

console.log('\nDone. Web assets synced into both shells.');
