#!/usr/bin/env node
/**
 * Tiny static server for the PWA — no Python, no dependencies.
 *
 *   node tools/serve.js            → http://localhost:8000
 *   node tools/serve.js 8080       → http://localhost:8080
 *   PORT=8080 node tools/serve.js  → same
 *
 * Serves the repo root so index.html, sw.js, manifest.json, icons/ and
 * native-bridge.js all resolve with the same relative paths as on GitHub Pages.
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.argv[2] || process.env.PORT || 8000);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const file = path.resolve(ROOT, rel);

  if (!file.startsWith(ROOT)) { res.writeHead(403); res.end('Forbidden'); return; }

  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found: ' + rel); return; }
    res.writeHead(200, {
      // No caching in dev so a reload always shows the latest file; the service
      // worker handles offline behaviour in production.
      'Cache-Control': 'no-store',
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
    });
    res.end(data);
  });
}).listen(PORT, () => {
  console.log('StudyHub PWA running at http://localhost:' + PORT);
  console.log('Press Ctrl+C to stop.');
});
