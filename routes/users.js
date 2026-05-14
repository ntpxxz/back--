const express = require('express');

const createUsersRouter = (pool) => {
  const router = express.Router();
  router.get('/users', async (req, res) => {
    if (!req.user || req.user.role !== 'admin') return res.status(403).json({ error: 'Admin required' });
    try {
      const result = await pool.query('SELECT user_id, username, email, full_name, role, is_active FROM users');
      res.json(result.rows);
    } catch (err) {
      console.error('Users fetch error:', err);
      res.status(500).json({ error: 'Failed to fetch users' });
    }
  });

  router.get('/me', async (req, res) => {
    if (!req.user) return res.status(401).json({ error: 'Not authenticated' });
    try {
      const result = await pool.query('SELECT user_id, username, email, full_name, role FROM users WHERE user_id = $1', [req.user.user_id]);
      res.json(result.rows[0]);
    } catch (err) {
      console.error('User fetch error:', err);
      res.status(500).json({ error: 'Failed to fetch user' });
    }
  });

  return router;
};

module.exports = createUsersRouter;
