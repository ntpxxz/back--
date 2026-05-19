const express = require('express');
const { Pool } = require('pg');
const jwt = require('jsonwebtoken');
const cors = require('cors');
require('dotenv').config();

const authRoutes = require('./routes/auth');
const backupRoutes = require('./routes/backup');
const userRoutes = require('./routes/users');

const app = express();
const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 5432,
  database: process.env.DB_NAME || 'backup_monitor',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres'
});

const jwtSecret = process.env.JWT_SECRET || 'change-this-secret';
const apiPort = process.env.API_PORT || 3111;

app.use(cors());
app.use(express.json({ limit: '10mb' }));

const verifyToken = (req, res, next) => {
  // Allow login, health check, job reporting (POST), and data dashboard (GET) without token
  if (req.path === '/api/auth/login' ||
    req.path === '/api/health' ||
    (req.path === '/api/jobs' && req.method === 'POST') ||
    (req.path === '/api/jobs/batch' && req.method === 'POST') ||
    (req.method === 'GET' && ['/api/summary', '/api/detail', '/api/trend', '/api/servers'].includes(req.path))) return next();
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No token' });
  try {
    req.user = jwt.verify(token, jwtSecret);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid token' });
  }
};

app.use(verifyToken);

app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'healthy' });
  }
  catch (err) {
    console.error('Health check error:', err);
    res.status(503).json({ error: 'Service unavailable' });
  }
});

app.use('/api/auth', authRoutes(pool, jwtSecret));
app.use('/api', backupRoutes(pool));
app.use('/api', userRoutes(pool));

if (require.main === module) {
  (async () => {
    try {
      await pool.query('SELECT 1');
      console.log('✓ PostgreSQL connected');
      app.listen(apiPort, () => {
        console.log(`✓ API on port ${apiPort}`);
      });
    } catch (err) {
      console.error('Failed to connect to PostgreSQL:', err);
      process.exit(1);
    }
  })();
}

process.on('SIGINT', async () => {
  await pool.end();
  console.log('PostgreSQL pool closed');
  process.exit(0);
});

module.exports = app;
