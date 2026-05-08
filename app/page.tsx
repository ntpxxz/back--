"use client";

import React, { useState, useEffect, useMemo } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  CheckCircle2,
  Clock,
  Database,
  ArrowUpRight,
  Filter,
  RefreshCw,
  Search,
  Box,
  Server,
  Activity,
  Calendar as CalendarIcon,
  Circle,
  ShieldCheck,
  Zap,
  Globe
} from 'lucide-react';

// --- Types ---
interface BackupJob {
  jobId: number | string;
  serverName: string;
  displayName: string;
  targetCode: string;
  targetName: string;
  databaseName: string;
  backupType: string;
  status: 'ok' | 'warn' | 'fail' | 'running';
  startTime: string;
  endTime?: string;
  durationMin: number | null;
  fileSizeGB: number | null;
  message?: string;
  _isSummary?: boolean;
}

interface MonthData {
  [key: string]: BackupJob[];
}

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';

export default function Dashboard() {
  const [currentView, setView] = useState('calendar');
  const [now] = useState(new Date());
  const [curYear, setCurYear] = useState(now.getFullYear());
  const [curMonth, setCurMonth] = useState(now.getMonth() + 1);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [monthData, setMonthData] = useState<MonthData>({});
  const [apiStatus, setApiStatus] = useState<'online' | 'offline' | 'loading'>('loading');
  const [detailJobs, setDetailJobs] = useState<BackupJob[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [lastSync, setLastSync] = useState<string>('—');
  const [filterServer, setFilterServer] = useState<string | null>(null);
  const [filterTarget, setFilterTarget] = useState<string | null>(null);

  // --- Fetching Logic ---
  const fetchData = async () => {
    setApiStatus('loading');
    try {
      const res = await fetch(`${API_BASE}/summary?year=${curYear}&month=${curMonth}`, { signal: AbortSignal.timeout(4000) });
      if (!res.ok) throw new Error('API Error');
      const data = await res.json();

      const dict: MonthData = {};
      if (data && data.days) {
        data.days.forEach((day: any) => {
          const [y, m, d] = day.date.split('-');
          const key = `${parseInt(y)}-${parseInt(m)}-${parseInt(d)}`;
          const jobs: BackupJob[] = [];

          Object.values(day.servers).forEach((srv: any) => {
            Object.values(srv.targets).forEach((tgt: any) => {
              jobs.push({
                jobId: `sum-${srv.serverName}-${tgt.targetCode}`,
                serverName: srv.serverName,
                displayName: srv.displayName,
                targetCode: tgt.targetCode,
                targetName: tgt.targetName,
                databaseName: '—',
                backupType: 'FULL',
                status: tgt.status as any,
                fileSizeGB: tgt.totalSizeGB ? parseFloat(tgt.totalSizeGB) : null,
                durationMin: tgt.avgDurationMin,
                message: `${tgt.success}✓ ${tgt.warn}⚠ ${tgt.fail}✕ jobs`,
                startTime: day.date + 'T00:00:00Z',
                _isSummary: true
              });
            });
          });
          dict[key] = jobs;
        });
      }
      setMonthData(dict);
      setApiStatus('online');
      setLastSync(new Date().toLocaleTimeString('th-TH'));
    } catch (err) {
      console.error('Fetch error:', err);
      setApiStatus('offline');
    }
  };

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 60000); // Auto refresh every minute
    return () => clearInterval(interval);
  }, [curYear, curMonth]);

  useEffect(() => {
    if (selectedKey) {
      fetchDetail(selectedKey);
    }
  }, [selectedKey]);

  const fetchDetail = async (key: string) => {
    setLoadingDetail(true);
    const [y, m, d] = key.split('-');
    const dateISO = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;

    try {
      if (apiStatus === 'online') {
        const res = await fetch(`${API_BASE}/detail?date=${dateISO}`);
        if (res.ok) {
          const data = await res.json();
          setDetailJobs(data.jobs || []);
          setLoadingDetail(false);
          return;
        }
      }
    } catch (err) {
      console.error('Detail fetch error:', err);
    }

    setDetailJobs(monthData[key] || []);
    setLoadingDetail(false);
  };

  // --- Summary Calculations ---
  const summary = useMemo(() => {
    let ok = 0, warn = 0, fail = 0;
    Object.values(monthData).forEach(jobs => {
      jobs.forEach(j => {
        if (j.status === 'ok') ok++;
        else if (j.status === 'warn') warn++;
        else if (j.status === 'fail') fail++;
      });
    });
    const total = ok + warn + fail;
    const rate = total ? (ok / total) * 100 : 0;
    return { ok, warn, fail, total, rate };
  }, [monthData]);

  // --- Servers & Targets List ---
  const { availableServers, availableTargets } = useMemo(() => {
    const srvs: { name: string, ok: number, warn: number, fail: number }[] = [];
    const tgts: Set<string> = new Set();
    Object.values(monthData).flat().forEach(j => {
      let s = srvs.find(x => x.name === j.serverName);
      if (!s) {
        s = { name: j.serverName, ok: 0, warn: 0, fail: 0 };
        srvs.push(s);
      }
      s[j.status as 'ok' | 'warn' | 'fail'] = (s[j.status as 'ok' | 'warn' | 'fail'] || 0) + 1;
      tgts.add(j.targetCode);
    });
    return {
      availableServers: srvs.sort((a, b) => a.name.localeCompare(b.name)),
      availableTargets: Array.from(tgts).sort()
    };
  }, [monthData]);

  // --- Calendar Cells ---
  const calendarCells = useMemo(() => {
    const cells = [];
    const firstDay = new Date(curYear, curMonth - 1, 1).getDay();
    const daysIn = new Date(curYear, curMonth, 0).getDate();
    const prevMonthLastDay = new Date(curYear, curMonth - 1, 0).getDate();

    for (let i = 0; i < firstDay; i++) {
      cells.push({ day: prevMonthLastDay - firstDay + i + 1, current: false, key: `prev-${i}` });
    }
    for (let d = 1; d <= daysIn; d++) {
      const key = `${curYear}-${curMonth}-${d}`;
      let jobs = monthData[key] || [];
      if (filterServer) jobs = jobs.filter(j => j.serverName === filterServer);
      if (filterTarget) jobs = jobs.filter(j => j.targetCode === filterTarget);
      cells.push({ day: d, current: true, key, jobs });
    }
    const trail = (7 - (firstDay + daysIn) % 7) % 7;
    for (let i = 1; i <= trail; i++) {
      cells.push({ day: i, current: false, key: `next-${i}` });
    }
    return cells;
  }, [curYear, curMonth, monthData, filterServer, filterTarget]);

  // --- All Jobs Flattened ---
  const allJobsOrdered = useMemo(() => {
    const flattened = Object.values(monthData).flat();
    let filtered = flattened;
    if (filterServer) filtered = filtered.filter(j => j.serverName === filterServer);
    if (filterTarget) filtered = filtered.filter(j => j.targetCode === filterTarget);
    return filtered.sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime());
  }, [monthData, filterServer, filterTarget]);

  const dayStatus = (jobs: BackupJob[]) => {
    if (!jobs || !jobs.length) return null;
    if (jobs.some(j => j.status === 'fail')) return 'fail';
    if (jobs.some(j => j.status === 'warn')) return 'warn';
    return 'ok';
  };

  const changeMonth = (dir: number) => {
    let newMonth = curMonth + dir;
    let newYear = curYear;
    if (newMonth < 1) { newMonth = 12; newYear--; }
    if (newMonth > 12) { newMonth = 1; newYear++; }
    setCurMonth(newMonth);
    setCurYear(newYear);
    setSelectedKey(null);
  };

  const getDayStatusStyle = (jobs: BackupJob[]) => {
    const s = dayStatus(jobs);
    if (s === 'ok') return 'border-b-2 border-ok';
    if (s === 'warn') return 'border-b-2 border-warn';
    if (s === 'fail') return 'border-b-2 border-fail';
    return '';
  };

  const selectedDayStatus = useMemo(() => {
    if (!selectedKey) return 'none';
    return dayStatus(monthData[selectedKey] || []) || 'none';
  }, [selectedKey, monthData]);

  return (
    <div className="min-h-screen flex flex-col font-epilogue bg-paper">

      {/* Masthead */}
      <header className="h-14 masthead flex items-center px-8 bg-paper relative z-30">
        <div className="flex items-center gap-4 h-full pr-6 border-r rule-border">
          <div className="w-8 h-8 bg-ink rounded flex items-center justify-center">
            <Box size={16} className="text-paper" />
          </div>
          <div className="font-display font-extrabold text-[17px] tracking-tighter">
            BackupMonitor<sup className="text-[9px] text-accent font-medium ml-1">SYS</sup>
          </div>
        </div>

        <div className="flex-1 flex items-center gap-6 px-6 font-mono text-[10px] tracking-wider text-ink3">
          <div className="flex items-center gap-2">
            <Activity size={12} className={apiStatus === 'online' ? 'text-ok' : ''} />
            <span>API</span>
            <span className={`font-bold transition-colors ${apiStatus === 'online' ? 'text-ok' : apiStatus === 'offline' ? 'text-fail' : ''}`}>
              {apiStatus.toUpperCase()}
            </span>
          </div>
          <span className="opacity-30">·</span>
          <div className="flex items-center gap-2">
            <Clock size={12} />
            <span>SYNC</span>
            <span className="text-ink2 font-medium">{lastSync}</span>
          </div>
          <span className="opacity-30">·</span>
          <div className="flex items-center gap-2">
            <ShieldCheck size={12} className="text-accent" />
            <span>ENV</span>
            <span className="text-ink2 font-medium">PRODUCTION</span>
          </div>
        </div>

        <div className="pl-6 border-l rule-border flex items-center gap-3">
          <button
            onClick={fetchData}
            title="Force synchronization"
            className="font-mono text-[10px] tracking-widest border rule-border px-3 py-1.5 rounded hover:bg-paper2 transition-colors uppercase flex items-center gap-2 group"
          >
            <RefreshCw size={12} className={`${apiStatus === 'loading' ? 'animate-spin' : 'group-hover:rotate-180 transition-transform duration-500'}`} />
            Refresh
          </button>
        </div>
      </header>

      {/* Status Ticker */}
      <div className="h-8 bg-ink flex items-center px-8 overflow-hidden border-b rule-border relative z-20">
        <div className="font-mono text-[9px] tracking-[.15em] text-accent2 border-r border-white/10 pr-4 mr-4 whitespace-nowrap bg-ink relative z-10">
          LIVE STATUS
        </div>
        <div className="flex gap-12 animate-ticker whitespace-nowrap">
          {Array(3).fill(0).map((_, idx) => (
            <React.Fragment key={idx}>
              {availableServers.map(s => (
                <div key={`${idx}-${s.name}`} className="flex items-center gap-2 text-paper/70 font-mono text-[10px]">
                  <div className={`w-1.5 h-1.5 rounded-full ${s.fail > 0 ? 'bg-accent2 animate-pulse' : s.warn > 0 ? 'bg-warn' : 'bg-green-500'}`} />
                  {s.name} · {s.fail > 0 ? 'CRITICAL' : s.warn > 0 ? 'WARNING' : 'HEALTHY'}
                </div>
              ))}
              {availableServers.length === 0 && <div className="text-white/20 font-mono text-[11px] tracking-widest">CONNECTING TO REAL-TIME CLUSTER FEED...</div>}
            </React.Fragment>
          ))}
        </div>
      </div>

      {/* Main Layout */}
      <div className="flex-1 grid grid-cols-[280px_1fr_320px]">

        {/* Left Panel */}
        <aside className="border-r rule-border flex flex-col bg-paper overflow-y-auto max-h-[calc(100vh-88px)]">

          {/* Calendar Section */}
          <div className="p-6 border-b rule-border">
            <div className="font-mono text-[9px] tracking-[.2em] text-ink3 uppercase mb-4 flex items-center justify-between">
              Calendar
              <CalendarIcon size={10} />
            </div>
            <div className="flex items-center justify-between mb-5">
              <div>
                <div className="font-display font-black text-2xl leading-none">
                  {new Intl.DateTimeFormat('en-US', { month: 'long' }).format(new Date(curYear, curMonth - 1))}
                </div>
                <div className="font-mono text-[11px] text-ink3 mt-1.5 tracking-widest">{curYear}</div>
              </div>
              <div className="flex gap-1">
                <button onClick={() => changeMonth(-1)} className="w-8 h-8 flex items-center justify-center border rule-border rounded hover:bg-paper2 transition-all"><ChevronLeft size={16} /></button>
                <button onClick={() => changeMonth(1)} className="w-8 h-8 flex items-center justify-center border rule-border rounded hover:bg-paper2 transition-all"><ChevronRight size={16} /></button>
              </div>
            </div>

            <div className="mini-calendar">
              <div className="grid grid-cols-7 mb-2 font-mono text-[8px] text-center text-ink3 opacity-60">
                {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(d => <span key={d}>{d}</span>)}
              </div>
              <div className="grid grid-cols-7 gap-[3px]">
                {calendarCells.map(cell => (
                  <button
                    key={cell.key}
                    onClick={() => cell.current && setSelectedKey(cell.key)}
                    disabled={!cell.current}
                    className={`aspect-square flex items-center justify-center text-[10px] font-mono rounded-[2px] transition-all relative
                        ${!cell.current ? 'opacity-10 cursor-default' : 'hover:bg-ink hover:text-paper cursor-pointer'}
                        ${selectedKey === cell.key ? 'bg-ink text-paper font-bold' : ''}
                        ${cell.key === `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}` ? 'text-accent ring-1 ring-inset ring-accent/30' : ''}
                        ${cell.jobs && cell.jobs.length > 0 ? getDayStatusStyle(cell.jobs) : ''}
                      `}
                  >
                    {cell.day}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* This Month Stats */}
          <div className="p-6 border-b rule-border bg-paper2/40">
            <div className="font-mono text-[9px] tracking-[.2em] text-ink3 uppercase mb-4 flex items-center justify-between">
              Analysis
              <Zap size={10} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="bg-paper p-3 border rule-border rounded flex flex-col justify-between hover:border-ok/30 transition-colors">
                <div className="font-display font-black text-2xl text-ok leading-none">{summary.ok}</div>
                <div className="font-mono text-[8px] text-ink3 mt-2 tracking-widest">SUCCESS</div>
              </div>
              <div className="bg-paper p-3 border rule-border rounded flex flex-col justify-between hover:border-warn/30 transition-colors">
                <div className="font-display font-black text-2xl text-warn leading-none">{summary.warn}</div>
                <div className="font-mono text-[8px] text-ink3 mt-2 tracking-widest">WARNING</div>
              </div>
              <div className="bg-paper p-3 border rule-border rounded flex flex-col justify-between hover:border-fail/30 transition-colors">
                <div className="font-display font-black text-2xl text-fail leading-none">{summary.fail}</div>
                <div className="font-mono text-[8px] text-ink3 mt-2 tracking-widest">FAILURE</div>
              </div>
              <div className="bg-paper p-3 border rule-border rounded flex flex-col justify-between hover:border-ink/20 transition-colors">
                <div className="font-display font-black text-2xl text-ink leading-none">{summary.total}</div>
                <div className="font-mono text-[8px] text-ink3 mt-2 tracking-widest">TOTAL</div>
              </div>
            </div>
          </div>

          {/* Sidebar Navigation */}
          <div className="p-6 space-y-8">
            <div>
              <div className="font-mono text-[9px] tracking-[.2em] text-ink3 uppercase mb-4 flex items-center justify-between">
                Views
                <Globe size={10} />
              </div>
              <div className="space-y-1">
                <button
                  onClick={() => setView('calendar')}
                  className={`w-full flex items-center justify-between p-2 rounded text-[11px] font-mono transition-all ${currentView === 'calendar' ? 'bg-ink text-paper' : 'hover:bg-paper2'}`}
                >
                  <span>Calendar Dashboard</span>
                </button>
                <button
                  onClick={() => setView('jobs')}
                  className={`w-full flex items-center justify-between p-2 rounded text-[11px] font-mono transition-all ${currentView === 'jobs' ? 'bg-ink text-paper' : 'hover:bg-paper2'}`}
                >
                  <span>All Job Records</span>
                </button>
              </div>
            </div>

            <div>
              <div className="font-mono text-[9px] tracking-[.2em] text-ink3 uppercase mb-4 flex items-center justify-between">
                Registry
                <Server size={10} />
              </div>
              <div className="space-y-1.5">
                <button
                  onClick={() => setFilterServer(null)}
                  className={`w-full flex items-center justify-between p-2 rounded text-[10px] font-mono transition-all ${filterServer === null ? 'border-l-2 border-accent pl-3' : 'hover:bg-paper2'}`}
                >
                  ALL SERVERS
                </button>
                {availableServers.map(s => (
                  <button
                    key={s.name}
                    onClick={() => setFilterServer(s.name)}
                    className={`w-full flex items-center justify-between p-2.5 border rule-border rounded bg-white/40 hover:bg-paper2 transition-all ${filterServer === s.name ? 'border-2 border-ink bg-paper2' : ''}`}
                  >
                    <span className="font-mono text-[11px] font-bold text-ink">{s.name}</span>
                    <div className="flex gap-1.5">
                      {s.fail > 0 && <span className="w-1.5 h-1.5 rounded-full bg-fail" />}
                      {s.warn > 0 && <span className="w-1.5 h-1.5 rounded-full bg-warn" />}
                      {s.ok > 0 && <span className="w-1.5 h-1.5 rounded-full bg-ok" />}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </aside>

        {/* Right Panel: Content */}
        <main className="flex flex-col bg-paper overflow-hidden relative">

          {currentView === 'calendar' ? (
            <>
              <div className="border-b rule-border px-10 py-8 flex items-end justify-between bg-paper relative z-10">
                <div>
                  <div className="font-display font-black text-6xl tracking-tighter text-ink leading-none">
                    {selectedKey ? selectedKey.split('-')[2] : '—'}
                    <span className="text-accent">
                      {selectedKey ? ' ' + new Intl.DateTimeFormat('en-US', { month: 'short' }).format(new Date(parseInt(selectedKey.split('-')[0]), parseInt(selectedKey.split('-')[1]) - 1)) : ''}
                    </span>
                  </div>
                  <div className="font-mono text-[12px] text-ink3 mt-4 tracking-[0.3em] uppercase">
                    {selectedKey ? new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(new Date(parseInt(selectedKey.split('-')[0]), parseInt(selectedKey.split('-')[1]) - 1, parseInt(selectedKey.split('-')[2]))) : 'NO DATE SELECTED'}
                  </div>
                </div>
                <div className={`font-mono text-[11px] font-bold tracking-widest border-2 px-6 py-3 rounded-sm uppercase transition-all
                  ${selectedDayStatus === 'ok' ? 'bg-ok-bg text-ok border-ok' :
                    selectedDayStatus === 'warn' ? 'bg-warn-bg text-warn border-warn' :
                      selectedDayStatus === 'fail' ? 'bg-fail-bg text-fail border-fail' :
                        'bg-paper2 text-ink3 border-rule'}
                `}>
                  STATUS: {selectedDayStatus.toUpperCase()}
                </div>
              </div>

              <div className="flex-1 p-10 overflow-y-auto">
                {!selectedKey ? (
                  <div className="h-full flex flex-col items-center justify-center text-ink3 opacity-20 select-none">
                    <div className="w-24 h-24 border-2 rule-border rounded-2xl flex items-center justify-center mb-6">
                      <CalendarIcon size={48} strokeWidth={1} />
                    </div>
                    <div className="font-mono text-[12px] tracking-[.3em] text-center">
                      SELECTION REQUIRED
                    </div>
                  </div>
                ) : (
                  <div className="space-y-12">
                    {Array.from(new Set(detailJobs.map(j => j.serverName))).map(srv => {
                      const srvJobs = detailJobs.filter(j => j.serverName === srv);
                      const srvStatus = dayStatus(srvJobs);
                      const okC = srvJobs.filter(j => j.status === 'ok').length;
                      const wrC = srvJobs.filter(j => j.status === 'warn').length;
                      const flC = srvJobs.filter(j => j.status === 'fail').length;

                      return (
                        <div key={srv} className="srv-block">
                          <div className="flex items-center gap-4 pb-4 border-b-2 border-ink mb-8">
                            <Server size={22} strokeWidth={2.5} />
                            <h4 className="font-display font-black text-2xl uppercase italic">{srv}</h4>
                            <div className="ml-auto font-mono text-[11px] text-ink3 flex gap-4 bg-paper2/50 px-4 py-2 rounded-full border rule-border">
                              <span className="flex items-center gap-1.5"><div className="w-1.5 h-1.5 rounded-full bg-ok" /> {okC}</span>
                              {wrC > 0 && <span className="flex items-center gap-1.5"><div className="w-1.5 h-1.5 rounded-full bg-warn" /> {wrC}</span>}
                              {flC > 0 && <span className="flex items-center gap-1.5"><div className="w-1.5 h-1.5 rounded-full bg-fail" /> {flC}</span>}
                            </div>
                          </div>

                          <div className="space-y-6">
                            {Array.from(new Set(srvJobs.map(j => j.targetCode))).map(tgt => {
                              const tgtJobs = srvJobs.filter(j => j.targetCode === tgt);
                              const totalSize = tgtJobs.reduce((acc, j) => acc + (j.fileSizeGB || 0), 0);

                              return (
                                <div key={tgt} className="tgt-block shadow-sm">
                                  <div className="bg-ink border border-ink rounded-t-lg px-5 py-3 flex items-center justify-between text-paper">
                                    <div className="flex items-center gap-3 font-mono text-[11px] font-bold tracking-widest">
                                      <Database size={14} className="text-accent" /> {tgt.toUpperCase()}
                                    </div>
                                    <div className="font-mono text-[10px] opacity-60">
                                      {tgtJobs.length} JOBS · {totalSize.toFixed(1)} GB
                                    </div>
                                  </div>
                                  <div className="border border-t-0 rule-border rounded-b-lg overflow-hidden bg-white/50 backdrop-blur-sm">
                                    <table className="w-full text-left">
                                      <thead>
                                        <tr className="bg-paper3/50 text-[10px] font-mono text-ink2 uppercase border-b rule-border">
                                          <th className="py-3 px-5">Resource</th>
                                          <th className="py-3">Status</th>
                                          <th className="py-3">Time</th>
                                          <th className="py-3">Execute</th>
                                          <th className="py-3">Volume</th>
                                          <th className="py-3 px-5 text-right">Insight</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y rule-border">
                                        {tgtJobs.map((j, idx) => (
                                          <tr key={idx} className="group hover:bg-white transition-colors">
                                            <td className="py-4 px-5">
                                              <span className="font-mono text-[12px] font-black text-ink">{j.databaseName}</span>
                                            </td>
                                            <td className="py-4">
                                              <div className={`inline-flex items-center gap-2 font-mono text-[10px] font-black px-3 py-1 rounded-sm border
                                                        ${j.status === 'ok' ? 'bg-ok-bg text-ok' : j.status === 'warn' ? 'bg-warn-bg text-warn' : 'bg-fail-bg text-fail'}
                                                      `}>
                                                {j.status.toUpperCase()}
                                              </div>
                                            </td>
                                            <td className="py-4 font-mono text-[11px] text-ink2">
                                              {new Date(j.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}
                                            </td>
                                            <td className="py-4 font-mono text-[11px] text-ink2">{j.durationMin || '—'}m</td>
                                            <td className="py-4 font-mono text-[11px] font-bold text-ink">
                                              {j.fileSizeGB ? `${j.fileSizeGB} GB` : '—'}
                                            </td>
                                            <td className="py-4 px-5 text-right font-sans text-xs text-ink3 truncate max-w-[140px]">
                                              {j.message || '—'}
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex flex-col h-full overflow-hidden">
              <div className="p-10 border-b rule-border flex items-end justify-between bg-paper z-20">
                <div>
                  <h2 className="font-display font-black text-4xl uppercase tracking-tighter">Event Logs</h2>
                  <p className="font-mono text-[10px] text-ink3 tracking-widest mt-2 uppercase">CHRONOLOGICAL BACKUP HISTORY</p>
                </div>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-ink3" size={14} />
                  <input
                    type="text"
                    placeholder="SEARCH ENTRIES..."
                    className="bg-paper2 border rule-border rounded-sm py-2 px-10 text-[10px] font-mono focus:outline-none focus:border-ink w-64 uppercase tracking-widest"
                  />
                </div>
              </div>
              <div className="flex-1 p-10 overflow-y-auto">
                <div className="border rule-border rounded-lg overflow-hidden shadow-sm">
                  <table className="w-full text-left border-collapse bg-white/30">
                    <thead className="bg-ink text-paper font-mono text-[9px] uppercase tracking-[.2em] font-black">
                      <tr>
                        <th className="py-4 px-5">Timestamp</th>
                        <th className="py-4">Node</th>
                        <th className="py-4">Resource</th>
                        <th className="py-4">Status</th>
                        <th className="py-4">Metric</th>
                        <th className="py-4 px-5">Insight</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y rule-border">
                      {allJobsOrdered.map((j, idx) => (
                        <tr key={idx} className="hover:bg-paper2 transition-colors">
                          <td className="py-5 px-5 font-mono text-[11px] text-ink3">
                            {new Date(j.startTime).toLocaleString('th-TH', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })}
                          </td>
                          <td className="py-5">
                            <div className="flex flex-col gap-0.5">
                              <span className="font-mono text-[11px] font-black text-ink">{j.serverName}</span>
                              <span className="font-mono text-[8px] text-ink3 uppercase">{j.targetCode}</span>
                            </div>
                          </td>
                          <td className="py-5 font-mono text-[11px] font-bold text-ink2">{j.databaseName}</td>
                          <td className="py-5">
                            <div className={`w-2 h-2 rounded-full ${j.status === 'ok' ? 'bg-ok' : j.status === 'warn' ? 'bg-warn' : 'bg-fail'}`} />
                          </td>
                          <td className="py-5 font-mono text-[11px] text-ink3">
                            {j.fileSizeGB ? `${j.fileSizeGB}G` : '—'} / {j.durationMin}m
                          </td>
                          <td className="py-5 px-5 font-mono text-[10px] text-ink3 italic truncate max-w-[200px]">
                            {j.message || '—'}
                          </td>
                        </tr>
                      ))}
                      {allJobsOrdered.length === 0 && (
                        <tr>
                          <td colSpan={6} className="py-20 text-center font-mono text-[10px] text-ink3 tracking-widest uppercase">
                            NO RECORDS DETECTED IN CLUSTER
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

        </main>

        {/* Right Sidebar */}
        <aside className="border-l rule-border flex flex-col bg-paper overflow-y-auto max-h-[calc(100vh-88px)]">
          <div className="p-6 border-b rule-border space-y-6">

            {/* Targets Section */}
            <div>
              <div className="font-mono text-[9px] tracking-[.2em] text-ink3 uppercase mb-4 flex items-center justify-between">
                Targets
                <Database size={10} />
              </div>
              <div className="space-y-2">
                {availableTargets.map(tgt => {
                  const tgtJobs = Object.values(monthData).flat().filter(j => j.targetCode === tgt);
                  const totalSize = tgtJobs.reduce((acc, j) => acc + (j.fileSizeGB || 0), 0);
                  const statusCount = {
                    ok: tgtJobs.filter(j => j.status === 'ok').length,
                    warn: tgtJobs.filter(j => j.status === 'warn').length,
                    fail: tgtJobs.filter(j => j.status === 'fail').length
                  };
                  return (
                    <div key={tgt} className="bg-paper2 p-3 rounded border rule-border hover:border-ink/30 transition-colors">
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-mono text-[10px] font-bold text-ink uppercase">{tgt}</span>
                        <span className="font-mono text-[9px] text-ink2">{tgtJobs.length} jobs</span>
                      </div>
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-mono text-[9px] text-accent font-bold">{totalSize.toFixed(1)} GB</span>
                        <div className="flex gap-1">
                          {statusCount.ok > 0 && <span className="w-1 h-1 rounded-full bg-ok" />}
                          {statusCount.warn > 0 && <span className="w-1 h-1 rounded-full bg-warn" />}
                          {statusCount.fail > 0 && <span className="w-1 h-1 rounded-full bg-fail" />}
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-1 text-[8px]">
                        <div className="flex items-center gap-1"><div className="w-1 h-1 rounded-full bg-ok" /><span className="text-ink3">{statusCount.ok}</span></div>
                        {statusCount.warn > 0 && <div className="flex items-center gap-1"><div className="w-1 h-1 rounded-full bg-warn" /><span className="text-ink3">{statusCount.warn}</span></div>}
                        {statusCount.fail > 0 && <div className="flex items-center gap-1"><div className="w-1 h-1 rounded-full bg-fail" /><span className="text-ink3">{statusCount.fail}</span></div>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Storage Used Section */}
            <div>
              <div className="font-mono text-[9px] tracking-[.2em] text-ink3 uppercase mb-4 flex items-center justify-between">
                Storage used
                <Box size={10} />
              </div>
              <div className="space-y-2">
                {availableServers.map(s => {
                  const srvJobs = Object.values(monthData).flat().filter(j => j.serverName === s.name);
                  const totalSize = srvJobs.reduce((acc, j) => acc + (j.fileSizeGB || 0), 0);
                  return (
                    <div key={s.name} className="flex items-center justify-between text-[10px] font-mono p-2 bg-paper2 rounded border rule-border/50">
                      <span className="font-bold text-ink">{s.name}</span>
                      <span className="text-accent">{totalSize.toFixed(1)} GB</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Recent Failures Section */}
            <div>
              <div className="font-mono text-[9px] tracking-[.2em] text-ink3 uppercase mb-4 flex items-center justify-between">
                Recent failures
                <AlertCircle size={10} />
              </div>
              <div className="space-y-2">
                {Object.values(monthData).flat()
                  .filter(j => j.status === 'fail')
                  .sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime())
                  .slice(0, 5)
                  .map((j, idx) => (
                    <div key={idx} className="bg-fail-bg border border-fail/30 p-2.5 rounded text-[9px] font-mono">
                      <div className="text-fail font-bold mb-1">{j.databaseName}</div>
                      <div className="text-ink3 text-[8px]">{j.serverName} · {j.targetCode}</div>
                      <div className="text-ink3 text-[8px] mt-1">{j.message || 'Connection timeout'}</div>
                    </div>
                  ))}
                {Object.values(monthData).flat().filter(j => j.status === 'fail').length === 0 && (
                  <div className="text-center py-4 text-ink3 text-[9px]">No failures</div>
                )}
              </div>
            </div>
          </div>
        </aside>
      </div>

      <style jsx global>{`
        @keyframes tickerScroll {
          0% { transform: translateX(0); }
          100% { transform: translateX(-50%); }
        }
        .animate-ticker {
          display: inline-flex;
          animation: tickerScroll 20s linear infinite;
        }
      `}</style>
    </div>
  );
}
