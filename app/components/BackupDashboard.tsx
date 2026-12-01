'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ChevronLeft, ChevronRight, RefreshCw, Menu,
  Calendar, TrendingUp, ChevronUp
} from 'lucide-react';
import { useBackupData, useBackupDetail, type BackupJob, type MonthData } from '../hooks/useBackupData';
import JobHistoryTable from './JobHistoryTable';
import TrendAnalytics from './TrendAnalytics';
import { SkeletonCalendarGrid, SkeletonJobTable, SkeletonMiniCalendar } from './SkeletonLoader';

const PER_PAGE = 20;

function dayStatus(jobs: BackupJob[]): 'ok' | 'warn' | 'fail' {
  let hasOk = false, hasWarn = false, hasFail = false;
  jobs.forEach(j => {
    if (j.status === 'ok') hasOk = true;
    else if (j.status === 'warn') hasWarn = true;
    else if (j.status === 'fail') hasFail = true;
  });
  return hasFail ? 'fail' : hasWarn ? 'warn' : 'ok';
}

interface BackupDashboardProps {
  initialYear?: number;
  initialMonth?: number;
}

const monthNames = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];

export default function BackupDashboard({ initialYear, initialMonth }: BackupDashboardProps) {
  // Get current date in Bangkok timezone (UTC+7) for consistent API queries
  const getBangkokDate = (d: Date) => {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Bangkok',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(d);

    const year = parseInt(parts.find(p => p.type === 'year')?.value || '');
    const month = parseInt(parts.find(p => p.type === 'month')?.value || '');
    const day = parseInt(parts.find(p => p.type === 'day')?.value || '');

    return new Date(year, month - 1, day);
  };

  const now = new Date();
  const bangkokNow = getBangkokDate(now);
  const todayDateStr = `${bangkokNow.getFullYear()}-${String(bangkokNow.getMonth() + 1).padStart(2, '0')}-${String(bangkokNow.getDate()).padStart(2, '0')}`;
  const defaultYear = initialYear || bangkokNow.getFullYear();
  const defaultMonth = initialMonth || bangkokNow.getMonth() + 1;
  const [year, setYear] = useState(defaultYear);
  const [month, setMonth] = useState(defaultMonth);
  const [selDate, setSelDate] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'calendar' | 'details' | 'trends'>('calendar');

  const { data, apiStatus, synced, fetchSummary } = useBackupData(year, month);
  const detailData = selDate ? data[selDate] || [] : [];
  const { jobs, loading, fetchDetail } = useBackupDetail(selDate || '', detailData);

  // Initial mount
  useEffect(() => {
    setMounted(true);
  }, []);

  // Fetch summary on mount and interval
  useEffect(() => {
    if (!mounted) return;
    console.log('📅 Fetching backup data for:', { year, month });
    fetchSummary(year, month);
    const t = setInterval(() => {
      console.log('🔄 Auto-refresh backup data for:', { year, month });
      fetchSummary(year, month);
    }, 60000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted, year, month]);

  // Select today if available, otherwise don't auto-select
  useEffect(() => {
    if (selDate || !data || Object.keys(data).length === 0) return;
    if (data[todayDateStr]) {
      setSelDate(todayDateStr);
    }
  }, [data, selDate, todayDateStr]);

  // Fetch detail when date changes
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (selDate && mounted) {
      setPage(0);
      fetchDetail(selDate);
    }
    // fetchDetail is intentionally omitted from deps — its identity changes
    // every render because fallbackData is a new array ref, which would cause
    // an infinite loop. We only want this to run when selDate or mounted changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selDate, mounted]);

  // Stats calculation
  const stats = useMemo(() => {
    let ok = 0, warn = 0, fail = 0, gb = 0;
    Object.values(data)
      .flat()
      .forEach(j => {
        if (j.status === 'ok') ok++;
        else if (j.status === 'warn') warn++;
        else if (j.status === 'fail') fail++;
        if (j.fileSizeGB) gb += j.fileSizeGB;
      });
    const tot = ok + warn + fail;
    return { ok, warn, fail, tot, gb, rate: tot ? Math.round((ok / tot) * 100) : 0 };
  }, [data]);

  // Month navigation
  const goMonth = useCallback((offset: number) => {
    let m = month + offset;
    let y = year;
    while (m > 12) {
      m -= 12;
      y++;
    }
    while (m < 1) {
      m += 12;
      y--;
    }
    setYear(y);
    setMonth(m);
  }, [year, month]);

  const goToToday = useCallback(() => {
    const bangkokNow = getBangkokDate(new Date());
    setYear(bangkokNow.getFullYear());
    setMonth(bangkokNow.getMonth() + 1);
  }, []);

  // Build calendar weeks
  const firstDay = new Date(year, month - 1, 1).getDay();
  const daysInMonth = new Date(year, month, 0).getDate();
  const weeks: ({ day: number; date: string; jobs: BackupJob[] } | null)[][] = [];
  let week: ({ day: number; date: string; jobs: BackupJob[] } | null)[] = Array(firstDay).fill(null);
  for (let i = 1; i <= daysInMonth; i++) {
    const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(i).padStart(2, '0')}`;
    const cellJobs = data[dateStr] || [];
    week.push({ day: i, date: dateStr, jobs: cellJobs });
    if (week.length === 7) {
      weeks.push(week);
      week = [];
    }
  }
  if (week.length > 0) {
    weeks.push(week.concat(Array(7 - week.length).fill(null)));
  }

  const statusColors: Record<'ok' | 'warn' | 'fail' | 'running', { bg: string; text: string; dot: string; hover: string }> = {
    ok: { bg: 'bg-green-100', text: 'text-green-800', dot: 'bg-green-500', hover: 'hover:bg-green-200' },
    warn: { bg: 'bg-amber-100', text: 'text-amber-800', dot: 'bg-amber-500', hover: 'hover:bg-amber-200' },
    fail: { bg: 'bg-red-100', text: 'text-red-800', dot: 'bg-red-500', hover: 'hover:bg-red-200' },
    running: { bg: 'bg-blue-100', text: 'text-blue-800', dot: 'bg-blue-500', hover: 'hover:bg-blue-200' }
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-gray-50">
      {/* Header */}
      <div className="fixed top-0 left-0 right-0 h-16 border-b border-gray-200 bg-white flex items-center justify-between px-6 shadow-sm z-10 transition-all duration-200">
        <div className="flex items-center gap-4">
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="p-2 hover:bg-gray-100 rounded-lg transition-all duration-200 text-gray-600 hover:text-gray-900"
            title="Toggle sidebar"
          >
            <Menu size={20} />
          </button>
          <div className="flex items-center gap-2">
            <div className="p-1 rounded-lg overflow-hidden">
              <img src="/icon.png" alt="Logo" className="w-8 h-8 object-contain" />
            </div>
            <h1 className="text-xl font-bold text-gray-900 tracking-tight">Backup Monitor</h1>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className={`text-xs font-medium px-2 py-1 rounded-full transition-all duration-300 ${apiStatus === 'on' ? 'bg-green-100 text-green-700' :
            apiStatus === 'load' ? 'bg-amber-100 text-amber-700' :
              'bg-red-100 text-red-700'
            }`}>
            {apiStatus === 'on' ? '● Connected' : apiStatus === 'load' ? '⟳ Loading' : '○ Offline'}
          </div>
          <button
            onClick={() => fetchSummary(year, month)}
            disabled={apiStatus === 'load'}
            className="p-2 hover:bg-gray-100 rounded-lg transition-all duration-200 text-gray-600 hover:text-blue-600 disabled:opacity-50"
            title="Refresh data"
          >
            <RefreshCw size={18} className={apiStatus === 'load' ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Left Sidebar - Mini calendar */}
      <div
        className={`${sidebarOpen ? 'w-80' : 'w-0'
          } transition-all duration-300 overflow-hidden border-r border-gray-200 bg-white flex flex-col fixed left-0 top-16 h-[calc(100vh-64px)] z-20`}
      >
        <div className="p-6 space-y-6 overflow-y-auto flex-1">
          {/* Quick month nav */}
          <div className="space-y-4">
            <h2 className="font-semibold text-gray-900 text-center">
              {monthNames[month - 1]} {year}
            </h2>

            {/* Nav buttons */}
            <div className="flex items-center justify-between gap-2">
              <button
                onClick={() => goMonth(-1)}
                className="flex-1 p-2 hover:bg-gray-100 rounded-lg transition-colors text-gray-600"
                title="Previous month"
              >
                <ChevronLeft size={20} />
              </button>
              <button
                onClick={goToToday}
                className="flex-1 px-3 py-2 text-xs font-semibold text-blue-600 hover:bg-blue-50 rounded-lg transition-colors bg-blue-50 border border-blue-200"
              >
                Today
              </button>
              <button
                onClick={() => goMonth(1)}
                className="flex-1 p-2 hover:bg-gray-100 rounded-lg transition-colors text-gray-600"
                title="Next month"
              >
                <ChevronRight size={20} />
              </button>
            </div>

            {/* Mini calendar */}
            {apiStatus === 'load' ? (
              <SkeletonMiniCalendar />
            ) : (
              <div className="space-y-3 bg-gray-50 p-4 rounded-lg">
                <div className="grid grid-cols-7 gap-1">
                  {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
                    <div key={i} className="text-center text-xs font-medium text-gray-500 py-1">
                      {d}
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-7 gap-1">
                  {weeks.map((week, wi) => week.map((cell, di) => {
                    const isSelected = selDate === cell?.date;
                    const isToday = cell && cell.date === todayDateStr;
                    const hasData = cell && cell.jobs.length > 0;

                    return (
                      <div key={`${wi}-${di}`} className="aspect-square">
                        {!cell ? (
                          <div />
                        ) : (
                          <button
                            onClick={() => setSelDate(cell.date)}
                            className={`
                              w-full h-full rounded-lg text-xs transition-all cursor-pointer
                              flex items-center justify-center font-medium
                              ${isToday ? 'bg-blue-600 text-white ring-2 ring-blue-400 ring-offset-1' :
                                isSelected ? 'bg-blue-100 text-blue-700' :
                                  hasData ? 'hover:bg-gray-200 text-gray-700' :
                                    'text-gray-400'}
                            `}
                          >
                            {cell.day}
                          </button>
                        )}
                      </div>
                    );
                  }))}
                </div>
              </div>
            )}
          </div>

          {/* Summary */}
          <div className="border-t border-gray-200 pt-4 space-y-3">
            <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Month Summary</h3>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="bg-green-50 rounded-lg p-2 text-center">
                <div className="text-green-600 font-bold text-lg">{stats.ok}</div>
                <div className="text-green-700 text-[10px] mt-0.5">Success</div>
              </div>
              <div className="bg-amber-50 rounded-lg p-2 text-center">
                <div className="text-amber-600 font-bold text-lg">{stats.warn}</div>
                <div className="text-amber-700 text-[10px] mt-0.5">Warning</div>
              </div>
              <div className="bg-red-50 rounded-lg p-2 text-center">
                <div className="text-red-600 font-bold text-lg">{stats.fail}</div>
                <div className="text-red-700 text-[10px] mt-0.5">Failed</div>
              </div>
            </div>
            {stats.tot > 0 && (
              <div className="text-xs text-gray-600 pt-2 border-t border-gray-200">
                <div className="flex justify-between">
                  <span>Success Rate</span>
                  <span className="font-semibold text-gray-900">{stats.rate}%</span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Status */}
        <div className="border-t border-gray-200 p-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-gray-600">Status</span>
            <div className="flex items-center gap-1.5">
              <div className={`w-2 h-2 rounded-full ${apiStatus === 'on' ? 'bg-green-500' : apiStatus === 'load' ? 'bg-amber-500 animate-pulse' : 'bg-red-500'}`} />
              <span className="text-gray-700 font-medium">{apiStatus === 'on' ? 'Ready' : apiStatus === 'load' ? 'Loading...' : 'Offline'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content - Large Calendar */}
      <div className={`${sidebarOpen ? 'ml-80' : 'ml-0'} flex-1 flex flex-col transition-all duration-300 mt-16`}>
        {/* Tab Navigation */}
        <div className="border-b border-gray-200 bg-white flex gap-2 px-6">
          <button
            onClick={() => setTab('calendar')}
            className={`px-4 py-3 text-sm font-semibold transition-all duration-200 flex items-center gap-2 border-b-2 ${tab === 'calendar' || tab === 'details'
              ? 'text-blue-600 border-blue-600 bg-blue-50/30'
              : 'text-gray-600 border-transparent hover:text-blue-600 hover:border-blue-300'
              }`}
          >
            <Calendar size={16} /> Calendar
          </button>
          <button
            onClick={() => setTab('trends')}
            className={`px-4 py-3 text-sm font-semibold transition-all duration-200 flex items-center gap-2 border-b-2 ${tab === 'trends'
              ? 'text-blue-600 border-blue-600 bg-blue-50/30'
              : 'text-gray-600 border-transparent hover:text-blue-600 hover:border-blue-300'
              }`}
          >
            <TrendingUp size={16} /> Trends
          </button>
        </div>

        {/* Content Area */}
        {tab === 'calendar' && (
          <div className="flex-1 flex flex-col overflow-hidden animate-fadeIn">
            {/* Calendar Grid Header */}
            <div className="border-b border-gray-200 bg-white px-8 py-6 transition-colors duration-200">
              <div className="flex items-center justify-between">
                <h2 className="text-4xl font-bold text-gray-900">
                  {monthNames[month - 1]} <span className="text-gray-500 font-semibold">{year}</span>
                </h2>
                <div className="flex gap-2">
                  <button
                    onClick={() => goMonth(-1)}
                    className="p-2 hover:bg-gray-100 rounded-lg transition-all duration-200 text-gray-600 hover:text-gray-900"
                  >
                    <ChevronLeft size={24} />
                  </button>
                  <button
                    onClick={goToToday}
                    className="px-6 py-2 text-sm font-semibold text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg transition-all duration-200 border border-blue-200"
                  >
                    Today
                  </button>
                  <button
                    onClick={() => goMonth(1)}
                    className="p-2 hover:bg-gray-100 rounded-lg transition-all duration-200 text-gray-600 hover:text-gray-900"
                  >
                    <ChevronRight size={24} />
                  </button>
                </div>
              </div>
            </div>

            {/* Large Calendar Grid */}
            <div className="flex-1 overflow-hidden bg-white flex flex-col">
              <div className="flex-1 flex flex-col pt-2 px-6 pb-6">
                {apiStatus === 'load' ? (
                  <SkeletonCalendarGrid />
                ) : (
                  <>
                    {/* Day names */}
                    <div className="grid grid-cols-7 gap-[1px] bg-gray-200 border-t border-l border-r border-gray-200 text-sm">
                      {['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'].map((d) => (
                        <div key={d} className="text-center font-medium text-gray-500 py-2 bg-white">
                          {d}
                        </div>
                      ))}
                    </div>

                    {/* Calendar grid */}
                    <div className="grid grid-cols-7 auto-rows-fr flex-1 border-t border-l border-gray-200">
                      {weeks.map((week, wi) => week.map((cell, di) => {
                        const isSelected = selDate === cell?.date;
                        const isToday = cell && cell.date === todayDateStr;

                        return (
                          <div
                            key={`${wi}-${di}`}
                            className={`
                          relative group flex flex-col min-h-0 overflow-hidden
                          ${!cell ? 'bg-gray-50' : 'bg-white hover:bg-gray-50 cursor-pointer transition-colors'}
                          ${isSelected ? 'bg-blue-50/50' : ''}
                          ${isToday ? 'ring-1 ring-blue-400 ring-inset' : ''}
                          border-r border-b border-gray-200
                        `}
                            onClick={() => {
                              if (cell) {
                                setSelDate(cell.date);
                                setTab('details');
                              }
                            }}
                          >
                            {cell && (
                              <>
                                <div className="text-center md:text-right pt-2 pr-2">
                                  <span className={`inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-semibold ${isToday ? 'bg-blue-600 text-white' : 'text-gray-600'}`}>
                                    {cell.day}
                                  </span>
                                </div>
                                <div className="flex-1 overflow-y-auto px-1 pb-1 space-y-[2px] custom-scrollbar mt-1">
                                  {cell.jobs.slice(0, 4).map(job => {
                                    const st = job.status as 'ok' | 'warn' | 'fail' | 'running';
                                    const bg = st === 'fail' ? 'bg-red-500' : st === 'warn' ? 'bg-amber-500' : st === 'running' ? 'bg-blue-500' : 'bg-green-500';

                                    return (
                                      <div key={job.jobId} className={`truncate text-[11px] px-1.5 py-0.5 rounded text-white font-medium ${bg} shadow-sm opacity-90 hover:opacity-100`}>
                                        {job.serverName}: {job.targetCode}
                                      </div>
                                    );
                                  })}
                                  {cell.jobs.length > 4 && (
                                    <div className="text-[11px] font-semibold text-gray-600 pl-1.5 hover:text-gray-900">
                                      {cell.jobs.length - 4} more
                                    </div>
                                  )}
                                </div>
                              </>
                            )}
                          </div>
                        );
                      }))}
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* The Selected Date Modal is intentionally removed; we now use the Details Tab below */}
          </div>
        )}

        {/* Details Tab */}
        {tab === 'details' && selDate && (
          <div className="flex-1 overflow-auto bg-gray-50 flex flex-col animate-fadeIn">
            <div className="bg-white border-b border-gray-200 px-8 py-6 sticky top-0 z-10">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setTab('calendar')}
                  className="p-2 hover:bg-gray-100 rounded-lg transition-all duration-200 text-gray-600 hover:text-gray-900"
                  title="Back to Calendar"
                >
                  <ChevronUp size={20} />
                </button>
                <div>
                  <h3 className="text-3xl font-bold text-gray-900">
                    {new Date(selDate).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
                  </h3>
                  <p className="text-sm text-gray-500 mt-1">Backup job details</p>
                </div>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-8">
              <div className="bg-white rounded-lg border border-gray-200 shadow-sm">
                {loading && !jobs.length ? (
                  <div className="p-6">
                    <SkeletonJobTable />
                  </div>
                ) : jobs.length === 0 ? (
                  <div className="text-center py-12">
                    <div className="text-gray-400 mb-3">
                      <Calendar size={48} className="mx-auto opacity-20" />
                    </div>
                    <h4 className="text-gray-900 font-semibold mb-1">No backups on this date</h4>
                    <p className="text-sm text-gray-600">Select a different date to view backup details</p>
                  </div>
                ) : (
                  <JobHistoryTable
                    jobs={jobs}
                    loading={loading}
                    page={page}
                    onPageChange={setPage}
                    perPage={PER_PAGE}
                    search={search}
                    onSearchChange={setSearch}
                  />
                )}
              </div>
            </div>
          </div>
        )}

        {/* Trends Tab */}
        {tab === 'trends' && mounted && (
          <TrendAnalytics />
        )}
      </div>
    </div>
  );
}
