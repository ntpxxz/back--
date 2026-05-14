const express = require('express');
const jwt = require('jsonwebtoken');

const createAuthRouter = (pool, jwtSecret) => {
  const router = express.Router();

  router.post('/login', async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ error: 'Missing credentials' });
    try {
      const result = await pool.query('SELECT * FROM users WHERE username = $1', [username]);
      if (!result.rows.length) return res.status(401).json({ error: 'Invalid credentials' });
      const user = result.rows[0];
      if (!user.is_active) return res.status(403).json({ error: 'User inactive' });
      const token = jwt.sign({ user_id: user.user_id, username: user.username, role: user.role }, jwtSecret, { expiresIn: '24h' });
      await pool.query('UPDATE users SET last_login = NOW() WHERE user_id = $1', [user.user_id]);
      res.json({ token, user: { user_id: user.user_id, username, email: user.email, role: user.role } });
    } catch (err) {
      console.error('Login error:', err);
      res.status(500).json({ error: 'Authentication failed' });
    }
  });

  return router;
};

module.exports = createAuthRouter;
