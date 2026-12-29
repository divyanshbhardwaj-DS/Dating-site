import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import LogoMark from './LogoMark';
import { isChunkLoadError, reloadOnceForChunkError } from '../lib/chunkErrors';

interface AppErrorBoundaryState {
  error: Error | null;
}

/**
 * Last-resort recovery screen so an unexpected render error never leaves the
 * member staring at a blank white page. Chunk-loading failures reload once
 * automatically to pick up the newest deployment; everything else offers
 * clear recovery actions.
 */
export default class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[APP] Unexpected render error:', error, info.componentStack);
    if (isChunkLoadError(error)) {
      reloadOnceForChunkError();
    }
  }

  private handleRetry = (): void => {
    this.setState({ error: null });
  };

  private handleReload = (): void => {
    window.location.reload();
  };

  render(): React.ReactNode {
    if (!this.state.error) return this.props.children;

    const chunkError = isChunkLoadError(this.state.error);
    return (
      <div className="flex min-h-[100dvh] w-full items-center justify-center bg-bg-luxury px-4 py-10 text-white">
        <div className="w-full max-w-md rounded-3xl border border-white/10 bg-surface-dark p-6 text-center shadow-2xl sm:p-8">
          <div className="mx-auto flex items-center justify-center gap-2">
            <LogoMark className="h-9 w-9" />
            <span className="font-display text-lg font-bold gradient-text">Mingloo</span>
          </div>
          <div className="mx-auto mt-5 grid h-12 w-12 place-items-center rounded-2xl border border-amber-400/25 bg-amber-400/10 text-amber-300">
            <AlertTriangle size={22} />
          </div>
          <h1 className="mt-4 font-display text-xl font-bold">
            {chunkError ? 'A new version of Mingloo is available' : 'Something went wrong'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-white/60">
            {chunkError
              ? 'The page could not load the latest files. Reload to continue where you left off.'
              : 'An unexpected error interrupted this page. Reloading usually fixes it. If it keeps happening, try again in a moment.'}
          </p>
          <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-primary to-accent px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-primary/25 transition hover:opacity-95"
            >
              <RefreshCw size={15} />
              Reload page
            </button>
            {!chunkError && (
              <button
                type="button"
                onClick={this.handleRetry}
                className="rounded-full border border-white/15 bg-white/[0.04] px-5 py-2.5 text-sm font-medium text-white/80 transition hover:border-white/30 hover:text-white"
              >
                Try again
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
}
