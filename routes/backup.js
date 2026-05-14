const express = require('express');

const createBackupRouter = (pool) => {
  const router = express.Router();
  const formatDate = (date) => {
    if (!date) return null;
    const d = new Date(date);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };
  router.get('/servers', async (req, res) => {
    try {
      const result = await pool.query('SELECT server_name, display_name FROM servers WHERE is_active = TRUE');
      res.json(result.rows);
    } catch (err) {
      console.error('Servers fetch error:', err);
      res.status(500).json({ error: 'Failed to fetch servers' });
    }
  });

  router.get('/summary', async (req, res) => {
    const { year, month } = req.query;
    if (!year || !month) return res.status(400).json({ error: 'year and month required' });
    try {
      const result = await pool.query(
        `SELECT 
          to_char((j.start_time AT TIME ZONE 'Asia/Bangkok')::DATE, 'YYYY-MM-DD') as backup_date,
          s.server_name,
          s.display_name,
          t.target_code,
          t.target_name,
          COUNT(*) as total_jobs,
          COUNT(*) FILTER (WHERE j.status = 'ok') as success_count,
          COUNT(*) FILTER (WHERE j.status = 'warn') as warn_count,
          COUNT(*) FILTER (WHERE j.status = 'fail') as fail_count,
          SUM(j.file_size_bytes) as total_size_bytes,
          AVG(j.duration_seconds) as avg_duration_sec,
          CASE 
            WHEN COUNT(*) FILTER (WHERE j.status = 'fail') > 0 THEN 'fail'
            WHEN COUNT(*) FILTER (WHERE j.status = 'warn') > 0 THEN 'warn'
            ELSE 'ok'
          END as day_status
        FROM backup_jobs j
        JOIN servers s ON s.server_id = j.server_id
        JOIN backup_targets t ON t.target_id = j.target_id
        WHERE EXTRACT(YEAR FROM j.start_time AT TIME ZONE 'Asia/Bangkok') = $1::INT
          AND EXTRACT(MONTH FROM j.start_time AT TIME ZONE 'Asia/Bangkok') = $2::INT
        GROUP BY 1, 2, 3, 4, 5
        ORDER BY 1, 2, 4`,
        [parseInt(year), parseInt(month)]
      );
      const days = {};
      result.rows.forEach(row => {
        const dateKey = row.backup_date;
        if (!days[dateKey]) days[dateKey] = { date: dateKey, servers: {} };
        const srvKey = row.server_name;
        if (!days[dateKey].servers[srvKey]) days[dateKey].servers[srvKey] = { serverName: srvKey, displayName: row.display_name, targets: {} };
        const tgtKey = row.target_code;
        days[dateKey].servers[srvKey].targets[tgtKey] = { targetCode: tgtKey, success: row.success_count || 0, warn: row.warn_count || 0, fail: row.fail_count || 0, status: row.fail_count > 0 ? 'fail' : row.warn_count > 0 ? 'warn' : 'ok' };
      });
      res.json({ year: parseInt(year), month: parseInt(month), days: Object.values(days) });
    } catch (err) {
      console.error('Summary fetch error:', err);
      res.status(500).json({ error: 'Failed to fetch summary' });
    }
  });

  router.get('/detail', async (req, res) => {
    const { date } = req.query;
    if (!date) return res.status(400).json({ error: 'date required' });
    try {
      const result = await pool.query(
        'SELECT * FROM fn_get_day_detail($1::DATE)',
        [date]
      );
      const jobs = result.rows.map(row => ({ jobId: row.job_id, serverName: row.server_name, databaseName: row.database_name, backupType: row.backup_type, status: row.status, startTime: row.start_time?.toISOString(), durationMin: row.duration_seconds ? Math.round(row.duration_seconds / 60) : null, fileSizeGB: row.file_size_bytes ? (row.file_size_bytes / (1024 ** 3)).toFixed(2) : null, message: row.message }));
      res.json({ date, jobs });
    } catch (err) {
      console.error('Detail fetch error:', err);
      res.status(500).json({ error: 'Failed to fetch details' });
    }
  });

  router.post('/jobs', async (req, res) => {
    const { serverName, targetCode, databaseName, status, startTime, endTime, fileSizeBytes } = req.body;
    if (!serverName || !targetCode || !databaseName || !status || !startTime) return res.status(400).json({ error: 'Missing fields' });
    try {
      const serverResult = await pool.query('SELECT server_id FROM servers WHERE server_name = $1', [serverName]);
      const targetResult = await pool.query('SELECT target_id FROM backup_targets WHERE target_code = $1', [targetCode]);
      if (!serverResult.rows.length || !targetResult.rows.length) return res.status(400).json({ error: 'Invalid server or target' });
      const result = await pool.query(
        'INSERT INTO backup_jobs (server_id, target_id, database_name, backup_type, status, start_time, end_time, file_size_bytes) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING job_id',
        [serverResult.rows[0].server_id, targetResult.rows[0].target_id, databaseName, 'FULL', status, new Date(startTime), endTime ? new Date(endTime) : null, fileSizeBytes || null]
      );
      res.status(201).json({ jobId: result.rows[0].job_id });
    } catch (err) {
      console.error('Job creation error:', err);
      res.status(500).json({ error: 'Failed to create job' });
    }
  });

  router.get('/trend', async (req, res) => {
    const { days, server } = req.query;
    const nDays = parseInt(days) || 30;
    const srv = server || 'all';
    try {
      const result = await pool.query(`
        SELECT
          to_char((j.start_time AT TIME ZONE 'Asia/Bangkok')::DATE, 'YYYY-MM-DD') AS date,
          SUM(j.file_size_bytes)::BIGINT AS size_bytes,
          AVG(j.duration_seconds)::NUMERIC AS avg_duration_sec,
          COUNT(*) AS total,
          COUNT(*) FILTER (WHERE j.status = 'ok') AS ok,
          COUNT(*) FILTER (WHERE j.status = 'warn') AS warn,
          COUNT(*) FILTER (WHERE j.status = 'fail') AS fail
        FROM backup_jobs j
        JOIN servers s ON s.server_id = j.server_id
        WHERE (j.start_time AT TIME ZONE 'Asia/Bangkok')::DATE >= CURRENT_DATE - $1::INT
          AND ($2 = 'all' OR s.server_name = $2)
        GROUP BY 1
        ORDER BY date ASC
      `, [nDays, srv]);

      const trend = result.rows.map(r => ({
        date: formatDate(r.date),
        totalGb: r.size_bytes ? parseFloat((r.size_bytes / (1024 ** 3)).toFixed(2)) : 0,
        avgDurationMin: r.avg_duration_sec ? Math.round(r.avg_duration_sec / 60) : 0,
        successRate: r.total ? Math.round((r.ok / r.total) * 100) : 0,
        total: parseInt(r.total),
        ok: parseInt(r.ok),
        warn: parseInt(r.warn),
        fail: parseInt(r.fail)
      }));

      const topDbResult = await pool.query(`
        SELECT j.database_name, MAX(j.file_size_bytes) as size_bytes
        FROM backup_jobs j
        JOIN servers s ON s.server_id = j.server_id
        WHERE (j.start_time AT TIME ZONE 'Asia/Bangkok')::DATE >= CURRENT_DATE - $1::INT
          AND ($2 = 'all' OR s.server_name = $2)
          AND j.file_size_bytes IS NOT NULL
        GROUP BY j.database_name
        ORDER BY size_bytes DESC
        LIMIT 10
      `, [nDays, srv]);

      const topDatabases = topDbResult.rows.map(r => ({
        name: r.database_name,
        sizeGb: parseFloat((r.size_bytes / (1024 ** 3)).toFixed(2))
      }));

      res.json({ days: nDays, server: srv, data: trend, topDatabases });
    } catch (err) {
      console.error('Trend fetch error:', err);
      res.status(500).json({ error: 'Failed to fetch trend' });
    }
  });

  return router;
};

module.exports = createBackupRouter;
