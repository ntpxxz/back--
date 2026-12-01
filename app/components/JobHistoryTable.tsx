'use client';

import React, { useMemo } from 'react';
import { Check, X, Clock, ChevronDown, ChevronUp, AlertCircle, Download, FileText } from 'lucide-react';

import type { BackupJob } from '../hooks/useBackupData';

interface JobHistoryTableProps {
  jobs: BackupJob[];
  loading: boolean;
  page: number;
  onPageChange: (page: number) => void;
  perPage: number;
  search: string;
  onSearchChange: (search: string) => void;
}

const statusConfig = {
  ok: {
    icon: Check,
    bg: 'bg-green-50',
    color: 'text-green-700',
    label: 'Success',
    dot: 'bg-green-500'
  },
  warn: {
    icon: Clock,
    bg: 'bg-yellow-50',
    color: 'text-yellow-700',
    label: 'Warning',
    dot: 'bg-yellow-500'
  },
  fail: {
    icon: X,
    bg: 'bg-red-50',
    color: 'text-red-700',
    label: 'Failed',
    dot: 'bg-red-500'
  },
  running: {
    icon: Clock,
    bg: 'bg-blue-50',
    color: 'text-blue-700',
    label: 'Running',
    dot: 'bg-blue-500'
  }
};

export default function JobHistoryTable({
  jobs,
  loading,
  page,
  onPageChange,
  perPage,
  search,
  onSearchChange
}: JobHistoryTableProps) {
  const [expanded, setExpanded] = React.useState<Set<string>>(new Set());
  const [sortConfig, setSortConfig] = React.useState<{ key: keyof BackupJob; direction: 'asc' | 'desc' } | null>(null);
  const [typeFilter, setTypeFilter] = React.useState<string>('ALL');

  const filteredJobs = useMemo(() => {
    let result = jobs;
    if (typeFilter !== 'ALL') {
      result = result.filter(j => j.backupType?.toUpperCase() === typeFilter);
    }
    if (search) {
      const q = search.toLowerCase();
      result = result.filter(j =>
        j.serverName.toLowerCase().includes(q) ||
        j.databaseName.toLowerCase().includes(q)
      );
    }
    return result;
  }, [jobs, search, typeFilter]);

  const sortedJobs = useMemo(() => {
    const sortableItems = [...filteredJobs];
    if (sortConfig !== null) {
      sortableItems.sort((a, b) => {
        const aVal = a[sortConfig.key];
        const bVal = b[sortConfig.key];

        if (aVal === null || aVal === undefined) return 1;
        if (bVal === null || bVal === undefined) return -1;

        if (aVal < bVal) return sortConfig.direction === 'asc' ? -1 : 1;
        if (aVal > bVal) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      });
    }
    return sortableItems;
  }, [filteredJobs, sortConfig]);

  const paginatedJobs = useMemo(() => {
    const start = page * perPage;
    return sortedJobs.slice(start, start + perPage);
  }, [sortedJobs, page, perPage]);

  const totalPages = Math.ceil(filteredJobs.length / perPage);

  const handleSort = (key: keyof BackupJob) => {
    let direction: 'asc' | 'desc' = 'asc';
    if (sortConfig && sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
    onPageChange(0);
  };

  const getSortIcon = (columnKey: keyof BackupJob) => {
    if (sortConfig?.key !== columnKey) return <span className="opacity-0 group-hover:opacity-50 transition-opacity"><ChevronDown size={14} className="inline ml-1" /></span>;
    return sortConfig.direction === 'asc' ? <ChevronUp size={14} className="inline ml-1 text-blue-600" /> : <ChevronDown size={14} className="inline ml-1 text-blue-600" />;
  };

  const toggleExpand = (jobId: string) => {
    const newExpanded = new Set(expanded);
    if (newExpanded.has(jobId)) newExpanded.delete(jobId);
    else newExpanded.add(jobId);
    setExpanded(newExpanded);
  };

  const exportToCSV = () => {
    const headers = ['Status', 'Server', 'Database', 'Type', 'Duration (Min)', 'Size (GB)', 'Message'];
    const rows = sortedJobs.map(job => [
      statusConfig[job.status as keyof typeof statusConfig]?.label || job.status,
      `"${job.serverName}"`,
      `"${job.databaseName}"`,
      job.backupType,
      job.durationMin || '0',
      job.fileSizeGB || '0',
      `"${(job.message || '').replace(/"/g, '""').replace(/\n/g, ' ')}"`
    ]);

    const csvContent = [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `backup_jobs_${new Date().toISOString().split('T')[0]}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const exportToTXT = () => {
    const content = sortedJobs.map(job => {
      return `
Server: ${job.serverName}
Database: ${job.databaseName}
Type: ${job.backupType}
Status: ${statusConfig[job.status as keyof typeof statusConfig]?.label || job.status}
Duration: ${job.durationMin}m
Size: ${job.fileSizeGB}GB
Message: ${job.message || 'None'}
--------------------------------------------------`;
    }).join('\n');

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `backup_jobs_${new Date().toISOString().split('T')[0]}.txt`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="bg-white rounded-lg overflow-hidden">
      <div className="p-4 border-b border-gray-200 flex flex-wrap items-center gap-4">
        <div className="flex-1 min-w-[200px] relative">
          <input
            type="text"
            placeholder="Search by server or database..."
            value={search}
            onChange={(e) => {
              onSearchChange(e.target.value);
              onPageChange(0);
            }}
            className="w-full px-4 py-2 bg-gray-50 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value);
            onPageChange(0);
          }}
          className="px-4 py-2 bg-gray-50 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors cursor-pointer"
        >
          <option value="ALL">All Types</option>
          <option value="FULL">FULL</option>
          <option value="DIFF">DIFF</option>
          <option value="LOG">LOG</option>
        </select>

        <div className="flex items-center gap-2 ml-auto">
          <button
            onClick={exportToCSV}
            title="Export to CSV"
            className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
          >
            <Download size={16} />
            <span className="hidden sm:inline">CSV</span>
          </button>
          <button
            onClick={exportToTXT}
            title="Export to TXT"
            className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
          >
            <FileText size={16} />
            <span className="hidden sm:inline">TXT</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-200">
            <tr>
              <th className="px-6 py-3 text-left">
                <button onClick={() => handleSort('status')} className="text-xs font-semibold text-gray-700 uppercase tracking-wider group flex items-center">
                  Status {getSortIcon('status')}
                </button>
              </th>
              <th className="px-6 py-3 text-left">
                <button onClick={() => handleSort('serverName')} className="text-xs font-semibold text-gray-700 uppercase tracking-wider group flex items-center">
                  Server {getSortIcon('serverName')}
                </button>
              </th>
              <th className="px-6 py-3 text-left">
                <button onClick={() => handleSort('databaseName')} className="text-xs font-semibold text-gray-700 uppercase tracking-wider group flex items-center">
                  Database {getSortIcon('databaseName')}
                </button>
              </th>
              <th className="px-6 py-3 text-left">
                <button onClick={() => handleSort('backupType')} className="text-xs font-semibold text-gray-700 uppercase tracking-wider group flex items-center">
                  Type {getSortIcon('backupType')}
                </button>
              </th>
              <th className="px-6 py-3 text-right">
                <button onClick={() => handleSort('durationMin')} className="text-xs font-semibold text-gray-700 uppercase tracking-wider group flex items-center justify-end w-full">
                  Duration {getSortIcon('durationMin')}
                </button>
              </th>
              <th className="px-6 py-3 text-right">
                <button onClick={() => handleSort('fileSizeGB')} className="text-xs font-semibold text-gray-700 uppercase tracking-wider group flex items-center justify-end w-full">
                  Size {getSortIcon('fileSizeGB')}
                </button>
              </th>
              <th className="px-6 py-3 w-8" />
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} className="px-6 py-12 text-center">
                  <Clock className="w-5 h-5 text-gray-400 animate-spin mx-auto mb-2" />
                  <p className="text-sm text-gray-600">Loading jobs...</p>
                </td>
              </tr>
            ) : filteredJobs.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-6 py-12 text-center text-sm text-gray-500">
                  No backup jobs found for this date
                </td>
              </tr>
            ) : (
              paginatedJobs.map(job => {
                const statusInfo = statusConfig[job.status as keyof typeof statusConfig] || statusConfig.ok;

                return (
                  <React.Fragment key={job.jobId}>
                    <tr className="border-b border-gray-200 hover:bg-gray-50 transition-colors">
                      <td className="px-6 py-4">
                        <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium ${statusInfo.bg} ${statusInfo.color}`}>
                          <div className={`w-2 h-2 rounded-full ${statusInfo.dot}`} />
                          {statusInfo.label}
                        </div>
                      </td>
                      <td className="px-6 py-4 text-sm font-mono text-gray-900">{job.serverName}</td>
                      <td className="px-6 py-4 text-sm text-gray-700">{job.databaseName}</td>
                      <td className="px-6 py-4 text-sm text-gray-700">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold uppercase tracking-wider border
                          ${job.backupType?.toUpperCase() === 'FULL' ? 'bg-purple-50 text-purple-700 border-purple-200' :
                            job.backupType?.toUpperCase() === 'DIFF' ? 'bg-orange-50 text-orange-700 border-orange-200' :
                              job.backupType?.toUpperCase() === 'LOG' ? 'bg-cyan-50 text-cyan-700 border-cyan-200' :
                                'bg-gray-100 text-gray-700 border-gray-300'}`}>
                          {job.backupType || 'UNKNOWN'}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right text-sm text-gray-600">{job.durationMin != null ? `${job.durationMin}m` : '—'}</td>
                      <td className="px-6 py-4 text-right text-sm text-gray-600 font-mono">{job.fileSizeGB != null ? `${(+job.fileSizeGB).toFixed(1)}GB` : '—'}</td>
                      <td className="px-6 py-4 text-center">
                        {job.message && (
                          <button
                            onClick={() => toggleExpand(String(job.jobId))}
                            className="p-1 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer text-gray-600 hover:text-gray-900"
                          >
                            <ChevronDown
                              size={16}
                              className={`transition-transform ${expanded.has(String(job.jobId)) ? 'rotate-180' : ''}`}
                            />
                          </button>
                        )}
                      </td>
                    </tr>
                    {expanded.has(String(job.jobId)) && job.message && (
                      <tr className="border-b border-gray-200 bg-gray-50/50 shadow-inner">
                        <td colSpan={7} className="px-6 py-4">
                          <div className="space-y-2">
                            <p className="text-xs font-semibold text-gray-700 uppercase tracking-wider">Error Details</p>
                            <pre className="text-xs text-gray-700 bg-white p-4 rounded-lg border border-gray-200 overflow-auto max-h-40 font-mono">
                              {job.message}
                            </pre>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {filteredJobs.length > perPage && (
        <div className="flex items-center justify-between px-6 py-4 bg-gray-50 border-t border-gray-200">
          <span className="text-sm text-gray-600">
            Page <span className="font-medium text-gray-900">{page + 1}</span> of <span className="font-medium text-gray-900">{totalPages}</span>
          </span>
          <div className="flex gap-2">
            <button
              onClick={() => onPageChange(page - 1)}
              disabled={page === 0}
              className="px-4 py-2 text-sm bg-gray-100 hover:bg-gray-200 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors font-medium cursor-pointer text-gray-700"
            >
              ← Previous
            </button>
            <button
              onClick={() => onPageChange(page + 1)}
              disabled={page === totalPages - 1}
              className="px-4 py-2 text-sm bg-gray-100 hover:bg-gray-200 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors font-medium cursor-pointer text-gray-700"
            >
              Next →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
