# Backup Monitor — Improvement Plan (Features · Performance · UX · Code Quality)

## Context
Post-deployment improvement plan. Exploration agents audited the full stack and found: a critical auth bypass (passwords never compared), dead frontend components, non-sargable SQL queries forcing full table scans, zero frontend tests, missing accessibility attributes, and dormant alert infrastructure that was never wired up. This plan addresses all four areas the user requested in priority order.

---

## Phase 0 — Security Fixes (critical, do first)

### 0.1 Fix auth bypass — `routes/auth.js`
**Problem:** Login never compares passwords — any username that exists gets a JWT for any password.
- `npm install bcrypt`
- `routes/auth.js` — after DB fetch, add: `const valid = await bcrypt.compare(password, user.password_hash); if (!valid) return res.status(401).json({error:'Invalid credentials'});`
- Update seed passwords in `sql/02_seed_and_functions.sql` to bcrypt hashes

### 0.2 Add rate limiting on login
- `npm install express-rate-limit`
- Apply `rateLimit({ windowMs: 15*60*1000, max: 10 })` to `POST /api/auth/login` only

### 0.3 Add `helmet` and restrict CORS — `server.js`
- `npm install helmet` → `app.use(helmet())`
- `cors({ origin: process.env.ALLOWED_ORIGINS || 'http://localhost:3113' })`

### 0.4 Startup env validation — `server.js`
```js
if (!process.env.JWT_SECRET || process.env.JWT_SECRET === 'change-this-secret') {
  console.error('FATAL: JWT_SECRET is not set'); process.exit(1);
}
```

---

## Phase 1 — Performance

### 1.1 Fix non-sargable EXTRACT() filter — `routes/backup.js` lines 48–49
**Problem:** `EXTRACT(YEAR FROM col AT TIME ZONE ...)` forces a full table scan — existing indexes unused.
**Fix:** Use a range predicate (uses `idx_backup_jobs_start_time` index):
```sql
WHERE j.start_time >= $startOfMonth::TIMESTAMPTZ AND j.start_time < $startOfNextMonth::TIMESTAMPTZ
```
Compute month boundaries in JS before the query.

### 1.2 Fix N+1 in `POST /api/jobs` — `routes/backup.js` lines 86–101
**Problem:** 3 sequential DB queries per job insert (fetch server, fetch target, insert).
**Fix:** Use the already-existing `fn_insert_backup_job(...)` stored function (`sql/02_seed_and_functions.sql`) — single round-trip.

### 1.3 Parallelize trend queries — `routes/backup.js` lines 104–158
Two independent queries run sequentially. Wrap in `Promise.all([query1, query2])` — halves Trends tab latency.

### 1.4 Add missing index — `sql/01_schema_docker.sql`
```sql
CREATE INDEX IF NOT EXISTS idx_backup_jobs_db_name ON backup_jobs(database_name, start_time DESC);
```

### 1.5 Configure pg Pool — `server.js` lines 12–18
```js
const pool = new Pool({ ...config, max: 20, idleTimeoutMillis: 30000, connectionTimeoutMillis: 5000 });
```

### 1.6 Add HTTP cache headers — `routes/backup.js`
- `/api/summary`: `Cache-Control: public, max-age=60`
- `/api/detail`: `Cache-Control: public, max-age=30`
- `/api/trend`: `Cache-Control: public, max-age=120`

---

## Phase 2 — Code Quality

### 2.1 Fix pagination bug — `frontend/app/components/BackupDashboard.tsx`
**Problem:** `page` initialized as `1` but `JobHistoryTable` treats it as 0-indexed — first 20 rows always skipped.
**Fix:** Change initial `page` state to `0`; change all `setPage(1)` resets to `setPage(0)`.

### 2.2 Input validation — `routes/backup.js`
- `POST /api/jobs`: validate `status` ∈ `['ok','warn','fail','running']`, validate dates, reject non-numeric `fileSizeBytes`, allow caller to set `backupType`
- `GET /api/summary`: assert `month` 1–12, `year` 2000–2100
- `GET /api/trend`: clamp `days` to 7–365

### 2.3 Fix `GET /me` crash — `routes/users.js` line 20
```js
if (!result.rows[0]) return res.status(404).json({ error: 'User not found' });
```

### 2.4 Add global error handler — `server.js`
```js
app.use((err, req, res, next) => { console.error(err.stack); res.status(500).json({ error: 'Internal server error' }); });
```

### 2.5 Delete dead code — `frontend/app/components/`
Delete: `CalendarGrid.tsx`, `Sidebar.tsx` (not imported anywhere; superseded by inline `BackupDashboard` logic).
Wire up or delete: `StatusSummary.tsx`, `ThemeProvider.tsx` (see Phase 3.1).

### 2.6 API response shape guard — `frontend/app/hooks/useBackupData.ts`
Add `if (!Array.isArray(d.days)) throw new Error('unexpected API shape')` before iterating. Prevents silent render failures when API changes shape.

### 2.7 Fix `fetchDetail` — no timeout
`useBackupData.ts` line 126 — add `signal: AbortSignal.timeout(8000)` (same pattern as `fetchSummary`).

---

## Phase 3 — UX / Design

### 3.1 Enable dark mode
- `frontend/app/layout.tsx` — import and mount `ThemeProvider` (already coded, just not wired)
- `frontend/app/globals.css` — add `.dark { ... }` CSS variable overrides (currently light-only)
- Remove hardcoded `<meta name="color-scheme" content="light" />` from `layout.tsx`

### 3.2 Fix mobile / responsive layout — `BackupDashboard.tsx`
- Sidebar: default `sidebarOpen = false` on `window.innerWidth < 768`; add semi-transparent backdrop overlay when open on mobile
- Calendar grid: cells need `min-h-[60px]` on small screens
- Tab nav: add `overflow-x-auto` wrapper

### 3.3 Fix accessibility gaps
**`BackupDashboard.tsx`:**
- Header toggle: `aria-expanded={sidebarOpen}` + `aria-label="Toggle navigation"`
- Tab buttons: wrap in `role="tablist"`, add `role="tab"` + `aria-selected`
- Calendar cells: change `<div onClick>` → `<button>`, add `aria-label="Select May 14"` + `aria-pressed`

**`JobHistoryTable.tsx`:**
- Search input: add `aria-label="Search jobs"` (no `<label>` exists)
- Type filter: add `aria-label="Filter by backup type"`
- Sort buttons: add `aria-sort={sortCol === col ? sortDir : 'none'}` to `<th>`
- Expand button: add `aria-expanded={expandedRow === j.jobId}`

**`TrendAnalytics.tsx`:**
- Each chart `<canvas>`: add `aria-label` via Chart.js `plugins.title.text` or the `<canvas>` element

### 3.4 Uncomment Doughnut chart + Insights panel — `TrendAnalytics.tsx` lines 413–475
The `insights` and `anomalies` `useMemo` hooks already compute data every render but output is never displayed. Just uncomment the JSX block.

### 3.5 Share servers list — `TrendAnalytics.tsx`
Pass `servers` as prop from `BackupDashboard` instead of firing an independent `GET /api/servers` call on every Trends mount.

---

## Phase 4 — Features

### 4.1 Alert evaluation engine
**What already exists:** `alert_rules` table with 4 types (`no_backup`, `duration_exceed`, `size_drop`, `consecutive_fail`) — fully defined in `sql/01_schema_docker.sql` but never evaluated.

**New files:**
- `lib/alerts.js` — `evaluateAlerts(serverName, targetCode, job)` — queries `alert_rules`, compares thresholds against recent `backup_jobs`, inserts into `alert_events`
- `lib/notifier.js` — `notify(event)` — POSTs to `ALERT_WEBHOOK_URL` env var (works for Slack, Teams, LINE Notify)

**New SQL migration:**
```sql
CREATE TABLE alert_events (
  event_id  BIGSERIAL PRIMARY KEY,
  rule_id   INT REFERENCES alert_rules(rule_id),
  job_id    BIGINT REFERENCES backup_jobs(job_id),
  fired_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  message   TEXT,
  notified  BOOLEAN DEFAULT FALSE
);
```

**New routes (`routes/alerts.js`):**
- `GET /api/alerts/rules` — list rules
- `POST /api/alerts/rules` — create rule (admin only)
- `GET /api/alerts/events?limit=50` — recent events

**Wire up:** After job insert in `POST /api/jobs` → call `evaluateAlerts(...)` async (non-blocking, fire-and-forget with error logging).

### 4.2 Export to CSV
**Backend:** `GET /api/export/jobs?date=YYYY-MM-DD` or `?year=Y&month=M`
- `Content-Type: text/csv`, `Content-Disposition: attachment; filename=backup-YYYY-MM-DD.csv`
- Columns: date, server, database, type, status, duration_min, size_gb, message

**Frontend:** "Export CSV" button in `JobHistoryTable.tsx` header bar — calls endpoint, triggers download via `<a href download>` element.

---

## Files Modified Summary

| File | Phase | Change |
|------|-------|--------|
| `routes/auth.js` | 0.1 | Add bcrypt password comparison |
| `server.js` | 0.3, 0.4, 1.5, 2.4 | helmet, CORS origin, pool config, global error handler, env guard |
| `routes/backup.js` | 1.1–1.3, 1.6, 2.2 | Range predicate, fn_insert_backup_job, Promise.all, cache headers, validation |
| `routes/users.js` | 2.3 | Guard on empty result.rows[0] |
| `sql/01_schema_docker.sql` | 1.4, 4.1 | Add db_name index, alert_events table |
| `sql/02_seed_and_functions.sql` | 0.1 | Hash seed passwords |
| `frontend/app/layout.tsx` | 3.1 | Mount ThemeProvider, remove light-only meta |
| `frontend/app/globals.css` | 3.1 | Add .dark CSS variable overrides |
| `frontend/app/components/BackupDashboard.tsx` | 2.1, 3.2, 3.3, 3.5 | Pagination fix, mobile sidebar, aria attrs, pass servers prop |
| `frontend/app/components/JobHistoryTable.tsx` | 3.3, 4.2 | aria attrs, CSV export button |
| `frontend/app/components/TrendAnalytics.tsx` | 3.3, 3.4, 3.5 | aria on canvas, uncomment doughnut+insights, accept servers prop |
| `frontend/app/hooks/useBackupData.ts` | 2.6, 2.7 | API shape guard, fetchDetail timeout |
| `frontend/app/components/CalendarGrid.tsx` | 2.5 | **Delete** (dead code) |
| `frontend/app/components/Sidebar.tsx` | 2.5 | **Delete** (dead code) |
| `lib/alerts.js` (new) | 4.1 | Alert evaluation engine |
| `lib/notifier.js` (new) | 4.1 | Webhook notification |
| `routes/alerts.js` (new) | 4.1 | Alert rules + events CRUD |

---

## Execution Order

1. **Phase 0** — auth fix + security hardening (blocks everything else)
2. **Phase 1** — query performance (high impact, low risk)
3. **Phase 2** — correctness fixes (pagination, validation, dead code)
4. **Phase 3.4** — uncomment Doughnut+Insights (30-min win)
5. **Phase 3.1** — dark mode (ThemeProvider is already written)
6. **Phase 3.2–3.3** — mobile + accessibility
7. **Phase 4.2** — CSV export (simple, high user value)
8. **Phase 4.1** — alert engine (largest new feature)

---

## Verification

- **Phase 0:** `POST /api/auth/login` with wrong password → 401; correct password → JWT
- **Phase 1:** `EXPLAIN ANALYZE` on summary query shows index scan, not seq scan
- **Phase 2.1:** Page 2 of job table shows records 21–40 (not 41–60)
- **Phase 3.1:** ThemeProvider toggle switches `.dark` on `<html>`; dashboard colors change
- **Phase 4.2:** "Export CSV" button downloads file with correct headers and data
- **Phase 4.1:** Inserting a failing job with a matching rule creates a row in `alert_events`
