import React, { Component, ErrorInfo, ReactNode } from 'react';
import { Download, History, RotateCcw } from 'lucide-react';
import { getLatestAutosaveSnapshot } from '../utils/offlineStorage';

const PROJECT_STORAGE_KEY = 'lumenmap_studio_project_v2';
const RECENT_STORAGE_KEY = 'lumenmap_recent_projects_v2';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  statusNote: string | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    statusNote: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, statusNote: null };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('LumenMap ErrorBoundary caught an error:', error, errorInfo);
  }

  private handleReload = () => {
    this.setState({ hasError: false, error: null, statusNote: null });
    window.location.reload();
  };

  private handleExportRecovery = () => {
    try {
      const currentRaw = localStorage.getItem(PROJECT_STORAGE_KEY);
      const recentRaw = localStorage.getItem(RECENT_STORAGE_KEY);
      const payload = {
        exportedAt: new Date().toISOString(),
        errorMessage: this.state.error?.message ?? 'Unknown render error',
        activeProject: currentRaw ? JSON.parse(currentRaw) : null,
        savedProjects: recentRaw ? JSON.parse(recentRaw) : [],
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `lumenmap-recovery-${Date.now()}.json`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.setState({ statusNote: 'Recovery backup JSON downloaded.' });
    } catch {
      this.setState({ statusNote: 'Could not export backup from local storage.' });
    }
  };

  private handleRestoreAutosave = async () => {
    try {
      const latest = await getLatestAutosaveSnapshot();
      if (!latest) {
        this.setState({ statusNote: 'No autosave snapshot found yet.' });
        return;
      }
      localStorage.setItem(PROJECT_STORAGE_KEY, JSON.stringify(latest.data));
      this.setState({ statusNote: 'Restored latest autosave. Reloading...' });
      window.setTimeout(() => window.location.reload(), 300);
    } catch {
      this.setState({ statusNote: 'Failed to restore autosave snapshot.' });
    }
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="pt-safe pb-safe flex h-screen w-screen flex-col items-center justify-center bg-[#161424] p-6 text-center text-white select-none">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-500/15 text-rose-400">
            <span className="text-2xl font-bold">!</span>
          </div>
          <h2 className="text-lg font-bold">Studio Recovered Safely</h2>
          <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[#948FB0]">
            An unexpected display or memory issue interrupted the canvas. Your saved projects are intact on this device.
          </p>
          {this.state.error?.message && (
            <div className="mt-3 max-w-sm rounded-xl border border-white/10 bg-[#242136] px-3 py-2 font-mono text-[11px] text-rose-300 break-words">
              {this.state.error.message}
            </div>
          )}
          {this.state.statusNote && (
            <p className="mt-2.5 text-xs font-medium text-[#34D399]">{this.state.statusNote}</p>
          )}
          <div className="mt-6 flex w-full max-w-xs flex-col gap-2.5">
            <button
              type="button"
              onClick={this.handleReload}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#6855D6] px-5 text-xs font-semibold text-white shadow-lg transition-colors hover:bg-[#5B48C4]"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Reload Studio</span>
            </button>
            <button
              type="button"
              onClick={() => void this.handleRestoreAutosave()}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-full border border-white/15 bg-[#242136] px-5 text-xs font-semibold text-[#F1EFFA] transition-colors hover:border-white/30 hover:bg-[#2e2a44]"
            >
              <History className="h-4 w-4 text-[#34D399]" />
              <span>Restore Last Auto-Save</span>
            </button>
            <button
              type="button"
              onClick={this.handleExportRecovery}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-full border border-white/10 bg-[#1e1b2e] px-5 text-xs font-medium text-[#948FB0] transition-colors hover:border-white/25 hover:text-white"
            >
              <Download className="h-4 w-4" />
              <span>Export Recovery Backup JSON</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
