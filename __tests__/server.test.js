const request = require('supertest');
const app = require('../server');

// Mock pg.Pool to avoid real DB connection in integration tests
jest.mock('pg', () => {
  const mPool = {
    query: jest.fn(),
    on: jest.fn(),
    end: jest.fn(),
    connect: jest.fn(),
  };
  return { Pool: jest.fn(() => mPool) };
});

const { Pool } = require('pg');
const pool = new Pool();

describe('Server Integration', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('GET /api/health', () => {
    it('should return 200 and healthy status if DB is connected', async () => {
      pool.query.mockResolvedValueOnce({ rows: [{ '1': 1 }] });

      const response = await request(app).get('/api/health');
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ status: 'healthy' });
    });

    it('should return 503 if DB check fails', async () => {
      pool.query.mockRejectedValueOnce(new Error('DB connection failed'));

      const response = await request(app).get('/api/health');
      expect(response.status).toBe(503);
      expect(response.body.error).toBe('Service unavailable');
    });
  });

  describe('JWT Verification Middleware', () => {
    it('should return 401 if no token provided for protected route', async () => {
      const response = await request(app).get('/api/users');
      expect(response.status).toBe(401);
      expect(response.body.error).toBe('No token');
    });

    it('should allow unprotected routes without token', async () => {
      pool.query.mockResolvedValueOnce({ rows: [] }); // /api/servers query
      const response = await request(app).get('/api/servers');
      expect(response.status).toBe(200);
    });
    
    it('should return 401 for invalid token', async () => {
      const response = await request(app)
        .get('/api/users')
        .set('Authorization', 'Bearer invalid-token');
      expect(response.status).toBe(401);
      expect(response.body.error).toBe('Invalid token');
    });
  });
});
