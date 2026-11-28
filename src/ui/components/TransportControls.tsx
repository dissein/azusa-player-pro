import { useState } from 'react';
import {
  ListOrdered,
  Loader2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Timer,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { PlayMode } from '../../lib/types';

interface TransportControlsProps {
  isPlaying: boolean;
  isLoading: boolean;
  playMode: PlayMode;
  volume: number;
  muted: boolean;
  sleepTimerEnd: number | null;
  dspActive: boolean;
  compact?: boolean;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onCyclePlayMode: () => void;
  onVolumeChange: (vol: number) => void;
  onToggleMute: () => void;
  onSetSleepTimer: (minutes: number | null) => void;
  onOpenAudioPanel?: () => void;
}

const MODE_META: Record<PlayMode, { label: string; Icon: typeof Repeat }> = {
  order: { label: '顺序播放', Icon: ListOrdered },
  loop: { label: '列表循环', Icon: Repeat },
  single: { label: '单曲循环', Icon: Repeat1 },
  shuffle: { label: '随机播放', Icon: Shuffle },
};

export function TransportControls({
  isPlaying,
  isLoading,
  playMode,
  volume,
  muted,
  sleepTimerEnd,
  dspActive,
  compact = false,
  onTogglePlay,
  onPrev,
  onNext,
  onCyclePlayMode,
  onVolumeChange,
  onToggleMute,
  onSetSleepTimer,
  onOpenAudioPanel,
}: TransportControlsProps) {
  const [showSleepMenu, setShowSleepMenu] = useState(false);
  const { label: modeLabel, Icon: ModeIcon } = MODE_META[playMode];

  const sleepMinutesLeft = sleepTimerEnd
    ? Math.max(1, Math.ceil((sleepTimerEnd - Date.now()) / 60000))
    : null;

  return (
    <div className="flex items-center justify-between gap-2">
      {/* Left: Play mode + Sleep timer */}
      <div className="flex items-center gap-1 relative">
        <button
          type="button"
          onClick={onCyclePlayMode}
          title={`播放模式：${modeLabel}（点击切换）`}
          className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10 hover:text-violet-500 transition-colors"
        >
          <ModeIcon className="h-4 w-4" />
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setShowSleepMenu((v) => !v)}
            title={sleepMinutesLeft ? `定时关闭：约 ${sleepMinutesLeft} 分钟后` : '定时关闭'}
            className={`flex items-center gap-1 rounded-lg p-1.5 text-xs transition-colors ${
              sleepMinutesLeft
                ? 'bg-violet-500/15 text-violet-500 dark:text-violet-300'
                : 'text-slate-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <Timer className="h-4 w-4" />
            {sleepMinutesLeft && <span className="text-[10px] font-medium">{sleepMinutesLeft}m</span>}
          </button>

          {showSleepMenu && (
            <div className="absolute bottom-full left-0 mb-2 z-40 w-32 rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-obsidian-850 p-1 shadow-2xl">
              {[null, 15, 30, 45, 60].map((min) => (
                <button
                  key={String(min)}
                  type="button"
                  onClick={() => {
                    onSetSleepTimer(min);
                    setShowSleepMenu(false);
                  }}
                  className="w-full rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-violet-500/15 hover:text-violet-500"
                >
                  {min === null ? '关闭定时' : `${min} 分钟后暂停`}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Center: Prev / Play / Next */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onPrev}
          title="上一首 (Alt+Shift+←)"
          className="rounded-full p-2 text-slate-700 dark:text-slate-200 hover:bg-black/5 dark:hover:bg-white/10 active:scale-95 transition"
        >
          <SkipBack className={compact ? 'h-4 w-4' : 'h-5 w-5'} />
        </button>

        <button
          type="button"
          onClick={onTogglePlay}
          title={isPlaying ? '暂停 (Alt+Shift+P)' : '播放 (Alt+Shift+P)'}
          className={`flex items-center justify-center rounded-full bg-gradient-to-tr from-violet-600 to-fuchsia-500 text-white shadow-lg shadow-violet-600/30 hover:brightness-110 active:scale-95 transition ${
            compact ? 'h-9 w-9' : 'h-11 w-11'
          }`}
        >
          {isLoading ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : isPlaying ? (
            <Pause className="h-5 w-5 fill-current" />
          ) : (
            <Play className="h-5 w-5 fill-current translate-x-0.5" />
          )}
        </button>

        <button
          type="button"
          onClick={onNext}
          title="下一首 (Alt+Shift+→)"
          className="rounded-full p-2 text-slate-700 dark:text-slate-200 hover:bg-black/5 dark:hover:bg-white/10 active:scale-95 transition"
        >
          <SkipForward className={compact ? 'h-4 w-4' : 'h-5 w-5'} />
        </button>
      </div>

      {/* Right: Volume & Audio/EQ */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleMute}
          title={muted ? '取消静音' : '静音'}
          className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10"
        >
          {muted || volume === 0 ? (
            <VolumeX className="h-4 w-4 text-rose-400" />
          ) : (
            <Volume2 className="h-4 w-4" />
          )}
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.02}
          value={muted ? 0 : volume}
          onChange={(e) => onVolumeChange(Number(e.target.value))}
          aria-label="音量"
          className={`${
            compact ? 'w-14' : 'w-20'
          } h-1 cursor-pointer accent-violet-500 rounded-lg bg-slate-300 dark:bg-white/15`}
        />
        {onOpenAudioPanel && (
          <button
            type="button"
            onClick={onOpenAudioPanel}
            title="音质与音效设置 (EQ / 响度均衡)"
            className={`rounded-lg p-1.5 transition-colors ${
              dspActive
                ? 'bg-violet-500/20 text-violet-500 dark:text-violet-300'
                : 'text-slate-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
