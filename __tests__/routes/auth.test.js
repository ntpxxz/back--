const express = require('express');
const request = require('supertest');
const authRoutes = require('../../routes/auth');

describe('Auth Routes', () => {
  let app, mockPool;

  beforeEach(() => {
    app = express();
    app.use(express.json());

    mockPool = {
      query: jest.fn()
    };

    const jwtSecret = 'test-secret';
    const authRouter = authRoutes(mockPool, jwtSecret);
    app.use('/auth', authRouter);
  });

  describe('POST /login', () => {
    it('should return 400 if credentials missing', async () => {
      const response = await request(app)
        .post('/auth/login')
        .send({});

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Missing credentials');
    });

    it('should return 401 if user not found', async () => {
      mockPool.query.mockResolvedValueOnce({ rows: [] });

      const response = await request(app)
        .post('/auth/login')
        .send({ username: 'admin', password: 'wrong' });

      expect(response.status).toBe(401);
      expect(response.body.error).toBe('Invalid credentials');
    });

    it('should return 403 if user inactive', async () => {
      mockPool.query.mockResolvedValueOnce({
        rows: [{ is_active: false, user_id: 1, username: 'admin', email: 'admin@local', role: 'admin' }]
      });

      const response = await request(app)
        .post('/auth/login')
        .send({ username: 'admin', password: 'test' });

      expect(response.status).toBe(403);
      expect(response.body.error).toBe('User inactive');
    });

    it('should return JWT token on successful login', async () => {
      mockPool.query
        .mockResolvedValueOnce({
          rows: [{
            user_id: 1,
            username: 'admin',
            email: 'admin@local',
            role: 'admin',
            is_active: true
          }]
        })
        .mockResolvedValueOnce({ rows: [] });

      const response = await request(app)
        .post('/auth/login')
        .send({ username: 'admin', password: 'test' });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('token');
      expect(response.body.user.username).toBe('admin');
      expect(response.body.user.role).toBe('admin');
    });

    it('should return 500 on database error', async () => {
      mockPool.query.mockRejectedValueOnce(new Error('DB connection failed'));

      const response = await request(app)
        .post('/auth/login')
        .send({ username: 'admin', password: 'test' });

      expect(response.status).toBe(500);
      expect(response.body.error).toBe('Authentication failed');
    });
  });
});
