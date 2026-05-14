const express = require('express');
const request = require('supertest');
const backupRoutes = require('../../routes/backup');

describe('Backup Routes', () => {
  let app, mockPool;

  beforeEach(() => {
    app = express();
    app.use(express.json());

    mockPool = {
      query: jest.fn()
    };

    const backupRouter = backupRoutes(mockPool);
    app.use('/api', backupRouter);
  });

  describe('GET /servers', () => {
    it('should return active servers', async () => {
      mockPool.query.mockResolvedValueOnce({
        rows: [{ server_name: 'SRV1', display_name: 'Server 1' }]
      });

      const response = await request(app).get('/api/servers');

      expect(response.status).toBe(200);
      expect(response.body).toEqual([{ server_name: 'SRV1', display_name: 'Server 1' }]);
    });

    it('should return 500 on database error', async () => {
      mockPool.query.mockRejectedValueOnce(new Error('DB Error'));

      const response = await request(app).get('/api/servers');

      expect(response.status).toBe(500);
      expect(response.body.error).toBe('Failed to fetch servers');
    });
  });

  describe('GET /summary', () => {
    it('should return 400 if year or month missing', async () => {
      const response = await request(app).get('/api/summary');
      expect(response.status).toBe(400);
    });

    it('should return formatted summary data', async () => {
      const mockDate = new Date('2026-05-12T00:00:00Z');
      mockPool.query.mockResolvedValueOnce({
        rows: [
          {
            backup_date: mockDate,
            server_name: 'SRV1',
            display_name: 'Server 1',
            target_code: 'FULL',
            success_count: 1,
            warn_count: 0,
            fail_count: 0
          }
        ]
      });

      const response = await request(app).get('/api/summary?year=2026&month=5');

      expect(response.status).toBe(200);
      expect(response.body.days[0].date).toBe('2026-05-12');
      expect(response.body.days[0].servers.SRV1.displayName).toBe('Server 1');
    });
  });

  describe('GET /detail', () => {
    it('should return 400 if date missing', async () => {
      const response = await request(app).get('/api/detail');
      expect(response.status).toBe(400);
    });

    it('should return job details for a date', async () => {
      mockPool.query.mockResolvedValueOnce({
        rows: [
          {
            job_id: 1,
            server_name: 'SRV1',
            database_name: 'db1',
            status: 'ok',
            start_time: new Date('2026-05-12T10:00:00Z'),
            duration_seconds: 600,
            file_size_bytes: 1073741824,
            message: 'Success'
          }
        ]
      });

      const response = await request(app).get('/api/detail?date=2026-05-12');

      expect(response.status).toBe(200);
      expect(response.body.jobs[0].jobId).toBe(1);
      expect(response.body.jobs[0].fileSizeGB).toBe('1.00');
      expect(response.body.jobs[0].durationMin).toBe(10);
    });

    it('should return 500 on database error', async () => {
      mockPool.query.mockRejectedValueOnce(new Error('DB Error'));
      const response = await request(app).get('/api/detail?date=2026-05-12');
      expect(response.status).toBe(500);
      expect(response.body.error).toBe('Failed to fetch details');
    });
  });

  describe('GET /trend', () => {
    it('should return trend data using function', async () => {
      mockPool.query.mockResolvedValueOnce({
        rows: [
          {
            backup_date: new Date('2026-05-12T00:00:00Z'),
            total_size_gb: 10.5,
            avg_duration_min: 15,
            success_rate: 100,
            total_jobs: 5,
            ok_jobs: 5,
            warn_jobs: 0,
            fail_jobs: 0
          }
        ]
      });

      const response = await request(app).get('/api/trend');

      expect(response.status).toBe(200);
      expect(response.body.data[0].totalGb).toBe(10.5);
    });

    it('should fallback to raw query if function fails', async () => {
      mockPool.query
        .mockRejectedValueOnce(new Error('Function not found')) // function call fails
        .mockResolvedValueOnce({ // raw query succeeds
          rows: [
            {
              date: '2026-05-12',
              size_bytes: 10737418240,
              avg_duration_sec: 900,
              total: 5,
              ok: 5,
              warn: 0,
              fail: 0
            }
          ]
        });

      const response = await request(app).get('/api/trend');

      expect(response.status).toBe(200);
      expect(response.body.data[0].totalGb).toBe(10);
    });

    it('should return 500 if both function and raw query fail', async () => {
      mockPool.query
        .mockRejectedValueOnce(new Error('Function failed'))
        .mockRejectedValueOnce(new Error('Raw query failed'));

      const response = await request(app).get('/api/trend');

      expect(response.status).toBe(500);
      expect(response.body.error).toBe('Failed to fetch trend');
    });
  });

  describe('POST /jobs', () => {
    it('should create a new job and return 201', async () => {
      mockPool.query
        .mockResolvedValueOnce({ rows: [{ server_id: 1 }] }) // server check
        .mockResolvedValueOnce({ rows: [{ target_id: 1 }] }) // target check
        .mockResolvedValueOnce({ rows: [{ job_id: 123 }] }); // insert

      const response = await request(app)
        .post('/api/jobs')
        .send({
          serverName: 'SRV1',
          targetCode: 'FULL',
          databaseName: 'db1',
          status: 'ok',
          startTime: '2026-05-12T10:00:00Z'
        });

      expect(response.status).toBe(201);
      expect(response.body.jobId).toBe(123);
    });

    it('should return 400 if server or target invalid', async () => {
      mockPool.query
        .mockResolvedValueOnce({ rows: [] }) // server check failed
        .mockResolvedValueOnce({ rows: [{ target_id: 1 }] });

      const response = await request(app)
        .post('/api/jobs')
        .send({
          serverName: 'UNKNOWN',
          targetCode: 'FULL',
          databaseName: 'db1',
          status: 'ok',
          startTime: '2026-05-12T10:00:00Z'
        });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Invalid server or target');
    });
  });
});
