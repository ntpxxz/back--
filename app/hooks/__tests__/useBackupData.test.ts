import { renderHook, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useBackupData } from '../useBackupData';

describe('useBackupData', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('initializes with empty data and loading status', () => {
    const { result } = renderHook(() => useBackupData(2026, 5));

    expect(result.current.data).toEqual({});
    expect(result.current.apiStatus).toBe('load');
    expect(result.current.synced).toBe('—');
  });

  it('fetches summary data successfully', async () => {
    const mockData = {
      days: [
        {
          date: '2026-05-13',
          servers: {
            'SERVER-01': {
              serverName: 'SERVER-01',
              displayName: 'SQL Server 1',
              targets: {
                nas: {
                  targetCode: 'nas',
                  targetName: 'NAS Storage',
                  status: 'ok',
                  totalSizeGB: 100.5,
                  success: 5,
                  warn: 0,
                  fail: 0,
                },
              },
            },
          },
        },
      ],
    };

    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => mockData,
    });

    const { result } = renderHook(() => useBackupData(2026, 5));

    // Call fetchSummary
    await result.current.fetchSummary();

    await waitFor(() => {
      expect(result.current.apiStatus).toBe('on');
    });

    expect(Object.keys(result.current.data).length).toBeGreaterThan(0);
  });

  it('handles API errors gracefully', async () => {
    global.fetch = vi.fn().mockRejectedValueOnce(new Error('Network error'));

    const { result } = renderHook(() => useBackupData(2026, 5));

    await result.current.fetchSummary();

    await waitFor(() => {
      expect(result.current.apiStatus).toBe('off');
    });
  });
});
