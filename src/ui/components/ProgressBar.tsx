import { useRef, useState } from 'react';
import { formatDuration } from '../utils/format';

interface ProgressBarProps {
  currentTime: number;
  duration: number;
  onSeek: (time: number) => void;
  compact?: boolean;
}

export function ProgressBar({
  currentTime,
  duration,
  onSeek,
  compact = false,
}: ProgressBarProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [draggingTime, setDraggingTime] = useState<number | null>(null);
  const [hoverInfo, setHoverInfo] = useState<{ pct: number; time: number } | null>(null);

  const effectiveTime = draggingTime ?? currentTime;
  const safeDuration = duration > 0 ? duration : 0;
  const pct = safeDuration > 0 ? Math.min(100, Math.max(0, (effectiveTime / safeDuration) * 100)) : 0;

  const calcTimeFromClientX = (clientX: number): { pct: number; time: number } => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || safeDuration <= 0) return { pct: 0, time: 0 };
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return { pct: ratio * 100, time: ratio * safeDuration };
  };

  return (
    <div className={`w-full select-none ${compact ? 'space-y-1' : 'space-y-1.5'}`}>
      <div
        ref={trackRef}
        role="slider"
        aria-label="播放进度"
        aria-valuemin={0}
        aria-valuemax={safeDuration}
        aria-valuenow={effectiveTime}
        tabIndex={0}
        onPointerDown={(e) => {
          if (safeDuration <= 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const { time } = calcTimeFromClientX(e.clientX);
          setDraggingTime(time);
        }}
        onPointerMove={(e) => {
          const info = calcTimeFromClientX(e.clientX);
          setHoverInfo(info);
          if (draggingTime !== null) {
            setDraggingTime(info.time);
          }
        }}
        onPointerUp={(e) => {
          if (draggingTime === null) return;
          const { time } = calcTimeFromClientX(e.clientX);
          setDraggingTime(null);
          onSeek(time);
        }}
        onPointerLeave={() => setHoverInfo(null)}
        className="group relative flex h-4 cursor-pointer items-center"
      >
        {hoverInfo && safeDuration > 0 && (
          <div
            style={{ left: `${hoverInfo.pct}%` }}
            className="pointer-events-none absolute -top-6 -translate-x-1/2 rounded bg-slate-900/90 dark:bg-black/85 px-1.5 py-0.5 text-[10px] font-medium text-white shadow opacity-0 group-hover:opacity-100 transition-opacity"
          >
            {formatDuration(hoverInfo.time)}
          </div>
        )}
        <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-slate-300/70 dark:bg-white/10 group-hover:h-2 transition-all">
          <div
            style={{ width: `${pct}%` }}
            className="h-full rounded-full bg-gradient-to-r from-violet-500 via-fuchsia-500 to-indigo-400 transition-[width] duration-75"
          />
        </div>
        <div
          style={{ left: `${pct}%` }}
          className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 rounded-full bg-white shadow-md ring-2 ring-violet-500 opacity-0 group-hover:opacity-100 transition-opacity"
        />
      </div>

      <div className="flex items-center justify-between text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
        <span>{formatDuration(effectiveTime)}</span>
        <span>{formatDuration(safeDuration)}</span>
      </div>
    </div>
  );
}
