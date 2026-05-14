# Backup Monitor — SQL Server Edition v2.0

Advanced SQL Server backup monitoring system with user-based dashboard, JWT authentication, and real-time status tracking.

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────────────┐
│  SQL Server (SQLSRV01, SQLSRV02, ...)                       │
└─────────────────────┬───────────────────────────────────────┘
                      │ (Backup-MsSql-SqlServer.ps1)
                      ▼
┌─────────────────────────────────────────────────────────────┐
│  REST API (Node.js + Express)                               │
│  - JWT Authentication                                        │
│  - Backup job logging                                        │
│  - Role-based access control                                 │
│  Port: 3001                                                  │
└─────────────────────┬───────────────────────────────────────┘
                      │
                      ▼
┌─────────────────────────────────────────────────────────────┐
│  SQL Server Database (backup_monitor)                        │
│  - backup_jobs                                               │
│  - users (admin, operator, viewer)                           │
│  - servers, backup_targets, alert_rules                      │
│  - audit_log, user_preferences                               │
└─────────────────────────────────────────────────────────────┘
                      │
                      ▼
┌─────────────────────────────────────────────────────────────┐
│  Web Dashboard (Next.js + React)                             │
│  - Calendar view (monthly backup status)                     │
│  - Job history & detailed logs                               │
│  - User authentication                                       │
│  - Real-time status ticker                                   │
│  Port: 3000 (dev) / via reverse proxy (prod)                 │
└─────────────────────────────────────────────────────────────┘
```

---

## 📋 Prerequisites

- **SQL Server 2016 or later** (Standard or Enterprise)
- **Node.js 16+** (LTS recommended)
- **npm** or **yarn**
- **PowerShell 5.0+** with SQL Server module
- **Network connectivity** between backup servers, API, and database

---

## 🚀 Quick Start

### Step 1: Database Setup

```sql
-- On your SQL Server, create the database and schema
sqlcmd -S your-sql-server -d master -i 01_schema.sql
```

Verify:
```sql
-- Connect to SQL Server Management Studio
USE backup_monitor;
SELECT * FROM [dbo].[servers];
SELECT * FROM [dbo].[users];
SELECT * FROM [dbo].[backup_targets];
```

### Step 2: Configure Environment

```bash
# Copy and edit configuration
cp .env.example .env
```

Update `.env`:
```env
DB_HOST=your-sql-server
DB_NAME=backup_monitor
DB_USER=sa
DB_PASSWORD=YourStrongPassword
JWT_SECRET=your-super-secret-key
API_PORT=3001
```

### Step 3: Install API Dependencies

```bash
npm install
```

### Step 4: Start API Server

```bash
# Development (with hot reload)
npm run dev

# Production
npm start
```

API runs on `http://localhost:3001`

### Step 5: Configure PowerShell Backup Script

```powershell
# Set environment variable for API password
[Environment]::SetEnvironmentVariable('BACKUP_API_PASSWORD', 'operator_password', 'User')

# Test the script
.\Backup-MsSql-SqlServer.ps1 -ServerName SQLSRV01 -TargetCode local

# Schedule via Windows Task Scheduler
# Action: powershell.exe
# Arguments: -File "C:\Scripts\Backup-MsSql-SqlServer.ps1" -ServerName SQLSRV01 -TargetCode local
```

### Step 6: Configure Frontend (Next.js)

```bash
cd frontend

# Install dependencies
npm install

# Set API URL
echo "NEXT_PUBLIC_API_URL=http://localhost:3001/api" > .env.local

# Start dev server
npm run dev
```

Frontend runs on `http://localhost:3000`

---

## 🔐 User Management

### Default Credentials

| Username | Role | Password | Purpose |
|----------|------|----------|---------|
| `admin` | admin | `hashed_password_change_me` | System administration |
| `operator` | operator | `hashed_password_change_me` | Run backups, submit logs |
| (create more) | viewer | — | Read-only dashboard access |

⚠️ **IMPORTANT**: Change default passwords immediately after setup!

### User Roles

- **admin**: Full system access, user management, server/target configuration
- **operator**: Can submit backup jobs, view all backups, manage own preferences
- **viewer**: Read-only access to dashboard and backup history

### Add New User

```sql
INSERT INTO [dbo].[users] ([username], [email], [password_hash], [full_name], [role])
VALUES ('john.doe', 'john@company.local', 'hashed_password', 'John Doe', 'viewer');
```

---

## 📊 API Endpoints

### Authentication

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| POST | `/api/auth/login` | User login (JWT token) | ✗ |
| GET | `/api/me` | Get current user info | ✓ |

### Monitoring

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| GET | `/api/health` | API & database health check | ✗ |
| GET | `/api/summary?year=2025&month=5` | Monthly backup summary | ✓ |
| GET | `/api/detail?date=2025-05-07` | Day's backup job details | ✓ |
| GET | `/api/stats?year=2025&month=5` | Monthly statistics | ✓ |
| POST | `/api/jobs` | Submit backup job log | ✓ |

### Administration

| Method | Path | Description | Auth | Role |
|--------|------|-------------|------|------|
| GET | `/api/users` | List all users | ✓ | admin |

### Login Request

```bash
curl -X POST http://localhost:3001/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"operator","password":"your_password"}'
```

Response:
```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "user_id": 2,
    "username": "operator",
    "email": "operator@company.local",
    "full_name": "Backup Operator",
    "role": "operator"
  }
}
```

### Submit Backup Job

```bash
curl -X POST http://localhost:3001/api/jobs \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "serverName": "SQLSRV01",
    "targetCode": "local",
    "databaseName": "ProductionDB",
    "backupType": "FULL",
    "status": "ok",
    "startTime": "2025-05-07T02:00:00Z",
    "endTime": "2025-05-07T02:25:00Z",
    "fileSizeBytes": 10737418240,
    "message": "Backup completed successfully"
  }'
```

---

## 📅 Database Schema

### Tables

| Table | Purpose |
|-------|---------|
| `users` | System users (admin, operator, viewer) |
| `servers` | SQL Server instances to monitor |
| `backup_targets` | Backup destinations (local, NAS, cloud) |
| `backup_jobs` | Core backup logs (searchable by date/status) |
| `user_preferences` | Per-user settings and filters |
| `audit_log` | Track user actions for compliance |
| `alert_rules` | Threshold-based alert definitions |

### Key Queries

```sql
-- Failed backups in last 7 days
SELECT s.server_name, j.database_name, j.status, j.start_time, j.message
FROM [dbo].[backup_jobs] j
INNER JOIN [dbo].[servers] s ON j.server_id = s.server_id
WHERE j.status = 'fail'
  AND j.start_time >= DATEADD(DAY, -7, GETDATE())
ORDER BY j.start_time DESC;

-- Daily backup statistics
SELECT 
  CAST(j.[start_time] AS DATE) AS day,
  COUNT(*) AS total_jobs,
  SUM(CASE WHEN j.[status] = 'ok' THEN 1 ELSE 0 END) AS successful,
  SUM(CASE WHEN j.[status] = 'fail' THEN 1 ELSE 0 END) AS failed,
  ROUND(SUM(CAST(j.[file_size_bytes] AS FLOAT)) / 1073741824.0, 2) AS total_gb
FROM [dbo].[backup_jobs] j
WHERE j.[start_time] >= DATEADD(DAY, -30, GETDATE())
GROUP BY CAST(j.[start_time] AS DATE)
ORDER BY day DESC;

-- Backup success rate by month
SELECT 
  YEAR(j.[start_time]) AS year,
  MONTH(j.[start_time]) AS month,
  COUNT(*) AS total,
  ROUND(COUNT(*) FILTER (WHERE j.[status]='ok')::NUMERIC / COUNT(*) * 100, 1) AS success_rate
FROM [dbo].[backup_jobs] j
GROUP BY YEAR(j.[start_time]), MONTH(j.[start_time])
ORDER BY year DESC, month DESC;
```

---

## ⚙️ PowerShell Backup Script

### Features

- ✅ Automatic database discovery (excludes system DBs)
- ✅ JWT API authentication with token refresh
- ✅ Full/Differential/Log/Copy-Only backup types
- ✅ Compression & checksum verification
- ✅ Fallback logging if API unavailable
- ✅ Detailed error reporting
- ✅ Configurable backup paths

### Usage Examples

```powershell
# Full backup to local storage
.\Backup-MsSql-SqlServer.ps1 -ServerName SQLSRV01 -TargetCode local

# Differential backup to NAS
.\Backup-MsSql-SqlServer.ps1 -ServerName SQLSRV01 -TargetCode nas -BackupType DIFF

# Transaction log backup
.\Backup-MsSql-SqlServer.ps1 -ServerName SQLSRV01 -TargetCode local -BackupType LOG

# Skip API logging (local backup only)
.\Backup-MsSql-SqlServer.ps1 -ServerName SQLSRV01 -TargetCode local -SkipApi
```

### Windows Task Scheduler Setup

```powershell
# Create FULL backup task (2:00 AM daily)
$action = New-ScheduledTaskAction -Execute 'powershell.exe' `
  -Argument '-NoProfile -ExecutionPolicy Bypass -File "C:\Scripts\Backup-MsSql-SqlServer.ps1" -ServerName SQLSRV01 -TargetCode local'
$trigger = New-ScheduledTaskTrigger -Daily -At 2:00AM
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Hours 4)
Register-ScheduledTask -TaskName 'SQLBackup-SQLSRV01-Local' -Action $action -Trigger $trigger -Settings $settings -RunLevel Highest -User SYSTEM

# Create DIFF backup task (11:00 AM daily)
$action = New-ScheduledTaskAction -Execute 'powershell.exe' `
  -Argument '-NoProfile -ExecutionPolicy Bypass -File "C:\Scripts\Backup-MsSql-SqlServer.ps1" -ServerName SQLSRV01 -TargetCode local -BackupType DIFF'
$trigger = New-ScheduledTaskTrigger -Daily -At 11:00AM
Register-ScheduledTask -TaskName 'SQLBackup-SQLSRV01-Diff' -Action $action -Trigger $trigger -Settings $settings -RunLevel Highest -User SYSTEM
```

---

## 🎨 Dashboard Features

### Calendar View
- Month-at-a-glance backup status
- Color-coded: ✅ Ok (green), ⚠ Warning (amber), ❌ Failed (red)
- Click date to see detailed job logs
- Filter by server or backup target

### Job History
- Chronological backup event log
- Search and filter capabilities
- Duration, file size, and status metrics
- Exportable records

### Real-time Ticker
- Live server status at top of dashboard
- Displays critical failures with alerts
- Auto-refreshes every 60 seconds

### User Profile
- Per-user preferences (favorite servers, view modes)
- Login history and audit trail
- Session management

---

## 🔍 Monitoring & Alerts

### Audit Log

All user actions are logged:
```sql
SELECT * FROM [dbo].[audit_log] ORDER BY [created_at] DESC;
```

### Alert Rules

Define automatic alerts:
```sql
INSERT INTO [dbo].[alert_rules] ([rule_name], [server_id], [alert_type], [threshold_value], [is_active])
VALUES ('SQLSRV01 Missing Backup', 1, 'no_backup', 86400, 1);
-- Alerts if no backup in last 24 hours
```

Alert types:
- `no_backup` — No backup in N seconds
- `duration_exceed` — Backup took longer than N seconds
- `size_drop` — Backup smaller than expected
- `consecutive_fail` — N consecutive failures
- `missing_backup` — Expected backup is missing

---

## 🐛 Troubleshooting

### API Won't Start

```bash
# Check Node.js version
node --version  # Should be 16+

# Check SQL Server connectivity
sqlcmd -S your-sql-server -U sa -P password -Q "SELECT 1"

# View detailed error logs
npm run dev  # Check console output

# Check JWT secret is set
$env:JWT_SECRET
```

### Backup Script Fails to Authenticate

```powershell
# Verify API password is set
[Environment]::GetEnvironmentVariable('BACKUP_API_PASSWORD', 'User')

# Test API health
Invoke-RestMethod -Uri "http://localhost:3001/api/health"

# Test login manually
$body = @{ username = 'operator'; password = 'your_password' } | ConvertTo-Json
Invoke-RestMethod -Uri "http://localhost:3001/api/auth/login" `
  -Method POST -ContentType 'application/json' -Body $body
```

### Dashboard Shows "API Offline"

```bash
# Check if API is running
netstat -ano | findstr ":3001"

# Check database connectivity
sqlcmd -S your-sql-server -d backup_monitor -Q "SELECT 1"

# Verify JWT token hasn't expired (24 hours)
```

---

## 📈 Performance Tuning

### Database Indexes
Already created on:
- `backup_jobs(start_time DESC)`
- `backup_jobs(server_id, start_time DESC)`
- `backup_jobs(status, start_time DESC)`
- `backup_jobs(CAST(start_time AS DATE))`
- `audit_log(user_id, created_at DESC)`

### API Optimization

```env
# Connection pool size
DB_POOL_MIN=2
DB_POOL_MAX=10
DB_REQUEST_TIMEOUT=30000
```

### Dashboard Performance

- Calendar view batches 31 days of data
- Job list lazy-loads on scroll
- Auto-refresh interval is 60 seconds (configurable)

---

## 🔒 Security Best Practices

1. **Change Default Passwords**
   ```sql
   UPDATE [dbo].[users]
   SET [password_hash] = 'bcrypt_hashed_password'
   WHERE [username] IN ('admin', 'operator');
   ```

2. **Use HTTPS in Production**
   ```bash
   # Via reverse proxy (nginx, IIS)
   # Or use Node.js https module
   ```

3. **Restrict API Access**
   ```bash
   # Firewall: Allow only from backup servers & admin networks
   # Network: Use VPN or private network
   # Firewall Rule: Inbound TCP:3001 from trusted IPs only
   ```

4. **Database Backups**
   ```sql
   -- Backup your backup_monitor database itself!
   BACKUP DATABASE [backup_monitor] 
   TO DISK = 'D:\Backup\backup_monitor_daily.bak'
   WITH COMPRESSION;
   ```

5. **Audit Trail**
   ```sql
   -- Review actions by admin users
   SELECT * FROM [dbo].[audit_log]
   WHERE [user_id] = 1  -- admin user
   ORDER BY [created_at] DESC;
   ```

---

## 📦 Deployment (Production)

### Option A: Windows Service (PM2)

```powershell
npm install -g pm2

# Start API as service
pm2 start server.js --name backup-api

# Auto-start on reboot
pm2 startup windows
pm2 save
```

### Option B: IIS with Node.js

1. Install IIS Node module
2. Create IIS site with reverse proxy to localhost:3001
3. Configure SSL/TLS certificate

### Option C: Docker

```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY . .
RUN npm ci --only=production
EXPOSE 3001
CMD ["node", "server.js"]
```

```bash
docker run -d \
  -e DB_HOST=sql-server \
  -e DB_USER=sa \
  -e DB_PASSWORD=password \
  -e JWT_SECRET=your-secret \
  -p 3001:3001 \
  backup-monitor:latest
```

---

## 🚦 Health Checks

Monitor your backup system:

```bash
# API Health
curl http://localhost:3001/api/health

# Database Backups (SQL)
SELECT COUNT(*) AS failed_backups_7_days
FROM [dbo].[backup_jobs]
WHERE [status] = 'fail'
  AND [start_time] >= DATEADD(DAY, -7, GETDATE());

# Audit Activity
SELECT TOP 10 * FROM [dbo].[audit_log]
ORDER BY [created_at] DESC;
```

---

## 📝 Contributing & Support

- Report bugs: Check `[dbo].[audit_log]` for error details
- Feature requests: Update `alert_rules` or `user_preferences`
- Performance issues: Check database indexes and API logs

---

## 📄 License

Internal use only. All backup data is confidential.

---

## 🎯 What's New in v2.0

✅ **SQL Server Backend** — Migrated from PostgreSQL  
✅ **User Management** — Admin/Operator/Viewer roles  
✅ **JWT Authentication** — Secure API access  
✅ **Audit Logging** — Full action trail  
✅ **Improved PowerShell** — Better error handling, token refresh  
✅ **Modern Dashboard** — Next.js 14+ with React 18  
✅ **Stored Procedures** — Optimized queries  
✅ **Production Ready** — Docker, PM2, IIS support  

---

**Last Updated**: May 2025  
**Version**: 2.0.0
