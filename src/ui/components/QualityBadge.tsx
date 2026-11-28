import type { ActiveQualityInfo } from '../../lib/types';

interface QualityBadgeProps {
  quality: ActiveQualityInfo | null;
  compact?: boolean;
}

export function QualityBadge({ quality, compact = false }: QualityBadgeProps) {
  if (!quality) return null;

  if (quality.isHiRes) {
    return (
      <span
        title={`无损音质 (${quality.codec}, ${quality.bitrateKbps} kbps)`}
        className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-amber-500/20 via-yellow-400/20 to-amber-500/20 border border-amber-400/40 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-amber-300 shadow-sm"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse" />
        {compact ? 'FLAC' : 'Hi-Res FLAC'}
      </span>
    );
  }

  const isHigh = quality.id >= 30280 || quality.bitrateKbps >= 180;
  return (
    <span
      title={`音频流 (${quality.codec}, ${quality.bitrateKbps} kbps)`}
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium tracking-wide ${
        isHigh
          ? 'bg-violet-500/15 border-violet-400/35 text-violet-600 dark:text-violet-300'
          : 'bg-slate-500/10 border-slate-400/25 text-slate-500 dark:text-slate-400'
      }`}
    >
      {compact ? `${quality.bitrateKbps}K` : quality.label}
    </span>
  );
}
