# Backup Monitor v2.0 — Quick Start (5 minutes)

## ⚡ TL;DR Setup

### Prerequisites
- ✅ SQL Server 2016+
- ✅ Node.js 16+
- ✅ PowerShell 5.0+

### Step 1: Database (1 min)

```sql
-- In SQL Server Management Studio:
:r 01_schema.sql

-- Verify:
SELECT COUNT(*) FROM [dbo].[users];  -- Should show 2 (admin, operator)
```

### Step 2: Environment (1 min)

```bash
# Copy template
cp .env.example .env

# Edit .env with your SQL Server details:
# DB_HOST=your-sql-server
# DB_PASSWORD=YourPassword
# JWT_SECRET=generate-random-string
```

### Step 3: API Server (1 min)

```bash
npm install
npm start
# Runs on http://localhost:3001
```

### Step 4: Frontend (1 min)

```bash
cd frontend
npm install
echo "NEXT_PUBLIC_API_URL=http://localhost:3001/api" > .env.local
npm run dev
# Runs on http://localhost:3000
```

### Step 5: Login & Test (1 min)

```
Open: http://localhost:3000
Username: admin
Password: hashed_password_change_me
Click "Dashboard"
```

---

## 🔐 Change Default Passwords

```sql
-- Change admin password
UPDATE [dbo].[users]
SET [password_hash] = 'your-new-password'
WHERE [username] = 'admin';

-- Change operator password (for backup script)
UPDATE [dbo].[users]
SET [password_hash] = 'operator-new-password'
WHERE [username] = 'operator';
```

---

## 🔄 Configure Backup Script

```powershell
# Set environment variable for API
[Environment]::SetEnvironmentVariable('BACKUP_API_PASSWORD', 'operator-new-password', 'User')

# Test it works
.\Backup-MsSql-SqlServer.ps1 -ServerName SQLSRV01 -TargetCode local

# If successful: "OK (123 MB, 45s)" ✓
```

---

## 📱 Dashboard Features

**Calendar View**
- See backup status for each day
- 🟢 Green = all backups ok
- 🟡 Yellow = some warnings
- 🔴 Red = failures
- Click date to see details

**Job History**
- View all backup jobs
- Filter by server/target
- See duration & file size

**Real-time Status**
- Top banner shows live status
- Updates every 60 seconds
- Red alert = failures

---

## ✅ Verify It's Working

```bash
# API health
curl http://localhost:3001/api/health
# Response: {"status":"healthy"}

# Get calendar for this month
curl -H "Authorization: Bearer TOKEN" \
  "http://localhost:3001/api/summary?year=2025&month=5"
```

---

## 🆘 Troubleshooting

| Problem | Solution |
|---------|----------|
| `Cannot connect to database` | Check DB_HOST, DB_PASSWORD in .env |
| `Login fails` | Verify password in [dbo].[users] table |
| `API says offline` | Run `npm start` and check console |
| `Backup script fails` | Set BACKUP_API_PASSWORD env var |

---

## 📚 Full Guides

- **README.md** — Complete documentation
- **DEPLOYMENT.md** — Production setup (PM2, IIS, Docker)
- **SECURITY.md** — Security best practices

---

## 🎯 Next Steps

1. **Create backup schedule**
   ```powershell
   # Add to Windows Task Scheduler
   # Time: 2:00 AM daily
   # Command: powershell -File "path\Backup-MsSql-SqlServer.ps1" -ServerName SQLSRV01 -TargetCode local
   ```

2. **Add more servers**
   ```sql
   INSERT INTO [dbo].[servers] ([server_name], [display_name], [host_address])
   VALUES ('SQLSRV02', 'SQL Server 02 (Prod)', '192.168.1.11');
   ```

3. **Add NAS backup target**
   ```sql
   INSERT INTO [dbo].[backup_targets] ([target_code], [target_name], [target_type], [path_template])
   VALUES ('nas', 'NAS Storage', 'nas', '\\NAS01\Backup\{server}\{date}');
   ```

4. **Configure production SSL**
   - Get SSL certificate
   - Set up reverse proxy (nginx/IIS)
   - Enable HTTPS

5. **Set up monitoring**
   - Review audit log weekly
   - Monitor API health
   - Alert on failed backups

---

## 🎉 Done!

Your Backup Monitor is running. 

Check the dashboard at **http://localhost:3000**

---

**Need help?** See README.md → "Troubleshooting" section
