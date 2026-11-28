import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import type { ToastNotice } from '../hooks/usePlayerBridge';

export function ToastBanner({ toast }: { toast: ToastNotice | null }) {
  if (!toast) return null;

  const palette =
    toast.severity === 'error'
      ? 'border-rose-500/40 bg-rose-950/90 text-rose-100'
      : toast.severity === 'warning'
        ? 'border-amber-500/40 bg-amber-950/90 text-amber-100'
        : toast.severity === 'info'
          ? 'border-sky-500/40 bg-slate-900/95 text-sky-100'
          : 'border-emerald-500/40 bg-emerald-950/90 text-emerald-100';

  const Icon =
    toast.severity === 'error' || toast.severity === 'warning'
      ? AlertCircle
      : toast.severity === 'info'
        ? Info
        : CheckCircle2;

  return (
    <div className="pointer-events-none fixed top-3 left-1/2 z-50 -translate-x-1/2 px-3 w-full max-w-xs flex justify-center">
      <div
        className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium shadow-2xl backdrop-blur-md ${palette}`}
      >
        <Icon className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{toast.message}</span>
      </div>
    </div>
  );
}
