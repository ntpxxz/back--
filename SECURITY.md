# Security Best Practices — Backup Monitor v2.0

## 🔐 Authentication & Authorization

### Password Security

**DO:**
- ✅ Use bcrypt for password hashing (minimum 12 rounds)
- ✅ Enforce strong password policy (12+ chars, special chars)
- ✅ Use random passwords for service accounts
- ✅ Rotate service account passwords quarterly

**DON'T:**
- ❌ Store plaintext passwords in code or config
- ❌ Use default/weak passwords
- ❌ Share password with multiple systems

### Change Default Passwords

```sql
-- IMMEDIATELY change default credentials
UPDATE [dbo].[users]
SET [password_hash] = 'bcrypt_hash_of_strong_password'
WHERE [username] IN ('admin', 'operator');

-- Verify no default passwords remain
SELECT [username], SUBSTRING([password_hash], 1, 10) as prefix
FROM [dbo].[users]
WHERE [password_hash] LIKE '%hashed_%';
```

### JWT Token Security

```env
# Generate a strong JWT secret (use: openssl rand -hex 32)
JWT_SECRET=a7f3b9d8c2e1f5a4b6d9e3c8f1a4b7d9e2c5f8a1b4d7e3a6c9f2b5d8e1a4b7

# Token expiration (default 24h, consider shorter for sensitive operations)
JWT_TOKEN_EXPIRY=24h

# Refresh token for longer sessions
JWT_REFRESH_SECRET=unique_refresh_token_secret
JWT_REFRESH_EXPIRY=7d
```

### Role-Based Access Control (RBAC)

```sql
-- View user roles
SELECT [username], [role], [is_active] FROM [dbo].[users];

-- Enforce principle of least privilege
-- Operators should NOT have admin access
INSERT INTO [dbo].[users] VALUES 
    ('john.operator', 'john@company.local', 'hashed', 'John', 'operator', 1, NULL, GETDATE(), GETDATE());

-- Audit role changes
SELECT * FROM [dbo].[audit_log]
WHERE [action] = 'user_role_changed'
ORDER BY [created_at] DESC;
```

---

## 🛡️ API Security

### HTTPS/TLS

**Production Configuration:**

```nginx
# nginx: Enforce HTTPS
server {
    listen 80;
    server_name backup-monitor.company.local;
    return 301 https://$server_name$request_uri;
}

server {
    listen 443 ssl http2;
    
    # Use TLS 1.2+
    ssl_protocols TLSv1.2 TLSv1.3;
    
    # Strong ciphers only
    ssl_ciphers ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256:ECDHE-ECDSA-AES256-GCM-SHA384;
    
    # HSTS header
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
}
```

### Rate Limiting

```javascript
// In server.js, add rate limiting middleware
const rateLimit = require('express-rate-limit');

const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 5, // 5 requests per IP
    message: 'Too many login attempts, try again later'
});

app.post('/api/auth/login', loginLimiter, async (req, res) => {
    // Login endpoint
});

const apiLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minute
    max: 100 // 100 requests per IP
});

app.use('/api/', apiLimiter);
```

### CORS Configuration

```javascript
// Whitelist trusted origins
const cors = require('cors');

const corsOptions = {
    origin: ['https://backup-monitor.company.local', 'https://admin.company.local'],
    credentials: true,
    methods: ['GET', 'POST'],
    allowedHeaders: ['Content-Type', 'Authorization']
};

app.use(cors(corsOptions));
```

### Input Validation

```javascript
// Validate all API inputs
app.post('/api/jobs', (req, res) => {
    const { serverName, databaseName, status } = req.body;
    
    // Whitelist validation
    const validStatuses = ['ok', 'warn', 'fail', 'running'];
    if (!validStatuses.includes(status)) {
        return res.status(400).json({ error: 'Invalid status' });
    }
    
    // Length validation
    if (serverName.length > 100 || databaseName.length > 200) {
        return res.status(400).json({ error: 'Input too long' });
    }
    
    // SQL injection prevention (use parameterized queries)
    const request = pool.request()
        .input('serverName', sql.NVarChar, serverName)
        .input('databaseName', sql.NVarChar, databaseName);
    
    // Safe from SQL injection ✓
});
```

### SQL Injection Prevention

```javascript
// ✅ SAFE: Parameterized queries
const result = await pool.request()
    .input('username', sql.NVarChar, username)
    .input('email', sql.NVarChar, email)
    .query('SELECT * FROM [dbo].[users] WHERE [username]=@username AND [email]=@email');

// ❌ DANGEROUS: String concatenation
const result = await pool.request()
    .query(`SELECT * FROM [dbo].[users] WHERE username='${username}'`);
// This can be exploited: username="'; DROP TABLE users; --"
```

---

## 🔒 Database Security

### SQL Server Authentication

```sql
-- Use SQL authentication with strong passwords
CREATE LOGIN [backup_api_user] WITH PASSWORD = 'Very$trong&Complex!Pass123';

-- Create database user
CREATE USER [backup_api_user] FOR LOGIN [backup_api_user];

-- Least privilege: Only grant necessary permissions
GRANT SELECT, INSERT, UPDATE ON [dbo].[backup_jobs] TO [backup_api_user];
GRANT EXECUTE ON [dbo].[sp_insert_backup_job] TO [backup_api_user];
GRANT EXECUTE ON [dbo].[sp_get_daily_summary] TO [backup_api_user];

-- Deny dangerous operations
DENY DELETE ON [dbo].[backup_jobs] TO [backup_api_user];
DENY DROP ON DATABASE TO [backup_api_user];
```

### Database Encryption

```sql
-- Enable Transparent Data Encryption (TDE)
CREATE MASTER KEY ENCRYPTION BY PASSWORD = 'Strong!Password123';

CREATE CERTIFICATE MyServerCert
  WITH SUBJECT = 'Backup Monitor TDE';

CREATE DATABASE ENCRYPTION KEY
  WITH ALGORITHM = AES_256
  ENCRYPTION BY SERVER CERTIFICATE MyServerCert;

-- Enable encryption
ALTER DATABASE [backup_monitor] SET ENCRYPTION ON;

-- Verify
SELECT [name], [encryption_state] FROM [sys].[databases];
```

### Backup Security

```sql
-- Encrypt database backups
BACKUP DATABASE [backup_monitor]
TO DISK = 'D:\Backup\backup_monitor.bak'
WITH ENCRYPTION (ALGORITHM = AES_256, 
                 SERVER CERTIFICATE = MyServerCert);

-- Store backups on encrypted network share
-- \\NAS01\Backup (encrypted with Bitlocker)
```

### Audit Logging

```sql
-- Enable SQL Server auditing
CREATE SERVER AUDIT backup_monitor_audit
TO FILE (FILEPATH = 'D:\SQLAudit\')
WITH (QUEUE_DELAY = 1000, ON_FAILURE = CONTINUE);

ALTER SERVER AUDIT backup_monitor_audit WITH (STATE = ON);

-- Create database audit specification
CREATE DATABASE AUDIT SPECIFICATION backup_jobs_audit
FOR SERVER AUDIT backup_monitor_audit
ADD (SELECT, INSERT, UPDATE, DELETE ON [dbo].[backup_jobs] BY PUBLIC)
WITH (STATE = ON);

-- Review audit logs
SELECT * FROM [sys].[fn_get_audit_file]('D:\SQLAudit\*', DEFAULT, DEFAULT)
ORDER BY [event_time] DESC;
```

---

## 📊 Application-Level Audit Log

```sql
-- Your audit_log table tracks all user actions
SELECT * FROM [dbo].[audit_log]
WHERE [created_at] >= DATEADD(HOUR, -24, GETDATE())
ORDER BY [created_at] DESC;

-- Alert on suspicious activity
-- Multiple failed logins
SELECT [user_id], COUNT(*) as failed_attempts
FROM [dbo].[audit_log]
WHERE [action] = 'login_failed'
  AND [created_at] >= DATEADD(HOUR, -1, GETDATE())
GROUP BY [user_id]
HAVING COUNT(*) > 5;

-- Unauthorized data access attempts
SELECT * FROM [dbo].[audit_log]
WHERE [action] LIKE '%unauthorized%'
  AND [created_at] >= DATEADD(DAY, -1, GETDATE());
```

---

## 🚨 PowerShell Script Security

### Secure Password Storage

```powershell
# ❌ DON'T: Store password in script
.\Backup-MsSql-SqlServer.ps1 -ApiPassword "MyPassword123"

# ✅ DO: Use environment variable
$env:BACKUP_API_PASSWORD = "MyPassword123"
.\Backup-MsSql-SqlServer.ps1  # Script reads from env var

# ✅ BETTER: Use Windows Credential Manager
cmdkey /add:backup-api /user:operator /pass:MyPassword123

# ✅ BEST: Use Windows Managed Service Account
# Configure in Task Scheduler with MSA
```

### Script Execution Policy

```powershell
# Set restrictive execution policy
Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser

# Or for system-wide
Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope LocalMachine -Force
```

### Script Signing

```powershell
# Sign PowerShell scripts with a certificate
$cert = Get-ChildItem -Path Cert:\CurrentUser\My -CodeSigningCert
Set-AuthenticodeSignature -FilePath .\Backup-MsSql-SqlServer.ps1 -Certificate $cert

# Verify signature
Get-AuthenticodeSignature .\Backup-MsSql-SqlServer.ps1
```

---

## 🌐 Network Security

### Firewall Rules

```powershell
# Allow only backup servers to connect to API
New-NetFirewallRule -DisplayName "Backup API Access" `
    -Direction Inbound -Action Allow -Protocol TCP -LocalPort 3001 `
    -RemoteAddress 192.168.1.10, 192.168.1.11, 192.168.1.12

# Allow only trusted IPs to access database
# (Configure in SQL Server Network Configuration)
```

### VPN / Private Network

```
Production Setup:
┌──────────────────────────────────────────┐
│          Corporate VPN                   │
│  ┌─────────────────────────────────────┐ │
│  │  Backup Servers (SQLSRV01-05)      │ │
│  │  API Server (backup-api.local)      │ │
│  │  SQL Server (backup-monitor DB)     │ │
│  │  Web Dashboard (backup-web.local)   │ │
│  └─────────────────────────────────────┘ │
│         (encrypted tunnel)                │
└──────────────────────────────────────────┘
```

### DNS Security

```dns
# Use DNSSEC
; dnssec backup-monitor.company.local

# Disable DNS Zone Transfers (prevent enumeration)
; transfer disabled
```

---

## 📋 Security Checklist

- [ ] Change all default passwords
- [ ] Generate strong JWT secret (32+ bytes)
- [ ] Enable HTTPS/TLS with strong ciphers
- [ ] Enable SQL Server encryption (TDE)
- [ ] Enable audit logging (SQL + application)
- [ ] Configure firewall rules
- [ ] Use parameterized queries everywhere
- [ ] Implement rate limiting on API
- [ ] Set CORS to whitelist only trusted origins
- [ ] Enable backup encryption
- [ ] Configure SQL Server authentication (strong passwords)
- [ ] Implement RBAC (Roles)
- [ ] Review audit logs weekly
- [ ] Back up encryption keys securely
- [ ] Document security procedures
- [ ] Train team on security best practices
- [ ] Perform quarterly security audit
- [ ] Update dependencies regularly

---

## 🔍 Incident Response

### Suspected Breach

```sql
-- 1. Check audit log for unauthorized access
SELECT * FROM [dbo].[audit_log]
WHERE [created_at] >= DATEADD(DAY, -1, GETDATE())
  AND ([action] LIKE '%unauthorized%' OR [action] LIKE '%failed%')
ORDER BY [created_at] DESC;

-- 2. Identify affected users
SELECT DISTINCT [user_id] FROM [dbo].[audit_log]
WHERE [created_at] >= DATEADD(HOUR, -24, GETDATE())
  AND [user_id] NOT IN (1, 2); -- Known admin/operator users

-- 3. Reset compromised user accounts
UPDATE [dbo].[users]
SET [password_hash] = 'force_password_reset',
    [is_active] = 0
WHERE [user_id] = 999;

-- 4. Revoke all JWT tokens
-- (tokens are not stored, but clear all sessions in your app)

-- 5. Change JWT secret
-- (update .env file and restart API)

-- 6. Review backup integrity
SELECT * FROM [dbo].[backup_jobs]
WHERE [status] = 'fail'
  AND [created_at] >= DATEADD(DAY, -1, GETDATE());
```

### Data Recovery

```sql
-- Restore from database backup if needed
RESTORE DATABASE [backup_monitor]
FROM DISK = 'D:\Backup\backup_monitor_YYYY-MM-DD.bak'
WITH RECOVERY, REPLACE;
```

---

## 🔄 Security Updates

Monitor for security vulnerabilities:

```bash
# Check for npm vulnerabilities
npm audit

# Update vulnerable packages
npm audit fix

# Check Node.js security updates
node --version  # Keep current

# Subscribe to:
# - Microsoft SQL Server security bulletins
# - Node.js security releases
# - npm security advisories
```

---

## 📞 Security Contact

Report security vulnerabilities to: `security@company.local`

---

**Last Updated**: May 2025  
**Version**: 2.0.0
