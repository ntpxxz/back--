const express = require('express');
const request = require('supertest');
const usersRoutes = require('../../routes/users');

describe('Users Routes', () => {
  let app, mockPool;

  beforeEach(() => {
    app = express();
    app.use(express.json());

    mockPool = {
      query: jest.fn()
    };

    // Middleware to mock req.user
    app.use((req, res, next) => {
      // Default to no user, can be overridden in tests
      req.user = null;
      next();
    });

    const usersRouter = usersRoutes(mockPool);
    app.use('/api', usersRouter);
  });

  describe('GET /users', () => {
    it('should return 403 if user is not admin', async () => {
      app.use((req, res, next) => {
        req.user = { user_id: 1, role: 'viewer' };
        next();
      });

      const response = await request(app).get('/api/users');
      expect(response.status).toBe(403);
      expect(response.body.error).toBe('Admin required');
    });

    it('should return users if user is admin', async () => {
      // Re-create app for this test to inject admin user
      const adminApp = express();
      adminApp.use(express.json());
      adminApp.use((req, res, next) => {
        req.user = { user_id: 1, role: 'admin' };
        next();
      });
      adminApp.use('/api', usersRoutes(mockPool));

      mockPool.query.mockResolvedValueOnce({
        rows: [{ user_id: 1, username: 'admin', role: 'admin' }]
      });

      const response = await request(adminApp).get('/api/users');
      expect(response.status).toBe(200);
      expect(response.body).toEqual([{ user_id: 1, username: 'admin', role: 'admin' }]);
    });

    it('should return 500 on database error', async () => {
      const adminApp = express();
      adminApp.use(express.json());
      adminApp.use((req, res, next) => {
        req.user = { user_id: 1, role: 'admin' };
        next();
      });
      adminApp.use('/api', usersRoutes(mockPool));

      mockPool.query.mockRejectedValueOnce(new Error('DB Error'));
      const response = await request(adminApp).get('/api/users');
      expect(response.status).toBe(500);
      expect(response.body.error).toBe('Failed to fetch users');
    });
  });

  describe('GET /me', () => {
    it('should return 401 if not authenticated', async () => {
      const response = await request(app).get('/api/me');
      expect(response.status).toBe(401);
    });

    it('should return current user profile', async () => {
      const authApp = express();
      authApp.use(express.json());
      authApp.use((req, res, next) => {
        req.user = { user_id: 1, role: 'admin' };
        next();
      });
      authApp.use('/api', usersRoutes(mockPool));

      mockPool.query.mockResolvedValueOnce({
        rows: [{ user_id: 1, username: 'admin', role: 'admin' }]
      });

      const response = await request(authApp).get('/api/me');
      expect(response.status).toBe(200);
      expect(response.body.username).toBe('admin');
    });

    it('should return 500 on database error', async () => {
      const authApp = express();
      authApp.use(express.json());
      authApp.use((req, res, next) => {
        req.user = { user_id: 1, role: 'admin' };
        next();
      });
      authApp.use('/api', usersRoutes(mockPool));

      mockPool.query.mockRejectedValueOnce(new Error('DB Error'));
      const response = await request(authApp).get('/api/me');
      expect(response.status).toBe(500);
      expect(response.body.error).toBe('Failed to fetch user');
    });
  });
});
