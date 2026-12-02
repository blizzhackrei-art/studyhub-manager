#!/usr/bin/env node
/**
 * Headless smoke test for index.html.
 *
 * Loads the single-file app in jsdom three times:
 *   1. simulated Electron host  → native panel + silent print route
 *   2. simulated Capacitor host → Android panel + native plugin write
 *   3. plain browser            → PWA path unchanged
 *
 * Usage:  npm test        (from the repo root; jsdom is a devDependency)
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const ORIGIN = 'http://localhost:8000';
const BRIDGE = fs.readFileSync(path.join(ROOT, 'native-bridge.js'), 'utf8');
// jsdom 29 removed ResourceLoader; inline the only local external script and
// let every other remote resource (fonts, Firebase) stay unfetched.
const HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
  .replace('<script src="native-bridge.js"></script>', '<script>\n' + BRIDGE + '\n</script>');

function stubs(window, mode) {
  window.matchMedia = window.matchMedia || (() => ({
    matches: false, media: '', addListener() {}, removeListener() {},
    addEventListener() {}, removeEventListener() {}, dispatchEvent() { return false; },
  }));
  window.scrollTo = () => {};
  window.prompt = () => null;
  const alerts = [];
  window.alert = (m) => alerts.push(String(m));
  window.confirm = () => true;
  window.__alerts = alerts;
  window.__printCalls = [];
  window.__errors = [];

  if (mode === 'electron') {
    window.studyhub = {
      platform: 'electron',
      version: '3.0.0',
      listPrinters: async () => ([
        { name: 'POS58 Printer', displayName: 'POS58 Printer', isDefault: true },
        { name: 'Microsoft Print to PDF', displayName: 'Microsoft Print to PDF', isDefault: false },
      ]),
      printHtml: async (html, opts) => { window.__printCalls.push({ kind: 'html', opts, bytes: (html || '').length }); return true; },
      printRaw: async (b64, opts) => { window.__printCalls.push({ kind: 'raw', opts, bytes: b64.length }); return true; },
      exportFile: async () => ({ saved: false }),
      appInfo: async () => ({ platform: 'electron' }),
      quit: async () => {},
    };
  }

  if (mode === 'capacitor') {
    window.__connects = [];
    window.Capacitor = {
      isNativePlatform: () => true,
      getPlatform: () => 'android',
      Plugins: {
        StudyHubPrinter: {
          scanDevices: async () => ({
            devices: [{ name: 'POS58-1234', address: 'AA:BB:CC:DD:EE:FF', kind: 'spp' }],
          }),
          listDevices: async () => ({ devices: [] }),
          connect: async (o) => { window.__connects.push(o); },
          disconnect: async () => {},
          write: async (o) => { window.__printCalls.push({ kind: 'native', transport: o.transport, bytes: o.data.length }); },
          exportFile: async () => ({ path: '/Documents/backup.json' }),
        },
        BluetoothLe: {
          initialize: async () => {},
          getConnectedDevices: async () => ({ devices: [] }),
          connect: async () => {},
          disconnect: async () => {},
          getServices: async () => ([]),
          requestLEScan: async () => {},
          stopLEScan: async () => {},
          addListener: async () => ({ remove() {} }),
        },
        Filesystem: { writeFile: async (o) => ({ uri: 'file:///Documents/' + o.path }) },
        App: {
          addListener: async (event, fn) => { window.__backHandler = event === 'backButton' ? fn : window.__backHandler; return { remove() {} }; },
          minimizeApp: async () => { window.__minimized = true; },
        },
      },
    };
  }
}

async function run(mode) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push(e.message));
  vc.on('error', (m) => errors.push(String(m)));

  const dom = new JSDOM(HTML, {
    url: ORIGIN + '/index.html',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(window) { stubs(window, mode); },
  });

  const w = dom.window;
  w.addEventListener('error', (e) => errors.push('window.onerror: ' + (e.message || e.error)));
  w.addEventListener('unhandledrejection', (e) => errors.push('unhandledrejection: ' + (e.reason && e.reason.message || e.reason)));

  await new Promise((resolve) => {
    if (w.document.readyState === 'complete') return resolve();
    w.addEventListener('load', resolve);
    setTimeout(resolve, 4000);
  });
  await new Promise((r) => setTimeout(r, 500));

  const results = [];
  const check = (name, cond, extra) => {
    results.push({ name, ok: !!cond, extra });
  };

  const expectedHost = mode === 'electron' ? 'electron' : mode === 'capacitor' ? 'capacitor' : 'browser';
  check('NativeBridge defined', !!w.NativeBridge);
  check('host = ' + expectedHost, w.NativeBridge && w.NativeBridge.host === expectedHost, w.NativeBridge && w.NativeBridge.host);
  check('_nativePrintJob is a function', typeof w._nativePrintJob === 'function');
  check('printer engine loaded', !!w.printer && typeof w.printer.buildReceipt === 'function');
  check('login screen rendered', (w.document.getElementById('login-screen') || {}).innerHTML !== undefined);

  w.navigate('printer');
  await new Promise((r) => setTimeout(r, 200));
  const printerHTML = (w.document.getElementById('printer-content') || {}).innerHTML || '';
  check('printer screen rendered', printerHTML.includes('Paper Width'));

  const nativePanel = mode === 'electron' ? 'This Windows App' : mode === 'capacitor' ? 'This Android App' : null;
  check('native panel ' + (nativePanel ? 'shown' : 'hidden'),
    nativePanel
      ? printerHTML.includes(nativePanel) && !printerHTML.includes('Your Device / Platform')
      : !printerHTML.includes('This Windows App') && !printerHTML.includes('This Android App') && printerHTML.includes('Your Device / Platform'));

  if (mode === 'electron') {
    const sel = w.document.getElementById('native-printer');
    check('printer list populated from the shell', !!(sel && sel.options.length > 1), sel && sel.options.length);
    if (sel) sel.value = 'POS58 Printer';
  }

  await w.printerTestPrint();
  await new Promise((r) => setTimeout(r, 200));
  if (mode === 'browser') {
    check('browser falls back to dialog/alert', w.__printCalls.length === 0, JSON.stringify(w.__alerts));
  } else {
    check('test print reached the shell', w.__printCalls.length > 0, JSON.stringify(w.__printCalls.slice(0, 1)));
  }

  if (mode === 'electron') {
    const call = w.__printCalls[0] || {};
    check('test print uses the on-screen printer', call.opts && call.opts.printer === 'POS58 Printer', call.opts && call.opts.printer);
  }

  if (mode === 'capacitor') {
    check('android print auto-connected', w.__connects.length > 0, JSON.stringify(w.__connects.slice(0, 1)));
    check('hardware back handler registered', typeof w.__backHandler === 'function');
    // Back on a sub-screen returns to the dashboard instead of exiting.
    w.__backHandler();
    const active = w.document.querySelector('#screen-dashboard');
    check('back returns to dashboard', !!(active && active.classList.contains('active')), active && active.className);
  }

  check('no uncaught errors', errors.length === 0, errors.join(' | '));

  console.log('\n=== ' + mode + ' ===');
  for (const r of results) console.log((r.ok ? '  PASS ' : '  FAIL ') + r.name + (r.extra ? '  [' + String(r.extra).slice(0, 200) + ']' : ''));
  dom.window.close();
  return results.every((r) => r.ok);
}

(async () => {
  const a = await run('electron');
  const b = await run('capacitor');
  const c = await run('browser');
  console.log('\nOverall:', a && b && c ? 'PASS' : 'FAIL');
  process.exit(a && b && c ? 0 : 1);
})();
