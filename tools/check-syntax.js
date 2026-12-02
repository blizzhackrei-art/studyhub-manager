#!/usr/bin/env node
/**
 * Parse every inline <script> block in index.html without executing it.
 * Catches syntax errors introduced by edits to the single-file app.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const file = process.argv[2] || path.join(__dirname, '..', 'index.html');
const html = fs.readFileSync(file, 'utf8');

const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
let m, i = 0, ok = true;
while ((m = re.exec(html))) {
  i++;
  const code = m[1];
  try {
    new vm.Script(code, { filename: `inline-${i}.js` });
    console.log(`inline script #${i}: OK (${code.split('\n').length} lines)`);
  } catch (e) {
    ok = false;
    console.log(`inline script #${i}: SYNTAX ERROR -> ${e.message}`);
    const line = (e.stack || '').split('\n')[0];
    console.log('  ' + line);
  }
}

console.log(`\nBlocks: ${i} | all parse: ${ok}`);
process.exit(ok ? 0 : 1);
