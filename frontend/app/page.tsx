'use client';

import BackupDashboard from './components/BackupDashboard';
import ErrorBoundary from './components/ErrorBoundary';

export default function Page() {
  return (
    <ErrorBoundary>
      <BackupDashboard />
    </ErrorBoundary>
  );
}
