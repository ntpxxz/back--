import { useState, useCallback, useEffect } from 'react';

export interface BackupJob {
  jobId: number | string;
  serverName: string;
  displayName: string;
  targetCode: string;
  targetName?: string;
  databaseName: string;
  backupType: string;
  status: 'ok' | 'warn' | 'fail' | 'running';
  startTime: string;
  endTime?: string;
  durationMin: number | null;
  fileSizeGB: number | null;
  message?: string;
  _isSummary?: boolean;
  runCount?: number;
}

export interface SummaryTarget {
  targetCode: string;
  targetName?: string;
  status: 'ok' | 'warn' | 'fail';
  totalSizeGB?: number;
  avgDurationMin?: number;
  success: number;
  warn: number;
  fail: number;
}

export interface SummaryServer {
  serverName: string;
  displayName: string;
  targets: { [key: string]: SummaryTarget };
}

export interface SummaryDay {
  date: string;
  servers: { [key: string]: SummaryServer };
}

export type MonthData = { [key: string]: BackupJob[] };
export type ApiStatus = 'on' | 'off' | 'load';

// Detect API URL dynamically based on browser's location to support different networks
const getApiUrl = () => {
  if (typeof window !== 'undefined') {
    return `${window.location.protocol}//${window.location.hostname}:3111/api`;
  }
  return process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3111/api';
};

const API = getApiUrl();

export function useBackupData(year: number, month: number) {
  const [data, setData] = useState<MonthData>({});
  const [apiStatus, setApiStatus] = useState<ApiStatus>('load');
  const [synced, setSynced] = useState('—');

  const fetchSummary = useCallback(async (y: number, m: number) => {
    setApiStatus('load');
    try {
      const r = await fetch(`${API}/summary?year=${y}&month=${m}`, {
        signal: AbortSignal.timeout(4000),
      });
      if (!r.ok) throw new Error(`API error: ${r.status}`);

      const d = await r.json();
      const dict: MonthData = {};

      (d.days || []).forEach((day: SummaryDay) => {
        const k = day.date;
        const list: BackupJob[] = [];

        Object.values(day.servers).forEach((s: SummaryServer) => {
          Object.values(s.targets).forEach((t: SummaryTarget) => {
            list.push({
              jobId: `${s.serverName}-${t.targetCode}`,
              serverName: s.serverName,
              displayName: s.displayName,
              targetCode: t.targetCode,
              targetName: t.targetName || t.targetCode,
              databaseName: '—',
              backupType: 'FULL',
              status: t.status,
              fileSizeGB: t.totalSizeGB ? +t.totalSizeGB : null,
              durationMin: t.avgDurationMin || null,
              message: `${t.success}✓ ${t.warn}⚠ ${t.fail}✕`,
              startTime: day.date + 'T00:00:00Z',
              _isSummary: true,
            });
          });
        });

        dict[k] = list;
      });

      setData(dict);
      setApiStatus('on');
      setSynced(
        new Date().toLocaleTimeString('th-TH', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
    } catch (err) {
      console.error('Failed to fetch summary:', err);
      setApiStatus('off');
    }
  }, []);

  return { data, apiStatus, synced, fetchSummary };
}

export function useBackupDetail(date: string, fallbackData: BackupJob[]) {
  const [jobs, setJobs] = useState<BackupJob[]>(fallbackData);
  const [loading, setLoading] = useState(false);

  const fetchDetail = useCallback(async (dateStr: string) => {
    if (!dateStr) return;
    setLoading(true);
    const [y, m, d] = dateStr.split('-');
    const iso = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;

    try {
      const r = await fetch(`${API}/detail?date=${iso}`);
      if (r.ok) {
        const data = await r.json();
        setJobs(
          (data.jobs || []).map((j: BackupJob) => ({
            ...j,
            status: j.status.toLowerCase() as BackupJob['status'],
          }))
        );
        setLoading(false);
        return;
      }
    } catch (err) {
      console.error('Failed to fetch detail:', err);
    }

    setJobs(fallbackData);
    setLoading(false);
  }, [fallbackData]);

  return { jobs, loading, fetchDetail };
}
