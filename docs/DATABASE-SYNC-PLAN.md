# Database + Sync Plan (SQLite local, cloud mirror)

**Status: PLAN ONLY. Not built yet.** The app today uses localStorage (`sh_*` keys)
plus optional Firestore sync. Prices checked December 2026. Prices move, so
re-check before you commit:
- Supabase: https://supabase.com/pricing
- Firestore: https://firebase.google.com/docs/firestore/pricing

## Goal
Offline-first. Every device works with no internet. Data syncs to the cloud
automatically and by a **Sync Now** button. Owner monitors the shop online.

## Where a `.db` file works
| Platform | How |
|---|---|
| Windows app (Electron) | `better-sqlite3`, real `.db` file |
| Android app (Capacitor) | `@capacitor-community/sqlite` |
| Browser PWA | No real `.db` file. SQLite WASM (OPFS) or keep localStorage |

## Design (simple first)
1. SQLite on the device is the source of truth. The app never waits for internet.
2. Every table: `id` (UUID), `updated_at`, `deleted` (soft delete), `device`.
3. `outbox` table: one row per save or delete.
   ```sql
   CREATE TABLE outbox(seq INTEGER PRIMARY KEY AUTOINCREMENT,
     tbl TEXT, row_id TEXT, op TEXT, ts INTEGER);
   ```
4. Sync worker:
   - **Push:** send outbox rows, upsert by `id`. Delete a row from outbox only after the cloud says OK.
   - **Pull:** fetch rows with `updated_at` > `last_pull`. Apply if newer. Save `last_pull`.
5. Auto: on the browser `online` event and every 30 to 60 seconds. Manual: **Sync Now**
   button showing last sync time and pending count.
6. Monitoring page reads the cloud only, with a read-only login.
7. Put the cloud behind one small adapter: `push(rows)` and `pull(since)`. Then
   swapping Firestore for Supabase later changes one file, not the app.

## Conflicts
- Sessions, receipts, payments: append-only after checkout. No conflict.
- Seats, rates, plans, members: last write wins by `updated_at`.
- Receipt numbers: keep the device tag prefix so devices never collide.

## Firestore vs Supabase (after SQLite is local)
| | Firestore | Supabase (Postgres) |
|---|---|---|
| Fit with SQLite tables | Weak. Tables become documents | Strong. Same tables and columns |
| Code change from today | Small. Already wired | Bigger. New client, new auth, RLS rules |
| Reports and monitoring | Hard. No SQL, no joins. Every document read costs money | Easy. SQL, views, SQL editor |
| Cost shape | Pay per read/write. Pennies at small scale | Flat monthly fee for Pro |
| Free plan risk | Spark plan stops at the daily quota. No pause | Free project **pauses after 1 week idle**, no automatic backups |
| Many shops | Cheap per shop | Cheap per shop (one project, `shop_id` + RLS) |
| Lock-in | Google only | Open source, can self-host later |

### Firestore pros
- Already in the app. Smallest change. Cheap. Never pauses. No server to manage.
### Firestore cons
- No SQL. A report that reads 5,000 sessions costs 5,000 reads every time it opens.
  Fix: devices also write one small **daily summary document** per shop. The monitor reads those.
- Table to document mapping code. Security rules need care.

### Supabase pros
- Same tables as SQLite. Sync code is simple (`INSERT ... ON CONFLICT`).
- SQL for reports and dashboards. No per-read charges. Open source.
### Supabase cons
- Pro plan is about $25 per month even for one shop. Free plan pauses and has no backups.
- New auth and Row Level Security to write and test. More work now.

## Rough cost (my estimate, USD per month)
Assumptions per shop: 3 devices, about 150 sessions per day, about 1,500 document
writes per day, about 10,000 reads per day (device pulls plus monitoring), about 55 MB
of data per year. Your real numbers will differ.

| Shops | Firestore | Supabase Free | Supabase Pro |
|---|---|---|---|
| 1 | $0 (inside free quota) | $0 but pauses after 1 week idle, no backups | $25 |
| 10 | about $0.50 | not suitable | $25 |
| 50 | about $5 to $6 | not suitable | $25 (database passes 8 GB after about 3 years, then $0.125 per GB) |

Facts used:
- Firestore free per day: 50,000 reads, 20,000 writes, 20,000 deletes, 1 GiB stored,
  10 GiB outbound per month. Beyond that: $0.03 per 100,000 reads, $0.09 per 100,000
  writes. The free quota is per project, so many shops share it.
- Supabase Free: 500 MB database, 5 GB egress, 2 projects, pauses after 1 week of
  inactivity. Pro: $25 per month, 8 GB database, 250 GB egress, no pause, daily
  backups (7 days). Extra database storage $0.125 per GB.

## Recommendation
- **1 to 10 shops, lowest cost:** keep Firestore. Add daily summary documents for monitoring.
- **Selling to many shops, want rich reports, want SQL:** Supabase Pro. One $25 project
  holds every shop, so cost per shop falls as you grow.
- Either way build the sync adapter first. Cloud choice stays reversible.

## Before building
- One-time import of old `sh_*` localStorage data into SQLite. No data loss.
- Never ship a Supabase `service_role` key in the app. Use per-shop login plus RLS.
- Devices in the same shop only see each other through the cloud. Need that with no
  internet? Add a small LAN sync server on the shop PC.
- Set a billing alert on Firebase (Blaze plan needs a card) and on Supabase.
