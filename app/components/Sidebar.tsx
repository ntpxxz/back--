import React from 'react';
import {
    Calendar,
    Database,
    Server,
    HardDrive,
    Activity,
    LayoutDashboard,
    RefreshCw
} from 'lucide-react';

interface SidebarProps {
    currentView: string;
    setView: (view: string) => void;
    apiStatus: 'online' | 'offline' | 'loading';
    onRefresh: () => void;
}

export default function Sidebar({ currentView, setView, apiStatus, onRefresh }: SidebarProps) {
    const navItems = [
        { id: 'calendar', label: 'Calendar', icon: Calendar },
        { id: 'jobs', label: 'All Jobs', icon: Database },
    ];

    const servers = [
        { id: 'SQLSRV01', label: 'SQLSRV01' },
        { id: 'SQLSRV02', label: 'SQLSRV02' },
    ];

    const targets = [
        { id: 'local', label: 'Local Drive', icon: HardDrive },
        { id: 'nas', label: 'NAS Storage', icon: Server },
    ];

    return (
        <aside className="w-64 glass h-screen fixed left-0 top-0 z-20 flex flex-col border-r border-white/5">
            <div className="p-6 border-b border-white/5">
                <div className="text-[10px] font-mono tracking-widest text-slate-500 uppercase mb-1">System</div>
                <div className="text-xl font-bold flex items-center gap-2">
                    Backup<span className="text-accent">.</span>Monitor
                </div>
            </div>

            <nav className="flex-1 p-4 overflow-y-auto space-y-6">
                <div>
                    <div className="text-[10px] font-mono tracking-wider text-slate-500 uppercase px-4 mb-2">Overview</div>
                    <div className="space-y-1">
                        {navItems.map((item) => (
                            <button
                                key={item.id}
                                onClick={() => setView(item.id)}
                                className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm transition-all duration-200 ${currentView === item.id
                                        ? 'glass-active shadow-[0_0_15px_rgba(99,102,241,0.2)]'
                                        : 'text-slate-400 hover:bg-white/5 hover:text-white'
                                    }`}
                            >
                                <item.icon size={16} className={currentView === item.id ? 'animate-pulse' : ''} />
                                {item.label}
                            </button>
                        ))}
                    </div>
                </div>

                <div>
                    <div className="text-[10px] font-mono tracking-wider text-slate-500 uppercase px-4 mb-2">Servers</div>
                    <div className="space-y-1">
                        {servers.map((srv) => (
                            <button
                                key={srv.id}
                                className="w-full flex items-center gap-3 px-4 py-2 text-sm text-slate-400 hover:bg-white/5 hover:text-white rounded-lg transition-all"
                            >
                                <Server size={14} className="opacity-50" />
                                {srv.label}
                            </button>
                        ))}
                    </div>
                </div>

                <div>
                    <div className="text-[10px] font-mono tracking-wider text-slate-500 uppercase px-4 mb-2">Targets</div>
                    <div className="space-y-1">
                        {targets.map((tgt) => (
                            <button
                                key={tgt.id}
                                className="w-full flex items-center gap-3 px-4 py-2 text-sm text-slate-400 hover:bg-white/5 hover:text-white rounded-lg transition-all"
                            >
                                <tgt.icon size={14} className="opacity-50" />
                                {tgt.label}
                            </button>
                        ))}
                    </div>
                </div>
            </nav>

            <div className="p-4 border-t border-white/5">
                <div className="flex items-center justify-between bg-black/20 rounded-xl p-3 border border-white/5">
                    <div className="flex items-center gap-3">
                        <div className={`w-2 h-2 rounded-full ${apiStatus === 'online' ? 'bg-success shadow-[0_0_8px_#10B981]' :
                                apiStatus === 'offline' ? 'bg-danger shadow-[0_0_8px_#EF4444]' : 'bg-slate-500 animate-pulse'
                            }`} />
                        <span className="text-xs text-slate-400 font-medium">
                            API {apiStatus === 'online' ? 'Connected' : apiStatus === 'offline' ? 'Disconnected' : 'Checking...'}
                        </span>
                    </div>
                    <button
                        onClick={onRefresh}
                        className="p-1.5 hover:bg-white/10 rounded-md transition-colors text-slate-400 hover:text-white"
                    >
                        <RefreshCw size={14} className={apiStatus === 'loading' ? 'animate-spin' : ''} />
                    </button>
                </div>
            </div>
        </aside>
    );
}
