# Deployment Guide — Backup Monitor v2.0

## Pre-Deployment Checklist

- [ ] SQL Server database created and schema installed
- [ ] Node.js 16+ installed on API server
- [ ] Environment variables configured in `.env`
- [ ] All default user passwords changed
- [ ] SSL/TLS certificates obtained (for production)
- [ ] Backup path shares accessible and permissions set
- [ ] Network firewall rules allow API/DB communication
- [ ] PowerShell execution policy set to allow scripts

---

## Development Setup

### Install Dependencies

```bash
# Install Node packages
npm install

# Install frontend packages
cd frontend && npm install && cd ..
```

### Start All Services

**Terminal 1: API Server**
```bash
npm run dev  # Runs on port 3001
```

**Terminal 2: Frontend**
```bash
cd frontend && npm run dev  # Runs on port 3000
```

### Access Dashboard

- Frontend: http://localhost:3000
- API: http://localhost:3001/api

---

## Production Deployment

### 1. SQL Server Database

#### On Windows with SQL Server Management Studio

```sql
-- Run the schema script
:r 01_schema.sql

-- Verify
SELECT * FROM [dbo].[servers];
SELECT * FROM [dbo].[users];
```

#### Using sqlcmd (Command Line)

```cmd
sqlcmd -S SERVER_NAME -d master -i 01_schema.sql
sqlcmd -S SERVER_NAME -d backup_monitor -Q "SELECT COUNT(*) FROM [dbo].[users]"
```

### 2. API Server Deployment

#### Option A: Node.js + PM2 (Windows Service)

```powershell
# Install PM2 globally
npm install -g pm2

# Navigate to project directory
cd C:\BackupMonitor

# Create .env file with production values
echo "DB_HOST=sql-server.company.local" > .env
echo "DB_USER=sa" >> .env
echo "DB_PASSWORD=StrongPassword123" >> .env
echo "DB_NAME=backup_monitor" >> .env
echo "JWT_SECRET=generate-random-64-char-string-here" >> .env
echo "API_PORT=3001" >> .env

# Install dependencies
npm install --only=production

# Start with PM2
pm2 start server.js --name "backup-api"

# Configure auto-start on reboot
pm2 startup windows
pm2 save
```

Verify PM2 service:
```powershell
pm2 status
pm2 logs backup-api
```

#### Option B: IIS with URL Rewrite

1. **Install Prerequisites**
   - IIS with Node.js module
   - URL Rewrite extension
   - Application Request Routing (ARR)

2. **Create IIS Application**
   ```
   Path: C:\inetpub\wwwroot\backup-api
   App Pool: .NET 6+
   ```

3. **Create web.config for reverse proxy**
   ```xml
   <?xml version="1.0" encoding="UTF-8"?>
   <configuration>
       <system.webServer>
           <rewrite>
               <rules>
                   <rule name="BackupMonitorAPI" stopProcessing="true">
                       <match url="^(.*)" ignoreCase="false" />
                       <action type="Rewrite" url="http://localhost:3001/{R:1}" />
                   </rule>
               </rules>
           </rewrite>
       </system.webServer>
   </configuration>
   ```

4. **Configure SSL/TLS**
   - Bind HTTPS on port 443
   - Import SSL certificate

#### Option C: Docker Container

```dockerfile
FROM node:18-alpine

WORKDIR /app

# Copy only package files
COPY package*.json ./

# Install dependencies
RUN npm ci --only=production

# Copy application
COPY . .

# Expose port
EXPOSE 3001

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD node -e "require('http').get('http://localhost:3001/api/health', (r) => {if(r.statusCode!==200)throw new Error()})"

# Start application
CMD ["node", "server.js"]
```

Build and run:
```bash
docker build -t backup-monitor:2.0.0 .

docker run -d \
  --name backup-monitor \
  -e DB_HOST=sql-server \
  -e DB_USER=sa \
  -e DB_PASSWORD=password \
  -e JWT_SECRET=your-secret \
  -p 3001:3001 \
  backup-monitor:2.0.0
```

### 3. Frontend Deployment

#### Option A: Next.js Standalone (Recommended)

```bash
# Build for production
cd frontend
npm run build

# Output in .next/standalone
npm start
```

#### Option B: Vercel (Easiest)

```bash
npm i -g vercel

# Deploy from frontend directory
cd frontend
vercel deploy --prod
```

#### Option C: Static Export + CDN

```bash
cd frontend

# Configure next.config.js for static export
# export const output = 'export';

npm run build

# Upload ./out folder to S3, Azure Blob, or CDN
```

#### Option D: Docker

```dockerfile
FROM node:18-alpine AS builder

WORKDIR /app
COPY frontend/package*.json ./
RUN npm ci

COPY frontend ./
RUN npm run build

FROM node:18-alpine

WORKDIR /app
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/public ./public

EXPOSE 3000

CMD ["node", "server.js"]
```

### 4. Configure Reverse Proxy (Production)

#### nginx Configuration

```nginx
upstream backup_api {
    server localhost:3001;
}

upstream backup_frontend {
    server localhost:3000;
}

server {
    listen 443 ssl http2;
    server_name backup-monitor.company.local;

    ssl_certificate /etc/ssl/certs/cert.pem;
    ssl_certificate_key /etc/ssl/private/key.pem;

    # API
    location /api/ {
        proxy_pass http://backup_api;
        proxy_set_header Authorization $http_authorization;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }

    # Frontend
    location / {
        proxy_pass http://backup_frontend;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

#### Apache Configuration

```apache
LoadModule proxy_module modules/mod_proxy.so
LoadModule proxy_http_module modules/mod_proxy_http.so
LoadModule rewrite_module modules/mod_rewrite.so

<VirtualHost *:443>
    ServerName backup-monitor.company.local

    # API
    ProxyPass /api http://localhost:3001/api
    ProxyPassReverse /api http://localhost:3001/api

    # Frontend
    ProxyPass / http://localhost:3000/
    ProxyPassReverse / http://localhost:3000/

    # SSL
    SSLEngine on
    SSLCertificateFile /etc/ssl/certs/cert.pem
    SSLCertificateKeyFile /etc/ssl/private/key.pem
</VirtualHost>
```

---

## Post-Deployment

### 1. Verify Installation

```bash
# Check API health
curl https://backup-monitor.company.local/api/health

# Check database
sqlcmd -S sql-server -d backup_monitor -Q "SELECT COUNT(*) FROM [dbo].[backup_jobs]"

# Check PowerShell script
.\Backup-MsSql-SqlServer.ps1 -ServerName SQLSRV01 -TargetCode local -Verbose
```

### 2. Create Initial Admin User

```sql
UPDATE [dbo].[users]
SET [password_hash] = 'your-admin-password'
WHERE [username] = 'admin';
```

Or create a new admin:
```sql
INSERT INTO [dbo].[users] ([username], [email], [password_hash], [full_name], [role])
VALUES ('your-username', 'admin@company.local', 'your-password', 'Your Name', 'admin');
```

### 3. Configure Backup Scheduling

```powershell
# Set API password environment variable
[Environment]::SetEnvironmentVariable('BACKUP_API_PASSWORD', 'operator_password', 'Machine')

# Create Task Scheduler jobs
$script = "C:\Scripts\Backup-MsSql-SqlServer.ps1"

# Full backup daily at 2 AM
$action = New-ScheduledTaskAction -Execute powershell.exe `
    -Argument "-NoProfile -ExecutionPolicy Bypass -File '$script' -ServerName SQLSRV01 -TargetCode local"
$trigger = New-ScheduledTaskTrigger -Daily -At 2:00AM
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Hours 4)
Register-ScheduledTask -TaskName 'BackupMonitor-SQLSRV01-Full' `
    -Action $action -Trigger $trigger -Settings $settings -RunLevel Highest -User SYSTEM

# Differential backup daily at 11 AM
$action = New-ScheduledTaskAction -Execute powershell.exe `
    -Argument "-NoProfile -ExecutionPolicy Bypass -File '$script' -ServerName SQLSRV01 -TargetCode local -BackupType DIFF"
$trigger = New-ScheduledTaskTrigger -Daily -At 11:00AM
Register-ScheduledTask -TaskName 'BackupMonitor-SQLSRV01-Diff' `
    -Action $action -Trigger $trigger -Settings $settings -RunLevel Highest -User SYSTEM
```

### 4. Set Up Monitoring

```powershell
# Monitor API health every 5 minutes
$trigger = New-ScheduledTaskTrigger -RepetitionInterval (New-TimeSpan -Minutes 5) -RepetitionDuration (New-TimeSpan -Days 365)
```

### 5. Database Maintenance

```sql
-- Weekly statistics update
EXEC sp_updatestats;

-- Monthly index maintenance
DBCC DBREINDEX ([dbo].[backup_jobs]);

-- Backup backup_monitor database itself
BACKUP DATABASE [backup_monitor]
TO DISK = 'D:\Backup\backup_monitor_$(DATE).bak'
WITH COMPRESSION, CHECKSUM;
```

---

## Scaling Considerations

### Horizontal Scaling

For multiple API instances, use a load balancer:
```nginx
upstream backup_api_cluster {
    server api-1.company.local:3001;
    server api-2.company.local:3001;
    server api-3.company.local:3001;
    least_conn;  # Load balancing algorithm
}

location /api/ {
    proxy_pass http://backup_api_cluster;
}
```

### Database Scaling

```sql
-- Monitor query performance
SET STATISTICS IO ON;
SET STATISTICS TIME ON;

-- Add partitioning for large tables
ALTER TABLE [dbo].[backup_jobs] 
ADD CONSTRAINT CK_BackupJobs_Year
    CHECK (YEAR([start_time]) >= 2020);
```

---

## Troubleshooting

### API Won't Connect to Database

```powershell
# Test SQL Server connectivity
$connectionString = "Server=sql-server;Database=backup_monitor;Uid=sa;Pwd=password;"
$connection = New-Object System.Data.SqlClient.SqlConnection($connectionString)
$connection.Open()
```

### High Memory Usage

```bash
# Check Node.js memory
node -e "console.log(Math.round(require('os').freemem() / 1024 / 1024) + 'MB free')"

# Increase memory limit
set NODE_OPTIONS=--max-old-space-size=2048
npm start
```

### Slow Dashboard Load

```sql
-- Check slow queries
sp_executesql N'SELECT * FROM [dbo].[backup_jobs] WHERE YEAR([start_time])=2025'

-- Add missing index
CREATE NONCLUSTERED INDEX IX_BackupJobs_Year
ON [dbo].[backup_jobs] (YEAR([start_time]))
INCLUDE ([status], [server_id], [target_id]);
```

---

**Deployment Complete! 🎉**

Your Backup Monitor is now running in production. Monitor the audit log and API health regularly.
