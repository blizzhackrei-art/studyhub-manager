# StudyHub Manager - Test and Run Guide

## Files
| File | Purpose |
|---|---|
| index.html | The whole app |
| sw.js | Offline mode + updates |
| manifest.json | Install as app |
| icons/ | App icons (placeholders - replace with your logo) |
| firestore.rules | Database security rules |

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
- Make a backup first: Settings > Backup & Restore.
