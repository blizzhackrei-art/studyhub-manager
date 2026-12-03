# AGENTS.md — StudyHub Manager

StudyHub Manager is an offline-first co-working / study-hub timer, membership and
receipting app. It ships as three targets from **one web codebase**:

| Target | Shell | Entry |
|---|---|---|
| PWA (browser) | — | `index.html` at repo root |
| Windows desktop | Electron | `platform/windows/` (loads a copy of the web app) |
| Android | Capacitor | `platform/android/` (loads a copy of the web app) |

## Ground rules

- **The web app is the single source of truth.** All business logic lives in
  `index.html`. Shells must not fork behaviour; they only add native capabilities
  through `window.NativeBridge` (`native-bridge.js`).
- **Never break the PWA.** `index.html`, `sw.js`, `manifest.json` and `icons/` at
  the repo root are what a browser / GitHub Pages installs. Keep relative paths.
- **Data is offline-first.** Every write goes to `localStorage` (`sh_*` keys)
  first. Firebase Firestore sync is optional and must never block startup.
- **Zero data migration.** Do not rename or restructure `sh_*` keys without a
  migration step; existing shops depend on them.

## Layout

```
index.html            the whole PWA app (CSS + 4 inline script blocks)
native-bridge.js      capability layer: Electron / Capacitor / browser
sw.js                 service worker (offline + updates)
manifest.json         PWA manifest
icons/                PWA icons
win-bridge.js         legacy HTTP→Windows printer bridge (PWA on Windows) - port 8766
ws-bridge.js          LAN WebSocket→TCP 9100 bridge (PWA LAN printing) - port 8765
tools/sync-web.js     copies web assets into the two shells
tools/serve.js        dependency-free static server for the PWA
tools/check-syntax.js parses every inline script block in index.html
tools/smoke-dom.js    headless jsdom test: Electron + Capacitor + browser
platform/windows/     Electron shell + silent/raw printing
platform/android/     Capacitor shell + native-plugin/ (SPP, USB, LAN)
archive/legacy/       moved-out legacy files (db.js, printer.js)
```

## Printing

`printer.js` is inlined in `index.html` as `window.printer` (ESC/POS builders:
`buildReceipt`, `buildEODReport`, `buildWifiSlip`, `buildMemberCard`,
`buildTestPrint`). Print entry points:

- `printerTestPrint()`
- `printSessionReceipt(rec)`
- `printEndOfDayReport()`
- `printMemberCard(id)`
- `_sendWifiSlip(seatName, voucherCode, duration)`

Each calls `_nativePrintJob({ html, bytes })` first. That dispatcher routes to:

| Platform | Path |
|---|---|
| Browser | `dialog` (HTML + `window.print()`) / `webusb` / `webbt` / `lan` |
| Windows app | Electron: silent HTML print to an installed printer, or raw ESC/POS |
| Android app | Capacitor: native BLE / SPP / USB-OTG / LAN TCP plugin |

`native-bridge.js` normalises the host APIs and reports
`window.NativeBridge.host` = `electron` | `capacitor` | `browser`.
In a plain browser every native method is absent and the old transports run
untouched.

The Settings → Printer screen renders `nativePrinterPanelHTML()` above the normal
UI when `NativeBridge.isNative`, and hides the browser-only platform/connection
blocks. Native settings live in the same `sh_printer` record:
`nativePrinterName`, `winPrintMode` (`html` | `raw`), `nativeTransport`
(`auto` | `ble` | `spp` | `usb` | `lan`), `nativeDeviceId`,
`nativePrinterIp`, `nativePrinterPort`.

Android routing: BLE goes through `@capacitor-community/bluetooth-le` in
`native-bridge.js`; SPP, USB-OTG and LAN go through the `StudyHubPrinter`
Capacitor plugin (`platform/android/native-plugin/`). Electron IPC:
`printers:list`, `print:html`, `print:raw`, `file:export`, `app:info`,
`app:quit`.

## Storage keys

`sh_seats`, `sh_sessions`, `sh_members`, `sh_member_payments`, `sh_rates`,
`sh_voucher_pools`, `sh_printer`, `sh_users`, `sh_currentUser`,
`sh_paymentTypes`, `sh_seat_types`, `sh_member_plans`, `sh_pending_queue`,
`sh_txn_counter`, `sh_txn_offline`, `sh_device_tag`, `sh_firebase_config`.

`sh_printer` also holds shared shop settings (synced as `config/shared_settings`).
WiFi keys: `voucherEnabled` (missing = ON; `false` = OFF), `wifiSsid`, `wifiPassword`,
`wifiSlipNote`.

Firestore collections: `seats`, `sessions`, `members`, `member_payments`,
`rates`, `voucher_pools`, `config`, `meta`.

## Commands

```bash
# PWA, local
npm run pwa                         # or: python -m http.server 8000
                                    # then open http://localhost:8000

# Copy web assets into both shells
node tools/sync-web.js              # or: npm run sync

# Verify after editing index.html (syntax + headless boot of all 3 hosts)
npm test

# Windows desktop app
cd platform/windows
npm install
npm start                           # dev
npm run dist                        # build installer + portable exe

# Android app
cd platform/android
npm install
npm run sync                        # copy web + cap sync
npm run open                        # open Android Studio
```

## Conventions

- ES2019, no build step for the web app. Keep `index.html` self-contained.
- Classic-script global scope: function declarations hoist within a
  `<script>` block; avoid `let`/`const` TDZ across blocks.
- Escape user content with `mEsc()` / `_escNative()` before injecting HTML.
- Dark theme; CSS variables are defined in the first `<style>` block.
- Money is Philippine peso (`P`), locale `en-PH`.

## Known gotchas

- **Ports:** `ws-bridge.js` listens on `8765` (`WS_PORT`); `win-bridge.js` moved to
  `8766` (`PORT`) so both bridges can run at once.
- **Android WebView has no Web Bluetooth / WebUSB.** Native plugins are required
  for the APK; the browser PWA keeps using the Chrome APIs. Never add Web
  Bluetooth/WebUSB code paths for the Android shell.
- **Silent print in Electron** needs `deviceName` to match exactly what
  `webContents.getPrintersAsync()` returns.
- **localStorage quota (~5 MB)** — `sh_sessions` grows without bound. Plan an
  archive/export before long-running offline installs fill it.
- `archive/legacy/db.js` and `archive/legacy/printer.js` are stale duplicates; the
  live code is inlined in `index.html`. Do not edit them expecting a behaviour
  change.
- `platform/windows/renderer/` and `platform/android/www/` are **generated** by
  `tools/sync-web.js`. Never edit them; edit the repo root and re-sync.
- Run `node tools/check-syntax.js` and `node tools/smoke-dom.js` after touching
  `index.html` — a stray bracket in the giant `el.innerHTML` concatenation breaks
  the whole app silently.
- `platform/android/android/` (the Gradle project) only exists after
  `npx cap add android`; it is gitignored and must not be hand-edited without
  re-syncing the plugin files.
- **Session type = `session.limitMs`.** A number means Time Limited; `null`/missing
  means Open Time. To convert an active session, set `limitMs` to a number or to
  `null` via `_setSessionLimit()`. **Never delete the key:** Firestore writes use
  `{merge:true}`, so a deleted field stays in the cloud and returns on the next
  sync. Always call `AlertEngine.clearSeat(seatId)` after changing it so the
  5-minute and time-up alerts re-arm.
- **WiFi vouchers are optional.** Use `vouchersOn()` and `fixedWifiOn()`, never read
  `printerSettings.voucherEnabled` directly (the settings object is declared late in
  the script, so the helpers guard load order). When OFF, `applyVoucherFeature()` hides
  the Vouchers menu, no code is assigned at session start, and the fixed SSID/password
  print on the receipt and the WiFi slip (`buildWifiSlipHTML(seat, null, dur)`; a `null`
  voucher code means fixed-WiFi mode). Existing voucher pools are never touched by the switch.
- **Lifetime membership.** Plan and member carry `lifetime: true`. Lifetime members keep
  a real far-future `expiresAt` (`LIFETIME_EXPIRES`, year 2099) so sorting and the old
  expiry checks never break, and `memberStatus()` returns `key:'active'` with label
  `Lifetime`. Show dates with `validText(m)` and plan terms with `planTermLabel(p)`.
  Renew is only for non-lifetime members and non-lifetime plans.

## Agent style

`.agents/skills/caveman/` (from `JuliusBrussee/caveman`, Apache-2.0) makes an AI agent
answer in short "caveman" style: fluff dropped, code, commands, paths and errors kept
exact. Trigger: "talk like caveman" or `/caveman`. Stop: "normal mode". Keep commit
messages, client documents and user-facing UI text in normal language. The skill is not
listed in `skills-lock.json`; run `npx skills add JuliusBrussee/caveman` to register it.

## Planned: SQLite + cloud sync

Not built. Plan, cost comparison and sync design are in `docs/DATABASE-SYNC-PLAN.md`.
Do not start the migration without the owner choosing Firestore or Supabase. Keep the
current `DB` layer calls (`DB.get` / `DB.set`) as the seam so UI code does not change.

## Member card and RFID

- Card look lives in shared settings: `cardName` (empty = Shop Name), `cardLogo` (data URL,
  shrunk to 256 px), `cardColor` (hex), `cardBg` (`light`, `dark` or `accent`). Read them with
  `cardDesign()`, get colors with `cardPalette(d)`.
- One layout, two renderers that must stay in step: `memberCardBodyHTML()` (screen preview)
  and `renderMemberCardCanvas()` (PNG). Change one, change the other. `openMemberCardImage()`
  shows the PNG before saving.
- The canvas reads `--font` and `--mono` from `:root` (not `body`, jsdom and some webviews
  return the literal `var(--font)` for computed font-family, which breaks `ctx.font`).
- `member.cardNo` is an optional RFID number (4 to 20 letters/digits, unique). Always save
  it as a string, empty string to clear it (Firestore merge writes keep an old value if the
  field is missing). Match scans with `findMemberByCard()` (ignores spaces, case and leading
  zeros). `findMemberExact()` tries the member ID first, then the card number.
- `genCardNo()` makes a random 32-bit number padded to 10 digits (EM4100 style). It is only a
  number in this system, it does not program a physical card.
