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
  totalJobs?: number;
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
    return `${window.location.protocol}//${window.location.hostname}:${process.env.NEXT_PUBLIC_API_PORT || '3111'}/api`;
  }
  return process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3111/api';
};

const API = getApiUrl();

export function useBackupData(year: number, month: number) {
  const [data, setData] = useState<MonthData>({});
  const [apiStatus, setApiStatus] = useState<ApiStatus>('load');
  const [synced, setSynced] = useState('—');

  const fetchSummary = useCallback(async (y: number, m: number) => {
    if (!y || !m) {
      console.error('Invalid year or month:', { y, m });
      setApiStatus('off');
      return;
    }
    setApiStatus('load');
    try {
      const url = `${API}/summary?year=${y}&month=${m}`;
      console.log('Fetching from:', url);
      const r = await fetch(url, {
        signal: AbortSignal.timeout(8000),
      });
      if (!r.ok) throw new Error(`API error: ${r.status}`);

      const d = await r.json();
      console.log('API response:', d);
      const dict: MonthData = {};

      (d.days || []).forEach((day: SummaryDay) => {
        const k = day.date;
        const list: BackupJob[] = [];

        Object.values(day.servers).forEach((s: SummaryServer) => {
          Object.values(s.targets).forEach((t: SummaryTarget) => {
            const totalJobs = (t.success || 0) + (t.warn || 0) + (t.fail || 0);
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
              runCount: totalJobs,
            });
          });
        });

        dict[k] = list;
      });

      setData(dict);
      setApiStatus('on');
      console.log('Data loaded successfully:', dict);
      setSynced(
        new Date().toLocaleTimeString('th-TH', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
    } catch (err: any) {
      console.error('❌ Failed to fetch summary');
      console.error('Error message:', err?.message);
      console.error('Error details:', err);
      console.error('API URL was:', `${API}/summary?year=${y}&month=${m}`);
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
