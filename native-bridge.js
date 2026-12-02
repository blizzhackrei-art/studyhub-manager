/**
 * StudyHub Native Bridge
 * ──────────────────────
 * One capability API for every runtime:
 *
 *   browser   → host = 'browser'   (no native API; app keeps Chrome transports)
 *   Electron  → host = 'electron'  (window.studyhub exposed by preload)
 *   Capacitor → host = 'capacitor' (BluetoothLe plugin + StudyHubPrinter plugin)
 *
 * The app checks `window.NativeBridge.isNative` to decide whether to route a
 * print job through the shell. In a browser every method is a no-op / throws a
 * descriptive error, so the existing WebUSB / Web Bluetooth / LAN / dialog code
 * continues to run unchanged.
 *
 * Android transport strategy
 *   ble  → @capacitor-community/bluetooth-le (maintained, handles GATT)
 *   spp  → native StudyHubPrinter plugin (BluetoothSocket, Classic SPP)
 *   usb  → native StudyHubPrinter plugin (UsbManager bulk-out)
 *   lan  → native StudyHubPrinter plugin (TCP socket)
 *
 * Load order: include this file BEFORE the inlined printer engine.
 */
(function () {
  'use strict';

  function detectHost() {
    if (typeof window === 'undefined') return 'browser';
    if (window.studyhub && window.studyhub.platform === 'electron') return 'electron';
    if (window.Capacitor) {
      try {
        if (typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform()) return 'capacitor';
        if (typeof window.Capacitor.getPlatform === 'function' && window.Capacitor.getPlatform() !== 'web') return 'capacitor';
      } catch (_) { /* ignore */ }
    }
    return 'browser';
  }

  const host = detectHost();

  const capabilities = {
    print: host !== 'browser',
    silentHtml: host === 'electron',
    raw: host !== 'browser',
    listPrinters: host === 'electron',
    scanDevices: host === 'capacitor',
    bluetoothLe: host === 'capacitor',
    exportFile: host !== 'browser',
  };

  function bytesToBase64(bytes) {
    const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < arr.length; i += chunk) {
      binary += String.fromCharCode.apply(null, arr.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  function printerPlugin() {
    return window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.StudyHubPrinter;
  }

  function blePlugin() {
    return window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.BluetoothLe;
  }

  async function bleReady() {
    const p = blePlugin();
    if (!p) throw new Error('Bluetooth LE plugin not installed');
    await p.initialize({ androidNeverForLocation: true }).catch(() => {});
    return p;
  }

  async function bleConnect(deviceId) {
    const p = await bleReady();
    if (!deviceId) throw new Error('No Bluetooth device selected');
    try {
      const st = await p.getConnectedDevices();
      if (st && (st.devices || []).some((d) => d.deviceId === deviceId)) return;
    } catch (_) { /* fall through */ }
    await p.connect({ deviceId });
  }

  async function bleWrite(bytes, deviceId) {
    const p = await bleReady();
    const res = await p.getServices({ deviceId });
    const services = Array.isArray(res) ? res : (res.services || []);
    let target = null;
    for (const s of services) {
      for (const c of (s.characteristics || [])) {
        const props = c.properties || {};
        if (props.writeWithoutResponse || props.write) {
          target = { service: s.uuid, characteristic: c.uuid, without: !!props.writeWithoutResponse };
          break;
        }
      }
      if (target) break;
    }
    if (!target) throw new Error('No writable characteristic found on this Bluetooth printer');

    const CHUNK = 180;   // safe across common MTUs; bluetooth-le re-fragments if needed
    for (let i = 0; i < bytes.length; i += CHUNK) {
      const args = {
        deviceId,
        service: target.service,
        characteristic: target.characteristic,
        value: bytesToBase64(bytes.subarray(i, i + CHUNK)),
      };
      if (target.without) await p.writeWithoutResponse(args);
      else await p.write(args);
      await wait(20);
    }
  }

  async function bleScan(ms) {
    const p = await bleReady();
    const found = new Map();
    const listener = await p.addListener('onScanResult', (r) => {
      if (!r || !r.device) return;
      const id = r.device.deviceId;
      found.set(id, {
        name: r.device.name || r.localName || id,
        address: id,
        kind: 'ble',
      });
    });
    await p.requestLEScan({ allowDuplicates: false, scanMode: 2 });
    await wait(Math.min(ms || 5000, 15000));
    await p.stopLEScan().catch(() => {});
    try { listener.remove(); } catch (_) {}
    return [...found.values()];
  }

  const api = {
    host,
    isNative: host !== 'browser',
    capabilities,
    _activeTransport: null,
    _connected: false,

    /** Electron: installed Windows printers. Capacitor: saved devices. */
    async listPrinters() {
      if (host === 'electron') return window.studyhub.listPrinters();
      if (host === 'capacitor') {
        const p = printerPlugin();
        if (p && p.listDevices) {
          const res = await p.listDevices({ transport: 'auto' });
          return res.devices || [];
        }
      }
      return [];
    },

    /** Capacitor: discover BLE / SPP / USB devices. */
    async scan(options) {
      if (host !== 'capacitor') return [];
      const o = options || {};
      const t = o.transport || 'auto';
      if (t === 'ble') return bleScan(o.timeoutMs);
      if (t === 'auto') {
        let ble = [];
        try { ble = await bleScan(3000); } catch (_) { /* BLE optional */ }
        const p = printerPlugin();
        let wired = [];
        if (p && p.scanDevices) {
          try { wired = (await p.scanDevices({ transport: 'auto' })).devices || []; } catch (_) {}
        }
        const seen = new Set(ble.map((d) => d.address));
        return ble.concat(wired.filter((d) => !seen.has(d.address)));
      }
      const p = printerPlugin();
      if (!p) throw new Error('StudyHubPrinter plugin not installed');
      return (await p.scanDevices({ transport: t })).devices || [];
    },

    /** Capacitor: open the transport. Electron: printers are always available. */
    async connect(options) {
      if (host !== 'capacitor') return true;
      const o = options || {};
      const t = o.transport || 'auto';
      if (t === 'ble') {
        await bleConnect(o.deviceId);
        api._activeTransport = 'ble';
        api._connected = true;
        return true;
      }
      const p = printerPlugin();
      if (!p) {
        if (o.deviceId) { await bleConnect(o.deviceId); api._activeTransport = 'ble'; api._connected = true; return true; }
        throw new Error('StudyHubPrinter plugin not installed');
      }
      await p.connect(o);
      api._activeTransport = t === 'auto' ? 'auto' : t;
      api._connected = true;
      return true;
    },

    async disconnect() {
      if (host !== 'capacitor') return;
      api._activeTransport = null;
      api._connected = false;
      const p = printerPlugin();
      if (p && p.disconnect) await p.disconnect().catch(() => {});
      const b = blePlugin();
      if (b && b.disconnect) await b.disconnect().catch(() => {});
    },

    /** Electron: silent HTML print to an installed Windows printer. */
    async printHtml(html, opts) {
      if (host !== 'electron') throw new Error('HTML printing is only available in the Windows app');
      return window.studyhub.printHtml(html, opts || {});
    },

    /** Send raw ESC/POS bytes. Electron → Windows driver/port. Capacitor → BLE or native plugin. */
    async printRaw(bytes, opts) {
      const o = opts || {};
      const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);

      if (host === 'electron') {
        return window.studyhub.printRaw(bytesToBase64(arr), o);
      }

      if (host === 'capacitor') {
        const chosen = api._activeTransport || o.transport || 'auto';
        const p = printerPlugin();

        if (chosen === 'ble') { await bleConnect(o.deviceId); await bleWrite(arr, o.deviceId); return; }
        if (chosen === 'auto' && !p) { await bleWrite(arr, o.deviceId); return; }
        if (!p) throw new Error('StudyHubPrinter plugin not installed');

        // The native plugin keeps the socket open; open it on first use so a
        // print works even if the user never pressed Connect.
        if (!api._connected) {
          await p.connect({
            transport: chosen === 'auto' ? (o.transport || 'auto') : chosen,
            deviceId: o.deviceId || '',
            ip: o.ip || '',
            port: o.port || 9100,
          });
          api._connected = true;
          api._activeTransport = chosen;
        }

        try {
          return await p.write({
            data: bytesToBase64(arr),
            transport: chosen === 'auto' ? (o.transport || 'auto') : chosen,
            deviceId: o.deviceId || '',
            ip: o.ip || '',
            port: o.port || 9100,
          });
        } catch (e) {
          api._connected = false;   // force a reconnect on the next job
          throw e;
        }
      }

      throw new Error('Raw printing is not available in this browser');
    },

    /** Save a file (backup, CSV, image). Electron save dialog / Capacitor FS. */
    async exportFile(filename, data, mime) {
      if (host === 'electron') return window.studyhub.exportFile(filename, data, mime);
      if (host === 'capacitor') {
        const p = printerPlugin();
        if (p && p.exportFile) return p.exportFile({ filename, data, mime });

        // Fallback before the native plugin exists: Capacitor Filesystem.
        const FS = window.Capacitor.Plugins.Filesystem;
        if (FS && typeof data === 'string') {
          const res = await FS.writeFile({
            path: filename,
            data,
            directory: 'DOCUMENTS',
            encoding: 'utf8',
            recursive: true,
          });
          return { path: res.uri };
        }
      }
      const blob = data instanceof Blob ? data : new Blob([data], { type: mime || 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    },
  };

  window.NativeBridge = api;
  if (host !== 'browser') console.log('[NativeBridge] host =', host);
})();
