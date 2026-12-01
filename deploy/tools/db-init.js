// ============================================================
//  Create the database (if missing) and apply ../sql/*.sql in order.
//  Runs inside the backuptrack-api image, so no psql is needed:
//    docker run --rm -v <pkg>:/pkg:ro -e DB_HOST=... backuptrack-api:1.0.0 node /pkg/tools/db-init.js
// ============================================================
const fs = require('fs');
const path = require('path');
const { Client } = require('/app/node_modules/pg');

const conn = {
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 5432),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  connectionTimeoutMillis: 10000,
};
const dbName = process.env.DB_NAME || 'backup_monitor';

(async () => {
  console.log(`    connecting to ${conn.host}:${conn.port} as ${conn.user}`);
  const admin = new Client({ ...conn, database: 'postgres' });
  await admin.connect();
  const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
  if (!exists.rowCount) {
    console.log(`    creating database ${dbName}`);
    await admin.query(`CREATE DATABASE "${dbName}" ENCODING 'UTF8'`);
  }
  await admin.end();

  const db = new Client({ ...conn, database: dbName });
  await db.connect();
  const dir = path.join(__dirname, '..', 'sql');
  // SQL_FILES=a.sql,b.sql limits which files run (e.g. skip seed data after a restore)
  const only = process.env.SQL_FILES ? process.env.SQL_FILES.split(',').map((s) => s.trim()) : null;
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql') && (!only || only.includes(f))).sort();
  for (const f of files) {
    console.log(`    applying ${f}`);
    await db.query(fs.readFileSync(path.join(dir, f), 'utf8').replace(/^﻿/, ''));
  }
  await db.end();
})().catch((err) => {
  console.error(`[x] ${err.message}`);
  process.exit(1);
});
