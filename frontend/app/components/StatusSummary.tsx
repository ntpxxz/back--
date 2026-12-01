'use client';

import React from 'react';
import { AlertCircle, CheckCircle, AlertTriangle } from 'lucide-react';

interface StatusSummaryProps {
  totalServers: number;
  successCount: number;
  warnCount: number;
  failCount: number;
}

export default function StatusSummary({ totalServers, successCount, warnCount, failCount }: StatusSummaryProps) {
  const hasFailures = failCount > 0;
  const hasWarnings = warnCount > 0 && failCount === 0;
  const allHealthy = !hasFailures && !hasWarnings;

  const statusConfig = {
    healthy: {
      bg: 'bg-gradient-to-br from-emerald-50 to-emerald-50/50',
      border: 'border-emerald-200',
      icon: CheckCircle,
      color: 'text-emerald-700',
      bgIcon: 'bg-emerald-100',
      title: 'All systems healthy',
      description: 'All backup jobs completed successfully'
    },
    warning: {
      bg: 'bg-gradient-to-br from-amber-50 to-amber-50/50',
      border: 'border-amber-200',
      icon: AlertTriangle,
      color: 'text-amber-700',
      bgIcon: 'bg-amber-100',
      title: `${warnCount} backup warning${warnCount !== 1 ? 's' : ''}`,
      description: 'Some backups completed with warnings'
    },
    error: {
      bg: 'bg-gradient-to-br from-red-50 to-red-50/50',
      border: 'border-red-200',
      icon: AlertCircle,
      color: 'text-red-700',
      bgIcon: 'bg-red-100',
      title: `${failCount} backup failure${failCount !== 1 ? 's' : ''}`,
      description: 'Immediate attention required'
    }
  };

  const config = hasFailures ? statusConfig.error : hasWarnings ? statusConfig.warning : statusConfig.healthy;
  const Icon = config.icon;

  const successPercent = totalServers > 0 ? Math.round((successCount / totalServers) * 100) : 0;

  return (
    <div className={`rounded-xl p-6 border ${config.bg} ${config.border} shadow-lg backdrop-blur-sm transition-all duration-300`}>
      <div className="flex items-start gap-4">
        <div className={`p-3 rounded-lg ${config.bgIcon}`}>
          <Icon size={24} className={config.color} />
        </div>
        <div className="flex-1">
          <h3 className={`text-lg font-semibold ${config.color} mb-1`}>
            {config.title}
          </h3>
          <p className="text-sm text-gray-600 mb-4">
            {config.description}
          </p>

          <div className="flex items-center gap-4">
            <div className="flex-1">
              <div className="flex items-baseline justify-between mb-2">
                <span className="text-sm text-gray-600">Success Rate</span>
                <span className="text-2xl font-bold text-gray-900">{successPercent}%</span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${hasFailures ? 'bg-red-500' : hasWarnings ? 'bg-amber-500' : 'bg-emerald-500'
                    }`}
                  style={{ width: `${successPercent}%` }}
                  role="progressbar"
                  aria-valuenow={successPercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                />
              </div>
            </div>

            <div className="text-right">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm">
                  <div className="w-2 h-2 rounded-full bg-emerald-500" />
                  <span className="text-gray-700">{successCount} healthy</span>
                </div>
                {failCount > 0 && (
                  <div className="flex items-center gap-2 text-sm">
                    <div className="w-2 h-2 rounded-full bg-red-500" />
                    <span className="text-gray-700">{failCount} failed</span>
                  </div>
                )}
                {warnCount > 0 && (
                  <div className="flex items-center gap-2 text-sm">
                    <div className="w-2 h-2 rounded-full bg-amber-500" />
                    <span className="text-gray-700">{warnCount} warned</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
