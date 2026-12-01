import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import React from 'react'

export function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs))
}

export function Card({ children, className, style }: { children: React.ReactNode, className?: string, style?: React.CSSProperties }) {
    return (
        <div className={cn("bg-white border rounded-lg shadow-sm flex flex-col overflow-hidden", className)} style={{ borderColor: 'var(--border-sm)', ...style }}>
            {children}
        </div>
    )
}

export function KPICard({ label, value, sub, accent, subColor }: { label: string, value: string | number, sub?: string, accent?: 'ok' | 'fail' | 'warn' | 'accent', subColor?: 'fail' | 'ok' | 'warn' | 'accent' }) {
    const c = accent === 'fail' ? 'text-red-600' : accent === 'warn' ? 'text-amber-500' : accent === 'ok' ? 'text-green-600' : 'text-[var(--accent)]';
    const sc = subColor === 'fail' ? 'text-red-500' : subColor === 'ok' ? 'text-green-500' : subColor === 'warn' ? 'text-amber-500' : 'text-[var(--text-4)]';
    return (
        <Card className="p-4 bg-white">
            <div className="text-[11px] font-medium text-[var(--text-3)] mb-1 uppercase tracking-wider">{label}</div>
            <div className={cn("text-2xl font-bold mb-1", c)}>{value}</div>
            {sub && <div className={cn("text-[10px]", sc)}>{sub}</div>}
        </Card>
    )
}

export function StatusBadge({ status, size = 'sm' }: { status: string, size?: 'xs' | 'sm' | 'md' }) {
    const p = size === 'xs' ? 'px-1.5 py-0.5 text-[9px]' : size === 'sm' ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px]';
    const st = status.toLowerCase();
    const cl = st === 'ok' ? 'bg-green-50 text-green-600 border-green-200'
        : st === 'warn' ? 'bg-amber-50 text-amber-600 border-amber-200'
            : st === 'fail' ? 'bg-red-50 text-red-600 border-red-200'
                : 'bg-gray-50 text-gray-600 border-gray-200';

    return (
        <span className={cn('inline-flex items-center gap-1.5 rounded-md border font-medium uppercase', p, cl)}>
            <span className="w-1.5 h-1.5 rounded-full bg-current" />
            {status}
        </span>
    )
}
