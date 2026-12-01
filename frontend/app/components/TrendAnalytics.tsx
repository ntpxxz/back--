'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
    Chart as ChartJS,
    registerables
} from 'chart.js';
import { Line, Bar, Doughnut } from 'react-chartjs-2';
import {
    Activity,
    Database,
    Clock,
    Percent,
    AlertTriangle,
    TrendingUp,
    TrendingDown,
    CheckCircle2,
    Info,
    ChevronDown,
    Calendar,
    Server,
    RefreshCw,
    Download,
    FileText
} from 'lucide-react';

ChartJS.register(...registerables);

// Detect API URL dynamically based on browser's location
const getApiUrl = () => {
    if (typeof window !== 'undefined') {
        return `${window.location.protocol}//${window.location.hostname}:${process.env.NEXT_PUBLIC_API_PORT || '3111'}/api`;
    }
    return process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3111/api';
};

const API = getApiUrl();

interface TrendItem {
    date: string;
    totalGb: number;
    avgDurationMin: number;
    successRate: number;
    total: number;
    ok: number;
    warn: number;
    fail: number;
}
interface TopDatabase {
    name: string;
    sizeGb: number;
}

export default function TrendAnalytics() {
    const [days, setDays] = useState(30);
    const [server, setServer] = useState('all');
    const [data, setData] = useState<TrendItem[]>([]);
    const [topDatabases, setTopDatabases] = useState<TopDatabase[]>([]);
    const [loading, setLoading] = useState(true);
    const [servers, setServers] = useState<string[]>([]);
    const [error, setError] = useState<string | null>(null);

    const fetchTrend = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const r = await fetch(`${API}/trend?days=${days}&server=${server}`);
            if (r.ok) {
                const d = await r.json();
                setData(d.data || []);
                setTopDatabases(d.topDatabases || []);
            } else {
                setError(`Failed to fetch: ${r.statusText}`);
            }
        } catch (err) {
            console.error(err);
            setError("Connection error. Is the backend running?");
        } finally {
            setLoading(false);
        }
    }, [days, server]);

    useEffect(() => {
        let active = true;
        const load = async () => {
            if (!active) return;
            await fetchTrend();
        };
        load();
        return () => { active = false; };
    }, [fetchTrend]);

    // Fetch unique servers for dropdown
    useEffect(() => {
        const fetchServers = async () => {
            try {
                const r = await fetch(`${API}/servers`);
                if (r.ok) {
                    const d = await r.json();
                    setServers(d.map((s: { server_name: string }) => s.server_name));
                }
            } catch (err) {
                console.error("Failed to fetch servers", err);
            }
        };
        fetchServers();
    }, []);

    const kpis = useMemo(() => {
        if (!data.length) return null;
        const totalGb = data.reduce((s, r) => s + r.totalGb, 0);
        const avgGb = totalGb / data.length;
        const avgDur = data.reduce((s, r) => s + r.avgDurationMin, 0) / data.length;
        const avgRate = data.reduce((s, r) => s + r.successRate, 0) / data.length;

        // Trend calculation (last half vs first half)
        const mid = Math.floor(data.length / 2);
        const firstHalf = data.slice(0, mid);
        const secondHalf = data.slice(mid);
        const firstGb = firstHalf.length ? firstHalf.reduce((s, r) => s + r.totalGb, 0) / firstHalf.length : 0;
        const secondGb = secondHalf.length ? secondHalf.reduce((s, r) => s + r.totalGb, 0) / secondHalf.length : 0;
        const gbTrend = secondGb - firstGb;

        return { totalGb, avgGb, avgDur, avgRate, gbTrend };
    }, [data]);

    const anomalies = useMemo(() => {
        if (!data.length || !kpis) return [];
        const avgGb = kpis.avgGb;
        const stdGb = Math.sqrt(data.map(v => (v.totalGb - avgGb) ** 2).reduce((a, b) => a + b, 0) / data.length);
        return data.filter(d =>
            (d.totalGb > 0 && Math.abs(d.totalGb - avgGb) > 2 * stdGb) ||
            (d.avgDurationMin > kpis.avgDur * 2) ||
            (d.successRate < 50 && d.total > 0)
        );
    }, [data, kpis]);

    const insights = useMemo(() => {
        if (!data.length || !kpis) return [];
        const ins = [];

        if (kpis.gbTrend > 3) ins.push({ cls: 'bg-red-50 text-red-700 border-red-100', icon: <TrendingUp size={14} />, title: 'DB growth detected', desc: `+${kpis.gbTrend.toFixed(1)} GB/day avg increase. Monitor disk space.` });
        else if (kpis.gbTrend > 0) ins.push({ cls: 'bg-amber-50 text-amber-700 border-amber-100', icon: <TrendingUp size={14} />, title: 'Slow growth trend', desc: `+${kpis.gbTrend.toFixed(1)} GB/day shift, within normal range.` });
        else ins.push({ cls: 'bg-emerald-50 text-emerald-700 border-emerald-100', icon: <TrendingDown size={14} />, title: 'Stable volume', desc: 'Backup size remains stable over the period.' });

        if (kpis.avgRate < 80) ins.push({ cls: 'bg-red-50 text-red-700 border-red-100', icon: <AlertTriangle size={14} />, title: 'Low success rate', desc: `${kpis.avgRate.toFixed(0)}% average — investigate repeated failures.` });
        else if (kpis.avgRate >= 95) ins.push({ cls: 'bg-emerald-50 text-emerald-700 border-emerald-100', icon: <CheckCircle2 size={14} />, title: 'Excellent reliability', desc: 'Backup processes are highly reliable.' });

        if (anomalies.length) ins.push({ cls: 'bg-red-50 text-red-700 border-red-100', icon: <Info size={14} />, title: `${anomalies.length} anomalies`, desc: `Irregular patterns detected on ${anomalies.length} days.` });

        return ins;
    }, [data, kpis, anomalies]);

    const chartOptions = {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
            mode: 'index' as const,
            intersect: false,
        },
        plugins: {
            legend: { display: false },
            tooltip: {
                backgroundColor: 'rgba(255, 255, 255, 0.95)',
                titleColor: '#111827',
                bodyColor: '#4b5563',
                borderColor: '#e5e7eb',
                borderWidth: 1,
                padding: 12,
                boxPadding: 4,
                usePointStyle: true,
                titleFont: { size: 12, weight: 'bold' as const },
                bodyFont: { size: 12 }
            }
        },
        scales: {
            x: {
                grid: { display: false },
                ticks: { font: { size: 11 }, color: '#6b7280', padding: 8 }
            },
            y: {
                grid: { color: '#f3f4f6', borderDash: [4, 4] },
                ticks: { font: { size: 11 }, color: '#6b7280', padding: 8 },
                border: { display: false }
            }
        }
    };

    if (loading && !data.length) return <div className="flex-1 flex items-center justify-center"><Activity className="animate-spin text-blue-500" /></div>;

    return (
        <div className="flex-1 overflow-y-auto bg-gray-50 p-8 w-full animate-fadeIn">

            {/* Controls */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
                <div>
                    <h2 className="text-4xl font-bold text-gray-900 mb-1">Backup Trends</h2>
                    <p className="text-sm text-gray-600">Analyze storage volume, success rates, and duration over time.</p>
                </div>
                <div className="flex items-center gap-3">
                    <div className="flex items-center bg-gray-100 rounded-lg p-1">
                        {[14, 30, 90].map(d => (
                            <button key={d} onClick={() => setDays(d)} className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors ${days === d ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>
                                {d} Days
                            </button>
                        ))}
                    </div>

                    <div className="relative group">
                        <Server size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                        <select
                            value={server}
                            onChange={e => setServer(e.target.value)}
                            className="pl-9 pr-8 py-2 text-xs font-semibold bg-white border border-gray-200 hover:border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 appearance-none min-w-[140px] text-gray-700 transition-colors cursor-pointer"
                        >
                            <option value="all">All Servers</option>
                            {servers.map(s => <option key={s} value={s}>{s}</option>)}
                        </select>
                        <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                    </div>

                    <button
                        onClick={fetchTrend}
                        className="p-2 border border-gray-200 text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors bg-white shadow-sm"
                        title="Refresh analytics"
                    >
                        <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
                    </button>

                    <button
                        onClick={() => {
                            const headers = ['Date', 'Total Volume (GB)', 'Avg Duration (Min)', 'Success Rate (%)', 'Total Jobs', 'Success', 'Warning', 'Failed'];
                            const rows = data.map(item => [
                                item.date,
                                item.totalGb.toFixed(2),
                                item.avgDurationMin.toFixed(1),
                                item.successRate.toFixed(1),
                                item.total,
                                item.ok,
                                item.warn,
                                item.fail
                            ]);
                            const csvContent = [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
                            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
                            const link = document.createElement('a');
                            const url = URL.createObjectURL(blob);
                            link.setAttribute('href', url);
                            link.setAttribute('download', `backup_trends_${new Date().toISOString().split('T')[0]}.csv`);
                            link.click();
                        }}
                        disabled={!data.length}
                        className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-gray-700 bg-white border border-gray-200 hover:border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors cursor-pointer disabled:opacity-50"
                        title="Export trend data to CSV"
                    >
                        <Download size={14} />
                        <span className="hidden lg:inline">CSV</span>
                    </button>

                    <button
                        onClick={() => {
                            const content = `Backup Trend Report - ${new Date().toISOString().split('T')[0]}\n` +
                                `==================================================\n\n` +
                                data.map(item => {
                                    return `Date: ${item.date}\n` +
                                        `Total Volume: ${item.totalGb.toFixed(2)} GB\n` +
                                        `Avg Duration: ${item.avgDurationMin.toFixed(1)} min\n` +
                                        `Success Rate: ${item.successRate.toFixed(1)}%\n` +
                                        `Status: ${item.total} total (${item.ok} OK, ${item.warn} Warn, ${item.fail} Fail)\n` +
                                        `--------------------------------------------------`;
                                }).join('\n');

                            const blob = new Blob([content], { type: 'text/plain;charset=utf-8;' });
                            const link = document.createElement('a');
                            const url = URL.createObjectURL(blob);
                            link.setAttribute('href', url);
                            link.setAttribute('download', `backup_trends_${new Date().toISOString().split('T')[0]}.txt`);
                            link.click();
                        }}
                        disabled={!data.length}
                        className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-gray-700 bg-white border border-gray-200 hover:border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors cursor-pointer disabled:opacity-50"
                        title="Export trend data to TXT"
                    >
                        <FileText size={14} />
                        <span className="hidden lg:inline">TXT</span>
                    </button>
                </div>
            </div>

            {error && (
                <div className="bg-red-50 border-l-4 border-red-500 p-4 rounded-lg flex items-start gap-3 text-red-700 text-sm font-medium mb-6 shadow-sm animate-slideInDown">
                    <AlertTriangle size={20} className="flex-shrink-0 mt-0.5" />
                    <div className="flex-1">
                        <p className="font-semibold">Unable to load trends</p>
                        <p className="text-red-600 text-xs mt-1">{error}</p>
                        <button
                            onClick={() => window.location.reload()}
                            className="text-red-700 hover:text-red-900 underline text-xs mt-2 font-semibold"
                        >
                            Try refreshing the page
                        </button>
                    </div>
                </div>
            )}

            {/* KPI Grid */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
                {[
                    { label: 'Avg Backup Size', val: `${kpis?.avgGb.toFixed(1) || 0} GB`, sub: `${(kpis?.gbTrend || 0) >= 0 ? '+' : ''}${kpis?.gbTrend.toFixed(1) || 0} GB vs prev`, color: (kpis?.gbTrend || 0) > 5 ? 'text-red-600' : 'text-gray-500' },
                    { label: 'Avg Duration', val: `${Math.round(kpis?.avgDur || 0)} min`, sub: 'Across all jobs', color: 'text-gray-500' },
                    { label: 'Success Rate', val: `${Math.round(kpis?.avgRate || 0)}%`, sub: (kpis?.avgRate || 0) >= 90 ? 'Healthy' : 'Investigate', color: (kpis?.avgRate || 0) < 80 ? 'text-red-600' : 'text-emerald-600' },
                    { label: 'Total Volume', val: `${kpis?.totalGb.toFixed(0) || 0} GB`, sub: `Over ${days} days`, color: 'text-blue-600' },
                ].map((k, i) => (
                    <div key={i} className="bg-white border border-gray-200 p-5 rounded-lg shadow-sm flex flex-col justify-between">
                        <div className="text-xs font-medium text-gray-500 mb-2">{k.label}</div>
                        <div className="text-3xl font-light text-gray-900 tracking-tight">{k.val}</div>
                        <div className={`text-xs mt-2 font-medium ${k.color}`}>{k.sub}</div>
                    </div>
                ))}
            </div>

            {
                data.length === 0 && !loading && (
                    <div className="bg-white border border-gray-200 p-16 rounded-lg text-center flex flex-col items-center justify-center">
                        <Database size={48} className="text-gray-300 mb-4" />
                        <h3 className="text-xl font-light text-gray-900 mb-2">No data found</h3>
                        <p className="text-gray-500 text-sm max-w-sm mb-6">We couldn&apos;t find any backup records for the selected server in the last {days} days.</p>
                        <button onClick={fetchTrend} className="px-6 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors">Refresh</button>
                    </div>
                )
            }

            {
                data.length > 0 && (
                    <div className="flex flex-col gap-6">
                        {/* Primary Chart: Size */}
                        <div className="bg-white border border-gray-200 p-6 rounded-lg shadow-sm">
                            <div className="flex items-center justify-between mb-6">
                                <div className="flex items-center gap-3">
                                    <div className="p-2 bg-blue-50 text-blue-600 rounded-lg"><Database size={20} /></div>
                                    <div>
                                        <h3 className="text-base font-medium text-gray-900">Backup Size Trend</h3>
                                        <p className="text-xs text-gray-500 mt-0.5">Daily total volume in Gigabytes</p>
                                    </div>
                                </div>
                                <div className="flex gap-4">
                                    <div className="flex items-center gap-2 text-xs text-gray-600 font-medium"><div className="w-3 h-3 bg-blue-500 rounded-sm" /> Total GB</div>
                                    <div className="flex items-center gap-2 text-xs text-gray-600 font-medium"><div className="w-3 h-[2px] bg-red-400" /> Baseline</div>
                                </div>
                            </div>
                            <div className="h-[250px]">
                                <Line
                                    data={{
                                        labels: data.map(d => d.date.split('-').slice(1).join('/')),
                                        datasets: [
                                            {
                                                label: 'Total GB',
                                                data: data.map(d => d.totalGb),
                                                borderColor: '#3b82f6',
                                                backgroundColor: 'rgba(59, 130, 246, 0.05)',
                                                fill: true,
                                                tension: 0.4,
                                                pointRadius: data.map(d => anomalies.find(a => a.date === d.date) ? 6 : 2),
                                                pointBackgroundColor: data.map(d => anomalies.find(a => a.date === d.date) ? '#ef4444' : '#3b82f6'),
                                            },
                                            {
                                                label: 'Baseline',
                                                data: Array(data.length).fill(kpis?.avgGb || 0),
                                                borderColor: '#ef4444',
                                                borderDash: [5, 5],
                                                borderWidth: 1,
                                                pointRadius: 0,
                                                fill: false
                                            }
                                        ]
                                    }}
                                    options={chartOptions}
                                />
                            </div>
                        </div>

                        {/* Secondary Charts */}
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                            <div className="bg-white border border-gray-200 p-6 rounded-lg shadow-sm">
                                <div className="flex items-center gap-3 mb-6">
                                    <div className="p-2 bg-amber-50 text-amber-600 rounded-lg"><Database size={20} /></div>
                                    <div>
                                        <h3 className="text-base font-medium text-gray-900">Top DB Size</h3>
                                        <p className="text-xs text-gray-500 mt-0.5">Largest databases (GB)</p>
                                    </div>
                                </div>
                                <div className="h-[200px]">
                                    <Bar
                                        data={{
                                            labels: topDatabases.length > 0 ? topDatabases.map(db => db.name) : ['No Data'],
                                            datasets: [{
                                                data: topDatabases.length > 0 ? topDatabases.map(db => db.sizeGb) : [0],
                                                backgroundColor: 'rgba(245, 158, 11, 0.85)',
                                                hoverBackgroundColor: '#d97706',
                                                borderRadius: 6
                                            }]
                                        }}
                                        options={{
                                            ...chartOptions,
                                            indexAxis: 'y' as const,
                                            scales: {
                                                x: chartOptions.scales.y,
                                                y: { ...chartOptions.scales.x, grid: { display: false } }
                                            }
                                        }}
                                    />
                                </div>
                            </div>

                            <div className="bg-white border border-gray-200 p-6 rounded-lg shadow-sm">
                                <div className="flex items-center gap-3 mb-6">
                                    <div className="p-2 bg-indigo-50 text-indigo-600 rounded-lg"><Database size={20} /></div>
                                    <div>
                                        <h3 className="text-base font-medium text-gray-900">Data Size</h3>
                                        <p className="text-xs text-gray-500 mt-0.5">Backup volume (GB)</p>
                                    </div>
                                </div>
                                <div className="h-[200px]">
                                    <Bar
                                        data={{
                                            labels: data.map(d => d.date.split('-').slice(1).join('/')),
                                            datasets: [{
                                                data: data.map(d => d.totalGb),
                                                backgroundColor: 'rgba(99, 102, 241, 0.85)',
                                                hoverBackgroundColor: '#4f46e5',
                                                borderRadius: 6
                                            }]
                                        }}
                                        options={chartOptions}
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Monthly Chart */}
                        <div className="bg-white border border-gray-200 p-6 rounded-lg shadow-sm">
                            <div className="flex items-center gap-3 mb-6">
                                <div className="p-2 bg-purple-50 text-purple-600 rounded-lg"><Calendar size={20} /></div>
                                <div>
                                    <h3 className="text-base font-medium text-gray-900">Monthly Success Rate</h3>
                                    <p className="text-xs text-gray-500 mt-0.5">Aggregated performance by month</p>
                                </div>
                            </div>
                            <div className="h-[160px]">
                                <Bar
                                    data={{
                                        labels: Array.from(new Set(data.map(d => d.date.substring(0, 7)))).map(m => {
                                            const [y, mo] = m.split('-');
                                            return new Intl.DateTimeFormat('en-US', { month: 'short', year: '2-digit' }).format(new Date(parseInt(y), parseInt(mo) - 1));
                                        }),
                                        datasets: [{
                                            label: 'Success %',
                                            data: Array.from(new Set(data.map(d => d.date.substring(0, 7)))).map(m => {
                                                const moData = data.filter(d => d.date.startsWith(m));
                                                const ok = moData.reduce((s, r) => s + r.ok, 0);
                                                const tot = moData.reduce((s, r) => s + r.total, 0);
                                                return tot ? Math.round((ok / tot) * 100) : 0;
                                            }),
                                            backgroundColor: 'rgba(59, 130, 246, 0.85)',
                                            hoverBackgroundColor: '#2563eb',
                                            borderRadius: 6
                                        }]
                                    }}
                                    options={{ ...chartOptions, plugins: { legend: { display: false } }, scales: { ...chartOptions.scales, y: { ...chartOptions.scales.y, min: 0, max: 100 } } }}
                                />
                            </div>
                        </div>

                        {/* {/* Bottom Insights & Failure Breakdown 
                        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                            <div className="bg-white border border-gray-200 p-6 rounded-lg shadow-sm flex flex-col">
                                <div className="flex items-center gap-3 mb-6">
                                    <div className="p-2 bg-gray-50 text-gray-600 rounded-lg"><Activity size={20} /></div>
                                    <div>
                                        <h3 className="text-base font-medium text-gray-900">Overall Composition</h3>
                                        <p className="text-xs text-gray-500 mt-0.5">Ratio of job statuses</p>
                                    </div>
                                </div>
                                <div className="flex-1 flex items-center justify-center min-h-[180px]">
                                    <Doughnut
                                        data={{
                                            labels: ['OK', 'Warning', 'Failed'],
                                            datasets: [{
                                                data: [
                                                    data.reduce((s, r) => s + r.ok, 0),
                                                    data.reduce((s, r) => s + r.warn, 0),
                                                    data.reduce((s, r) => s + r.fail, 0),
                                                ],
                                                backgroundColor: ['#10b981', '#f59e0b', '#ef4444'],
                                                hoverBackgroundColor: ['#059669', '#d97706', '#dc2626'],
                                                borderWidth: 2,
                                                borderColor: '#ffffff',
                                                hoverOffset: 4
                                            }]
                                        }}
                                        options={{
                                            responsive: true,
                                            maintainAspectRatio: false,
                                            cutout: '70%',
                                            plugins: {
                                                legend: { position: 'right', labels: { boxWidth: 12, font: { size: 10, weight: 'bold' } } }
                                            }
                                        }}
                                    />
                                </div>
                            </div>

                            <div className="lg:col-span-2 bg-white border border-gray-200 p-6 rounded-lg shadow-sm flex flex-col">
                                <div className="flex items-center gap-3 mb-6">
                                    <div className="p-2 bg-gray-50 text-gray-600 rounded-lg"><Activity size={20} /></div>
                                    <div>
                                        <h3 className="text-base font-medium text-gray-900">System Insights</h3>
                                        <p className="text-xs text-gray-500 mt-0.5">Automated detection of irregular patterns</p>
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 flex-1">
                                    {insights.map((ins, i) => (
                                        <div key={i} className={`flex items-start gap-3 p-4 rounded-xl border ${ins.cls}`}>
                                            <div className="shrink-0 mt-0.5">{ins.icon}</div>
                                            <div>
                                                <div className="text-sm font-semibold text-gray-900 mb-1">{ins.title}</div>
                                                <div className="text-xs text-gray-600 leading-relaxed">{ins.desc}</div>
                                            </div>
                                        </div>
                                    ))}
                                    {insights.length === 0 && <div className="col-span-2 text-center py-12 text-gray-500 text-sm">No significant patterns detected for this period.</div>}
                                </div>
                            </div>
                        </div>
                        */}
                    </div>
                )
            }

        </div >
    );
}
