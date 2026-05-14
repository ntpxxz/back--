# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**Backup Monitor v2.0** — SQL Server and PostgreSQL backup monitoring system with a REST API (Node.js/Express) and modern web dashboard (Next.js 16 + React 19).

The system provides:
- Real-time backup job tracking and status monitoring
- JWT-based user authentication with role-based access control (admin, operator, viewer)
- Monthly calendar view of backup statuses (green/yellow/red indicators)
- Detailed job history, logs, and performance metrics
- PowerShell integration for SQL Server backup automation

## Architecture

```
SQL Server / Backup Scripts
    ↓
Node.js/Express API (port 3001)
    ↓
PostgreSQL Database (docker-compose)
    ↓
Next.js 16 Frontend (port 3000)
```

**Backend**: `server.js` - Express API with PostgreSQL (via `pg` driver)
**Frontend**: `frontend/` - Next.js 16 app using React 19, Tailwind CSS 4, TypeScript
**Database**: PostgreSQL in Docker (Docker Compose orchestration)
**Authentication**: JWT tokens (24h expiry), verified on all endpoints except `/api/health` and POST `/api/jobs`

## Development Setup

### Install Dependencies

```bash
# Root (API)
npm install

# Frontend
cd frontend
npm install
```

### Start Development Servers

**Terminal 1: API Server**
```bash
npm run dev
# Runs on http://localhost:3001 with hot reload
```

**Terminal 2: Frontend**
```bash
cd frontend
npm run dev
# Runs on http://localhost:3000 with hot reload
```

### Database Setup (Docker)

```bash
# Start PostgreSQL container (requires existing pg-main or setup via setup.ps1)
docker compose up -d

# Verify database connection
curl http://localhost:3001/api/health
# Expected: {"status":"healthy"}
```

Environment variables in `.env` control:
- `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` — PostgreSQL connection
- `JWT_SECRET` — Token signing key (change in production)
- `API_PORT` — API server port (default 3001)
- `NEXT_PUBLIC_API_URL` — Frontend API endpoint

## Code Structure

### Backend (Root)

- **server.js** — Main API entry point; handles routes for `/api/health`, `/api/auth/login`, `/api/summary`, `/api/detail`, `/api/jobs`
- **sql/01_schema_docker.sql** — PostgreSQL schema (tables, indexes)
- **sql/02_seed_and_functions.sql** — Sample data and PL/pgSQL functions (`fn_get_daily_summary`, `fn_get_day_detail`)
- **package.json** — API dependencies (Express, pg, JWT, CORS)

Key API endpoints:
- `GET /api/health` — Health check (no auth required)
- `POST /api/auth/login` — Authenticate, returns JWT token
- `GET /api/summary?year=YYYY&month=M` — Monthly backup summary by day/server
- `GET /api/detail?date=YYYY-MM-DD` — Detailed job logs for a specific date
- `POST /api/jobs` — Submit a new backup job

### Frontend (frontend/)

- **app/page.tsx** — Dashboard page (calendar view, status ticker, job history)
- **app/components/** — Reusable React components
- **app/layout.tsx** — Root layout (navigation, styling setup)
- **app/globals.css** — Global styles with Tailwind imports
- **eslint.config.mjs** — ESLint configuration (TypeScript + React rules)
- **tsconfig.json** — TypeScript configuration
- **postcss.config.mjs** — PostCSS setup for Tailwind

### Utilities & Scripts

- **Backup-MsSql-SqlServer.ps1** — PowerShell script to backup SQL Server databases and POST results to API
- **setup.ps1** — One-time Docker setup (creates database, applies schema, starts containers)
- **Schedule-SyncTask.ps1** — Task Scheduler integration for periodic backups

## Key Dependencies & Versions

**API**
- `express@4.19.2` — Web framework
- `pg@8.12.0` — PostgreSQL client
- `jsonwebtoken@9.0.0` — JWT token handling
- `cors@2.8.5` — Cross-origin request support
- `dotenv@16.4.5` — Environment variable loading

**Frontend**
- `next@16.2.5` — React framework with SSR
- `react@19.2.4` — UI library
- `tailwindcss@4` — Utility-first CSS (v4 with new engine)
- `typescript@5` — Type safety
- `lucide-react@1.14.0` — Icon library

## Important: Next.js 16 Breaking Changes

Next.js 16 has significant breaking changes. Before writing frontend code, consult `node_modules/next/dist/docs/` or the breaking changes guide. Common changes include:
- Updated API conventions
- Modified file structure rules
- Changed configuration format

See `frontend/@AGENTS.md` for a summary.

## Common Development Tasks

### Run API tests/health check
```bash
npm start
curl http://localhost:3001/api/health
```

### Lint backend & frontend code
```bash
# Backend (root)
npm run lint  # (if linter configured)

# Frontend
cd frontend && npm run lint
```

### Build frontend for production
```bash
cd frontend && npm run build
npm run start  # Test production build locally
```

### Docker build & deployment
```bash
docker compose build
docker compose up -d
```

### Access database directly
```bash
# Via Docker container
docker exec -it <postgres-container> psql -U postgres -d backup_monitor

# Or use your local PostgreSQL client
psql -h localhost -U postgres -d backup_monitor
```

## Database Schema Reference

**Core Tables**
- `users` — Admin/operator/viewer accounts with `username`, `password_hash`, `role`, `is_active`
- `servers` — Monitored SQL Server instances (`server_name`, `display_name`, `host_address`)
- `backup_targets` — Backup destinations (`target_code`, `target_name`, `target_type`, `path_template`)
- `backup_jobs` — Individual job records (`server_name`, `database_name`, `target_code`, `status`, `start_time`, `duration_seconds`, `file_size_bytes`, `message`)

**Helper Tables**
- `audit_log` — User action history
- `user_preferences` — Per-user dashboard settings
- `alert_rules` — Backup failure thresholds

**Functions**
- `fn_get_daily_summary(year, month)` — Returns aggregated status for each day
- `fn_get_day_detail(date)` — Returns all jobs for a specific date

## Deployment Notes

**Development**: Run `npm run dev` and `cd frontend && npm run dev` locally

**Docker (Containerized)**
- API container: Runs on port 3001 inside `pg_network`
- Frontend container: Runs on port 3000, reverse-proxied to 3113
- PostgreSQL: External `pg-main` container (must be pre-created and running)
- Setup: Run `setup.ps1` on Windows

**Production** (see DEPLOYMENT.md)
- Use environment-specific `.env` files
- Run API behind a process manager (PM2, systemd, etc.)
- Use a reverse proxy (nginx, IIS) for HTTPS
- Generate strong `JWT_SECRET` and unique DB credentials
- Store secrets in secure vault (not in `.env`)

## Debugging Tips

**API won't start**
- Check database connection: `DB_HOST`, `DB_PORT`, `DB_NAME` in `.env`
- Verify PostgreSQL is running: `docker ps`
- Check port 3001 isn't in use

**Frontend won't load**
- Verify API is running on port 3001
- Check `NEXT_PUBLIC_API_URL` environment variable
- Clear `.next` cache and restart dev server

**Database issues**
- Use `docker exec` to connect directly to PostgreSQL and check schema
- Verify `backup_monitor` database exists and user has permissions
- Re-run `setup.ps1` to apply schema if needed

**Auth token errors**
- Ensure `JWT_SECRET` matches between login and API verification
- Check token expiry (24h default from login time)
- Frontend should store token in localStorage and send as `Authorization: Bearer <token>`

## File Locations Reference

- **Configuration**: `.env`, `.env.local` (frontend)
- **API entry**: `server.js`
- **Frontend entry**: `frontend/app/page.tsx`, `frontend/app/layout.tsx`
- **Database schema**: `sql/01_schema_docker.sql`, `sql/02_seed_and_functions.sql`
- **Docker**: `docker-compose.yml`, `Dockerfile`
- **Documentation**: `README.md`, `QUICKSTART.md`, `DEPLOYMENT.md`, `SECURITY.md`
