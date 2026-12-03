# StudyHub Manager - Test and Run Guide

## Files
| File | Purpose |
|---|---|
| index.html | The whole web app (PWA / shared core) |
| native-bridge.js | Native capability layer (Electron / Capacitor) |
| sw.js | Offline mode + updates |
| manifest.json | Install as app |
| icons/ | App icons (placeholders - replace with your logo) |
| firestore.rules | Database security rules |
| platform/windows/ | Windows desktop app (Electron) |
| platform/android/ | Android app (Capacitor) |
| tools/sync-web.js | Copies web assets into both apps |
| tools/serve.js | Tiny static server for the PWA (`npm run pwa`) |
| tools/check-syntax.js | Parses every inline script block |
| tools/smoke-dom.js | Headless boot test for Electron / Android / browser |
| AGENTS.md | Architecture notes for developers/AI agents |
| docs/DATABASE-SYNC-PLAN.md | Plan (not built): SQLite local + Firestore or Supabase sync, pros/cons, cost |
| .agents/skills/ | Helper skills for AI coding agents (not used by the app). Includes `caveman` (short-reply style) |

## Three ways to run it

All three use the same code. Data (`localStorage`, `sh_*` keys) is identical, so
a Backup file moves between them.

| Target | Best for | Printing |
|---|---|---|
| **PWA (browser)** | phones/tablets, no install | WebUSB, Web Bluetooth, LAN bridge, print dialog |
| **Windows app** | shop counter PC | silent print to any installed printer, or raw ESC/POS — no bridge |
| **Android app** | shop phone/tablet, offline | native Bluetooth (BLE + SPP), USB OTG, LAN TCP |

Quick start:

```bash
# PWA (no Python needed)
npm run pwa                         # open http://localhost:8000
#   or: python -m http.server 8000

# Windows app
cd platform/windows && npm install && npm start

# Copy web changes into the native apps
node tools/sync-web.js

# Check the single-file app after edits
npm test                            # syntax + headless boot (Electron/Android/browser)
```

Legacy LAN printing bridges (PWA on a shop PC):

```bash
npm run bridge:win                  # HTTP → Windows printer, port 8766
npm run bridge:ws                   # WebSocket → TCP 9100, port 8765
```

See `platform/windows/README.md` and `platform/android/README.md` for build and
printer setup. Firebase sync is still optional — the apps work fully offline.

---
## PART A - Test on your PC (10 min, no hosting needed)

1. Install Python from python.org (tick "Add to PATH"). Skip if installed.
2. Open the `studyhub` folder. Click the address bar, type `cmd`, press Enter.
3. Run: `python -m http.server 8000`
4. Open Chrome. Go to `http://localhost:8000`
5. The app shows **Shop sign-in**. Click **Continue offline (local only)**.
6. Run the checklist:

| # | Do this | Expect |
|---|---|---|
| 1 | Pick **Admin**, enter `1234` | Login works. "Change PIN" box opens |
| 2 | Set new PIN, e.g. `4821` | "PIN updated" toast |
| 3 | Sign out, log in with `4821` | Works. Old `1234` fails |
| 4 | Enter wrong PIN 5 times | "Locked 30s" message |
| 5 | Tap green seat > Start Session > name > Start | Seat turns blue, timer runs |
| 6 | Start a **Timed** session (1 min) | Voice alert near end. "TIME UP" at 0 |
| 7 | Tap blue seat > End & Checkout > Confirm > Cash > Pay Now | Receipt screen opens |
| 8 | Check receipt number | Format `20261127-XX-001` (offline) |
| 9 | Press F12 > Network > tick **Offline** > reload | App still loads |
| 10 | Open every Settings tile | No errors |

Stop the server with Ctrl+C.

---
## PART B - Go live (Firebase + GitHub). Follow the ORDER.

**B1. Firebase shop account**
1. Open console.firebase.google.com > your project.
2. Build > Authentication > Get started > Sign-in method > **Email/Password** > Enable > Save.
3. Authentication > Users > **Add user**. Use a shop email + strong password. Write it down.

**B2. Upload to GitHub**
1. Open your repository on github.com.
2. Add file > Upload files. Drag in: `index.html`, `sw.js`, `manifest.json`, and the `icons` folder.
3. Commit changes. Wait 1-2 minutes.
4. No manifest/sw path editing needed. They work in any folder.

**B3. Sign in each device (once per device)**
1. Open the app URL. Open it a **second time** (first open downloads the update).
2. Enter shop email + password > Sign in. Top bar shows "Synced".

**B4. Lock the database (do LAST)**
1. Firebase > Firestore Database > **Rules**.
2. Open `firestore.rules`. Replace `shop@yourdomain.com` with your exact shop email.
3. Paste all into the Rules box > **Publish**.
4. Never publish before every device is signed in. Unsigned devices lose sync.

---
## PART C - Test multi-device sync (2 devices, e.g. PC + phone)

| # | Do this | Expect |
|---|---|---|
| 1 | Device A: start a session on Desk 01 | Device B shows Desk 01 blue in seconds |
| 2 | Device B: end and pay it | Receipt `20261127-0001`. A shows seat green |
| 3 | Device A: pay another | Number `-0002` (no duplicates) |
| 4 | Admin: add a seat or change a rate | Appears on the other device |
| 5 | Admin: delete a seat | Gone on both. Does not return |
| 6 | Turn B WiFi off. Pay a session | Receipt `...-XX-001`. WiFi on: syncs alone |
| 7 | Admin on A: add a staff user | Staff shows on login screen of B |

## PART D - Test Android Bluetooth printing
Needs the live HTTPS URL (not localhost). Use Chrome on Android.
1. Pair printer in Android Settings > Bluetooth (PIN 0000 or 1234).
2. Chrome menu > Add to Home Screen.
3. Settings > Printer > Android > Bluetooth > **Connect Printer** > pick printer.
4. Tap **Test**. A page prints.
5. Finish a session with a WiFi voucher. Tap **Receipt**, then **WiFi Slip**. Both print direct, no dialog.
6. Sessions tab > **Reprint** and **WiFi** also print direct.

---
## PART E - Test memberships (new)
Default plans are samples: Monthly P500 / 10% off, Quarterly P1,300 / 15%, Yearly P4,500 / 20%. Admin edits them: Members > Plans.

| # | Do this | Expect |
|---|---|---|
| 1 | Settings > **Members** tile > **+ Member** | Register form opens |
| 2 | Name, phone, plan Monthly, payment Cash > Register | Card with QR + ID like `SH-4F7K2Q` |
| 3 | Tap **Print Card** | Android Bluetooth: prints direct (QR image, about 4-5 sec). Windows: print dialog |
| 4 | Scan the printed QR with a phone camera | Shows `SHM:SH-4F7K2Q` |
| 5 | Dashboard > green seat > Start Session > **Member** box: type or scan ID | Name auto-fills. Green box "10% off" |
| 6 | End & Checkout | Discount 10% already filled in |
| 7 | Members > Edit > set Valid Until to yesterday | Status Expired |
| 8 | Start a session with that member | "Expired - Renew now". No discount |
| 9 | Tap **Renew** > Confirm | New expiry. Active members extend from their current expiry |
| 10 | Reports > Today | "Membership Sales" card. Revenue says "incl. P... members" |
| 11 | Second device | Member appears within seconds |

- USB QR scanner: tap the Member box, scan. It types the code and presses Enter by itself.
- If the card QR prints as garbage text: Settings > Printer > **Member Card QR** > Image.
- Dashboard shows an orange alert when memberships expire within 7 days.
- Only Admin can edit, suspend, or delete members and plans. Staff can register and renew.
- Camera scanning for time-in/time-out comes in Step 4.
- **Lifetime plan:** Members > **Plans** > Add Plan > tick **Lifetime Membership**. Days Valid greys out. Lifetime members show a green **Lifetime** badge, never expire, get no Renew button, and still get the plan discount. Renewal is only for members on a days plan (the renew list hides Lifetime plans).

## PART G - Test Convert Session Type (new)
Seat > occupied seat > **Convert to Time Limited** (Open sessions) or **Convert to Open Time** (Time Limited sessions). Admin and Staff can both use it.

| # | Do this | Expect |
|---|---|---|
| 1 | Start an **Open** session. Wait 2 min. Tap the seat | Button **Convert to Time Limited** shows |
| 2 | Convert. Set total 0h 1m | Red warning: limit must be longer than time used. Cannot convert |
| 3 | Set total 1h 0m > Convert | Seat tile shows countdown (about 58 min left) and the hourglass badge |
| 4 | Tap the seat | Button changes to **Convert to Open Time** |
| 5 | Let a Timed session pass TIME UP. Tap seat > **Convert to Open Time** | Warning "overtime will now be billed". Bill After Convert is higher than Bill Now |
| 6 | Confirm | Seat tile counts up again. No more TIME UP alert |
| 7 | Convert a Timed session near its limit to another limit | 5-min warning and TIME UP voice/beep fire again for the new limit |
| 8 | Second device | Seat shows the new session type within seconds |

- The new limit is counted from the **session start**, not from now (used 40 min + limit 1h = 20 min left).
- The WiFi voucher is not changed. Its real duration is set in the hotspot/router, not in this app.

## PART H - Test WiFi on/off, Clear All, Lifetime (new)
| # | Do this | Expect |
|---|---|---|
| 1 | Members > Plans > Add Plan > tick **Lifetime Membership** | Days Valid disabled. Save: plan list says `Lifetime` |
| 2 | Register a member on that plan | Badge **Lifetime**. Card says `Valid Lifetime`. No Renew button |
| 3 | Register a member on Monthly. Tap **Renew** | Works. Lifetime plan is not in the list |
| 4 | Vouchers tab > a pool with used + in-use vouchers > **Clear Used** | Only used ones removed |
| 5 | Same pool > **Clear All** > OK | Every voucher removed, including In Use. Warning shows how many are In Use |
| 6 | Settings > **WiFi Settings** > switch **Use WiFi Vouchers** OFF | Vouchers menu and Settings tile disappear |
| 7 | Same screen: set SSID `ShopNet`, Password `abc12345` > Save | Saved. Works on every device |
| 8 | Start a session | No voucher box. No voucher assigned |
| 9 | Pay > Receipt screen > **🖨 Receipt** | WiFi Network + Password printed at the bottom |
| 10 | Receipt screen > **📶 WiFi Slip** (also Sessions > **📶 WiFi**) | Slip shows SSID, Password and how to connect, no code |
| 11 | Switch vouchers back ON | Vouchers menu returns. Codes assigned again. Pools untouched |

- Default is ON, so existing shops behave as before until Admin switches it off.
- Old sessions that already have a voucher code still reprint their code slip.
- The WiFi password is stored in the shared settings, so it syncs to all devices.

## PART I - Test Member Card design, image preview, RFID card numbers (new)
| # | Do this | Expect |
|---|---|---|
| 1 | Settings > **Member Card** (or Members > **🎨 Card**) | Designer opens with a live preview |
| 2 | Type a Business Name. Pick a logo file. Pick an accent color. Choose Light / Dark / Accent | Preview changes at once. **Save Design** keeps it, **Reset to Default** undoes it |
| 3 | Open any member > **🖼 Image** | Image preview shows first. Same look as the card on screen |
| 4 | In the preview tap **💾 Save Image** | PNG file downloads. **← Back to Card** returns |
| 5 | Register Member > **🎲 Generate** next to RFID Card No. | Random 10-digit number fills the box |
| 6 | Register. Open the card | Card shows `CARD NO.` under the member ID |
| 7 | Register a second member with the same number | Alert: already used by (name) |
| 8 | Start Session > click Member box > scan the RFID card with a USB reader | Member is picked, same as scanning the QR |
| 9 | Members > Edit > clear the card box > Save | Card number is removed |
| 10 | Another device after sync | Same business name, logo and colors |

- Generated numbers are 10 digits, like the printed number of a 125kHz EM4100 card.
  They are only numbers in the system. A generated number does not write anything onto
  a physical card. To use a real card, scan it into the box instead.
- USB RFID readers act like a keyboard: they type the number and press Enter. Leading
  zeros are ignored when matching, so `0012345678` and `12345678` find the same member.
- The logo is shrunk to 256 px and saved in the shared settings, so it syncs to all devices.
- The thermal paper card stays black and white and has no logo. The Windows print dialog
  card shows the logo in gray. The on-screen card and the saved image use your colors.

## PART D2 - Test Windows desktop app printing
Run the installer (`platform/windows/dist/StudyHub-Setup-3.0.0.exe`) or the
portable exe. No Node, no terminal, no bridge.
1. Settings > Printer > **This Windows App**.
2. Pick the installed printer (e.g. `POS58 Printer`) > Save > **Test Print**.
3. A receipt prints without any dialog.
4. Finish a session with a WiFi voucher. Tap **Receipt**, then **WiFi Slip**.
5. If your printer needs native QR/cut commands, switch **Print mode** to
   **Raw ESC/POS** and test again.
6. Unplug the network cable and repeat — printing must still work.

## PART D3 - Test Android app printing
Install the APK, then:
1. Settings > Printer > **This Android App**.
2. Choose **Bluetooth (Classic / SPP)**, tap **Scan**, pick the printer, Save.
3. **Test Print**. Repeat for **USB OTG** and **Network / LAN**.
4. Put the phone in airplane mode (Bluetooth/USB still on) and repeat — the app
   must print and still load data.

## PART F - Cloud read limit (new)
The app live-syncs only the last 31 days of sessions. This keeps Firebase reads flat all year.
Older sessions: Sessions tab or Reports > All > tap **Load older**. It loads once, on demand.

## Troubleshooting
- **"Wrong email or password"**: recheck B1 step 3. Email must be exact.
- **"Email/Password sign-in is not enabled"**: redo B1 step 2.
- **Top bar "Access denied"**: sign in on that device. Check the rules email matches.
- **App looks old after update**: close and reopen twice, or clear site data.
- **Members missing on a device**: check the top bar says Synced. Sign in with the shop account.
- **Forgot Admin PIN**: Firebase Console > Firestore > `config` > `users` document > delete it. Reload the app. Defaults return (Admin 1234).
- **Printer will not connect**: pair in Android first. Power-cycle printer. Close other printer apps.
- **Windows app does not print**: Settings > Printer > This Windows App > pick the exact printer name the app lists > Save > Test Print. For raw mode, the printer must be installed and online.
- **Android app prints but the browser cannot**: expected — the APK uses native Bluetooth/USB, the browser uses Chrome's Web Bluetooth/WebUSB.
- **Both LAN bridges at once**: `ws-bridge.js` uses port `8765`, `win-bridge.js` uses `8766`. Set `WS_PORT` / `PORT` to override.
- **PWA shows an old version after a native rebuild**: hard-reload once; the service worker is versioned (`studyhub-v6`).
- Make a backup first: Settings > Backup & Restore.
