import * as React from 'react';
import { Loader2, Lock } from 'lucide-react';
import { cn } from '@/lib/utils';

interface BlockingFrameProps {
  locked: boolean;
  statusLabel: string | null;
  children: React.ReactNode;
  className?: string;
}

/**
 * Enforces strict input blocking across the entire view whenever any processing step is running:
 * 1. Native <fieldset disabled={locked}> disables all nested inputs, buttons, textareas, and selects.
 * 2. Inert/pointer-blocking overlay intercepts clicks, focus, and keyboard interaction.
 */
export function BlockingFrame({
  locked,
  statusLabel,
  children,
  className,
}: BlockingFrameProps) {
  React.useEffect(() => {
    if (!locked) return;
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const blockKeys = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', blockKeys, true);
    return () => window.removeEventListener('keydown', blockKeys, true);
  }, [locked]);

  return (
    <div className={cn('relative min-h-screen w-full', className)} aria-busy={locked}>
      {locked && (
        <>
          <div className="fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-secondary">
            <div className="h-full w-1/3 bg-foreground animate-indeterminate" />
          </div>
          <div
            className="fixed inset-0 z-40 flex items-center justify-center bg-background/75 backdrop-blur-[1.5px] cursor-wait select-none p-4"
            role="alertdialog"
            aria-live="assertive"
            aria-label={statusLabel ?? 'Processing step in progress'}
          >
            <div className="flex max-w-xs sm:max-w-sm w-full items-center gap-3 rounded-lg border border-foreground/25 bg-card px-4 py-3 shadow-lg">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-foreground" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <Lock className="h-2.5 w-2.5" />
                  <span>Inputs Locked</span>
                </div>
                <p className="truncate text-xs font-medium text-foreground mt-0.5">
                  {statusLabel || 'Processing...'}
                </p>
              </div>
            </div>
          </div>
        </>
      )}

      <fieldset
        disabled={locked}
        className={cn(
          'm-0 min-w-0 border-0 p-0 w-full',
          locked && 'pointer-events-none select-none opacity-60'
        )}
      >
        {children}
      </fieldset>
    </div>
  );
}
