# Backup Monitor v1.0.0 — คู่มือติดตั้งบน Server ใหม่ (Docker Image)

ติดตั้งจาก image ที่ build ไว้แล้ว ไม่ต้องมี source code และไม่ต้อง `npm install` บนเครื่องปลายทาง

## สิ่งที่อยู่ในแพ็กเกจ

```
backuptrack-v1.0.0/
├── images/
│   ├── backuptrack-1.0.0.tar.gz          # backuptrack-api:1.0.0 + backuptrack-frontend:1.0.0
│   ├── backuptrack-1.0.0.tar.gz.sha256   # ใช้ตรวจว่าไฟล์ไม่เสียระหว่างคัดลอก
│   ├── postgres-15-alpine.tar.gz         # pg_dump / pg_restore สำหรับ restore-db.ps1
│   └── postgres-backup-local.tar.gz      # backup worker สำหรับ setup-backup.ps1
├── sql/                                  # schema + function + user เริ่มต้น (รันซ้ำได้)
│   ├── 01_schema_docker.sql
│   ├── 02_seed_and_functions.sql
│   ├── 03_trend_function.sql
│   └── 04_users_alerts.sql
├── docker-compose.yml                    # ใช้ image: ไม่มี build:
├── .env.example                          # template ของค่าตั้งค่า
├── deploy.sh                             # สำหรับ Linux
├── deploy.ps1                            # สำหรับ Windows
├── restore-db.ps1                        # restore จาก data/*.dump หรือ pg-backups/**/*.sql.gz
├── docker-compose.backup.yml             # backup database อัตโนมัติ
├── setup-backup.ps1                      # เปิดใช้ backup อัตโนมัติ
├── data/backup_monitor_*.dump            # ข้อมูลจาก server เดิม
├── tools/db-init.js                      # สร้าง DB + รัน sql/ (รันใน API image)
└── README-DEPLOY.md
```

## สิ่งที่ Server ใหม่ต้องมี

| รายการ | หมายเหตุ |
|---|---|
| Docker Engine 24+ และ Docker Compose v2.20+ | ตรวจด้วย `docker compose version` (`depends_on.required` ต้องใช้ 2.20 ขึ้นไป) |
| CPU ต้องเป็น **x86_64 / amd64** | image build บน amd64 ถ้าเป็น ARM ต้อง build ใหม่ |
| Port **3114** (API) และ **3113** (UI) ว่าง | และเปิด firewall ให้เครื่อง client เข้าถึงได้ |
| PostgreSQL | ใช้ container ที่มีอยู่แล้ว (`external`) หรือให้สร้างใหม่ (`bundled`) |

> ⚠️ **Port 3114 ถูก build ฝังไว้ใน frontend image** — browser จะเรียก API ที่ `http://<hostname ที่เปิดเว็บ>:3114/api`
> ถ้าต้องเปลี่ยน port API ต้อง build frontend ใหม่: `docker build --build-arg NEXT_PUBLIC_API_PORT=<port> -t backuptrack-frontend:<tag> ./frontend`
> แล้วแก้ `"3114:3001"` ใน `docker-compose.yml` ให้ตรงกัน

## ขั้นตอนติดตั้ง

### 1. คัดลอกโฟลเดอร์ไปที่ server
```bash
scp -r backuptrack-v1.0.0 user@new-server:/opt/
```

### 2. สร้างและแก้ไข `.env`
```bash
cd /opt/backuptrack-v1.0.0
cp .env.example .env
nano .env
```

ค่าที่ **ต้อง** แก้:

| ตัวแปร | ความหมาย |
|---|---|
| `DB_MODE` | `external` = ใช้ PostgreSQL container ที่มีอยู่ / `bundled` = สร้าง `backuptrack-db` ใหม่ |
| `DB_HOST` | external: ชื่อ container ของ DB (เช่น `pg-main`) / bundled: `backuptrack-db` |
| `DB_USER`, `DB_PASSWORD` | user/password ของ PostgreSQL (bundled: จะใช้ค่านี้สร้าง DB ให้) |
| `DB_NETWORK` | docker network ที่ใช้ร่วมกันระหว่าง DB กับ API (ถ้ายังไม่มี script จะสร้างให้) |
| `JWT_SECRET` | สุ่มใหม่ทุก server: `openssl rand -hex 32` |

### 3. รัน deploy
```bash
# Linux
chmod +x deploy.sh && ./deploy.sh

# Windows (PowerShell)
powershell -ExecutionPolicy Bypass -File .\deploy.ps1
```

Script จะทำตามลำดับ: ตรวจ checksum → `docker load` → สร้าง network → สร้าง database และรัน `sql/*.sql` → `docker compose up -d` → เช็ค `/api/health`

### 4. ตรวจสอบ
```bash
docker compose ps
curl http://localhost:3114/api/health      # {"status":"healthy"}
```
เปิดเว็บ: `http://<server-ip>:3113`

## ติดตั้งเองแบบไม่ใช้ script

```bash
docker load -i images/backuptrack-1.0.0.tar.gz
docker network create db-net                     # ถ้ายังไม่มี

# bundled DB (sql/ จะรันอัตโนมัติตอนสร้าง volume ครั้งแรก)
docker compose --profile db up -d

# external DB (ต้องสร้าง DB และรัน sql เอง)
docker network connect db-net pg-main            # ถ้า pg-main ยังไม่อยู่ใน db-net
docker exec pg-main psql -U rootpg -c "CREATE DATABASE backup_monitor ENCODING 'UTF8';"
for f in sql/*.sql; do docker exec -i pg-main psql -U rootpg -d backup_monitor < "$f"; done
docker compose up -d
```

## PostgreSQL ที่ติดตั้งบน Windows (ไม่ได้อยู่ใน Docker)

ตั้ง `.env`: `DB_MODE=external`, `DB_HOST=host.docker.internal` (เครื่องเดียวกัน) หรือ IP ของเครื่อง DB
แล้วรัน `deploy.ps1` ตามปกติ — script จะสร้าง database และรัน SQL ผ่าน API image ให้ (ไม่ต้องมี psql)

PostgreSQL ต้องยอมรับ connection จาก Docker:

1. `postgresql.conf` → `listen_addresses = '*'`
2. `pg_hba.conf` → เพิ่มบรรทัด
   ```
   host  all  all  172.16.0.0/12    scram-sha-256
   host  all  all  192.168.65.0/24  scram-sha-256
   ```
3. Restart service: `Restart-Service postgresql*`
4. เปิด firewall port 5432 สำหรับ Docker (ถ้า Windows Firewall บล็อก)

## ย้ายข้อมูลเดิมมาด้วย (clone database)

ไฟล์ `data/backup_monitor_<วันเวลา>.dump` คือข้อมูลจาก server เดิม และ `restore-db.ps1` ใช้นำเข้าข้อมูลนั้น

```powershell
powershell -ExecutionPolicy Bypass -File .\restore-db.ps1
```

สคริปต์ทำงานตามลำดับ:

1. ตรวจ checksum ของไฟล์ dump แล้วถามยืนยัน (พิมพ์ `YES`)
2. สำรองข้อมูลปัจจุบันของเครื่องนี้ไว้ที่ `data/pre-restore_<วันเวลา>.dump`
3. restore ใน transaction เดียว ถ้ามีขั้นไหน error จะย้อนกลับทั้งหมดและข้อมูลเดิมไม่เปลี่ยน
4. รัน `sql/01` และ `sql/03` ซ้ำ เพื่อเพิ่ม index และ trend function (ไม่เพิ่มข้อมูลตัวอย่าง)
5. แสดงจำนวนแถว แล้ว start `backuptrack-api` ใหม่

ใช้ image `postgres:15-alpine` ที่แนบมาใน `images/` จึงไม่ต้องติดตั้ง psql และไม่ต้องมีอินเทอร์เน็ต

ถ้าต้องการ dump ใหม่บน server เดิม:
```powershell
docker exec pg-main pg_dump -U rootpg -d backup_monitor -Fc --no-owner --no-acl -f /tmp/bm.dump
docker cp pg-main:/tmp/bm.dump .\data\backup_monitor_<yyyyMMdd_HHmm>.dump
```

## Backup database อัตโนมัติ

```powershell
powershell -ExecutionPolicy Bypass -File .\setup-backup.ps1
```

สคริปต์จะเริ่ม container `backuptrack-pgbackup` (image `prodrigestivill/postgres-backup-local`) ซึ่งตั้งค่าเหมือน `pg-backup-worker` บน server เดิม:

| ค่า | ค่าเริ่มต้น | เปลี่ยนได้ใน `.env` |
|---|---|---|
| ความถี่ | ทุกวันเวลา 00:00 (`@daily`) และทำทันทีตอนเริ่ม container | `PG_BACKUP_SCHEDULE` (เช่น `0 2 * * *` = ตี 2) |
| เก็บไว้ | รายวัน 7 / รายสัปดาห์ 4 / รายเดือน 6 | `PG_BACKUP_KEEP_DAYS` / `_WEEKS` / `_MONTHS` |
| ที่เก็บไฟล์ | `.\pg-backups\{daily,weekly,monthly,last}\` | `PG_BACKUP_DIR` (เช่น `E:/pg-backups` ควรอยู่คนละ disk กับ DB) |

ดูสถานะการทำงาน:
```powershell
docker logs backuptrack-pgbackup
docker exec backuptrack-pgbackup curl -s http://localhost:8080/    # ผลการ backup ครั้งล่าสุด
```

**Restore จากไฟล์ backup** (ข้อมูลปัจจุบันจะถูกสำรองไว้ใน `data\pre-restore_*.dump` ก่อน):
```powershell
powershell -ExecutionPolicy Bypass -File .\restore-db.ps1 -DumpFile pg-backups\daily\backup_monitor-20261202.sql.gz
```
ต้องระบุไฟล์ที่มีวันที่ในชื่อ ห้ามใช้ไฟล์ `*-latest.sql.gz` เพราะไฟล์นั้นเป็น symlink ของ Linux ซึ่ง Windows อาจเปิดอ่านไม่ได้ (สคริปต์จะปฏิเสธไฟล์นี้)

## หลังติดตั้ง — สิ่งที่ต้องแก้ฝั่ง SQL Server

สคริปต์ที่ส่งผล backup เข้ามา (`Backup-MsSql-SqlServer.ps1`, `Sync-BackupHistory.ps1`) ต้องแก้ URL ของ API
ให้ชี้มาที่ server ใหม่: `http://<new-server-ip>:3114/api/jobs`

## คำสั่งที่ใช้บ่อย

```bash
docker compose logs -f api            # ดู log
docker compose restart                # restart
docker compose down                   # หยุด (ข้อมูลใน volume ยังอยู่)
docker compose --profile db down      # หยุดรวม DB (bundled)
```

## อัปเกรดเป็นเวอร์ชันถัดไป

บนเครื่อง build (โฟลเดอร์ source):
```bash
docker build -t backuptrack-api:1.0.1 .
docker build --build-arg NEXT_PUBLIC_API_PORT=3114 -t backuptrack-frontend:1.0.1 ./frontend
docker save backuptrack-api:1.0.1 backuptrack-frontend:1.0.1 | gzip > backuptrack-1.0.1.tar.gz
```
บน server: `docker load -i ...` → แก้ tag ใน `docker-compose.yml` → `docker compose up -d`

## ข้อควรระวังด้านความปลอดภัย

- **Login ยังไม่ตรวจรหัสผ่าน** — `routes/auth.js` เช็คแค่ว่ามี username และ `is_active` เท่านั้น
  ใครรู้ username (`admin`) ก็ login ได้ ควรแก้ก่อนเปิดให้เข้าถึงจากนอกวง LAN
- Endpoint `GET /api/summary`, `/api/detail`, `/api/trend`, `/api/servers` และ `POST /api/jobs` ไม่ต้องใช้ token
- ใช้ `JWT_SECRET` และ `DB_PASSWORD` ใหม่ทุก server และอย่า commit `.env`
