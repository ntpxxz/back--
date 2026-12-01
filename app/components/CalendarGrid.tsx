'use client';

import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { BackupJob, MonthData } from '../hooks/useBackupData';

function dayStatus(jobs: BackupJob[]): 'ok' | 'warn' | 'fail' {
  let hasOk = false, hasWarn = false, hasFail = false;
  jobs.forEach(j => {
    if (j.status === 'ok') hasOk = true;
    else if (j.status === 'warn') hasWarn = true;
    else if (j.status === 'fail') hasFail = true;
  });
  return hasFail ? 'fail' : hasWarn ? 'warn' : 'ok';
}

interface CalendarGridProps {
  year: number;
  month: number;
  data: MonthData;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onSelectDate: (date: string) => void;
  selectedDate: string | null;
  onToday: () => void;
}

const monthNames = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];

const statusColors: Record<'ok' | 'warn' | 'fail', string> = {
  ok: 'bg-green-100',
  warn: 'bg-yellow-100',
  fail: 'bg-red-100',
};

export default function CalendarGrid({
  year, month, data, onPrevMonth, onNextMonth, onSelectDate, selectedDate, onToday
}: CalendarGridProps) {
  const firstDay = new Date(year, month - 1, 1).getDay();
  const daysInMonth = new Date(year, month, 0).getDate();

  const weeks: ({ day: number; date: string; jobs: BackupJob[] } | null)[][] = [];
  let week: ({ day: number; date: string; jobs: BackupJob[] } | null)[] = Array(firstDay).fill(null);
  for (let i = 1; i <= daysInMonth; i++) {
    const dateStr = `${+year}-${+month}-${i}`;
    const jobs = data[dateStr] || [];
    week.push({ day: i, date: dateStr, jobs });
    if (week.length === 7) {
      weeks.push(week);
      week = [];
    }
  }
  if (week.length > 0) {
    weeks.push(week.concat(Array(7 - week.length).fill(null)));
  }

  return (
    <div className="space-y-4">
      {/* Month Header */}
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium text-gray-900">
          {monthNames[month - 1]} {year}
        </h3>
        <div className="flex gap-1">
          <button
            onClick={onPrevMonth}
            className="p-1 hover:bg-gray-100 rounded-lg transition-colors"
            title="Previous month"
          >
            <ChevronLeft size={18} className="text-gray-600" />
          </button>
          <button
            onClick={onNextMonth}
            className="p-1 hover:bg-gray-100 rounded-lg transition-colors"
            title="Next month"
          >
            <ChevronRight size={18} className="text-gray-600" />
          </button>
        </div>
      </div>

      {/* Day labels */}
      <div className="grid grid-cols-7 gap-1 mb-2">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => (
          <div key={i} className="text-center text-xs font-medium text-gray-500 py-1">
            {d}
          </div>
        ))}
      </div>

      {/* Calendar grid */}
      <div className="grid grid-cols-7 gap-1">
        {weeks.map((week, wi) => week.map((cell, di) => {
          const status = cell ? dayStatus(cell.jobs) : undefined;
          const isSelected = selectedDate === cell?.date;
          const isToday = cell && new Date().toLocaleDateString('en-CA') === cell.date;

          return (
            <div key={`${wi}-${di}`} className="aspect-square">
              {!cell ? (
                <div />
              ) : (
                <button
                  onClick={() => onSelectDate(cell.date)}
                  className={`
                    w-full h-full rounded-lg text-xs font-medium transition-all cursor-pointer
                    flex items-center justify-center
                    ${isSelected ? 'ring-2 ring-blue-500 ring-offset-0' : ''}
                    ${isToday ? 'font-bold text-blue-600 bg-blue-50' : ''}
                    ${status ? statusColors[status] : 'hover:bg-gray-100'}
                    ${!status && !isToday ? 'text-gray-700' : ''}
                  `}
                  title={`${cell.jobs.reduce((sum, j) => sum + (j.runCount || 1), 0)} jobs`}
                >
                  {cell.day}
                </button>
              )}
            </div>
          );
        }))}
      </div>

      {/* Legend */}
      <div className="border-t border-gray-200 pt-4 space-y-2 text-xs">
        <div className="flex items-center gap-2">
          <div className="w-3 h-3 rounded bg-green-100 border border-green-300" />
          <span className="text-gray-600">Success</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-3 h-3 rounded bg-yellow-100 border border-yellow-300" />
          <span className="text-gray-600">Warning</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-3 h-3 rounded bg-red-100 border border-red-300" />
          <span className="text-gray-600">Failed</span>
        </div>
      </div>
    </div>
  );
}
