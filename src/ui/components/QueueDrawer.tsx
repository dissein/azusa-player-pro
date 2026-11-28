import { useState } from 'react';
import { FolderPlus, GripVertical, Trash2, X } from 'lucide-react';
import type { Song } from '../../lib/types';
import { formatDuration } from '../utils/format';

interface QueueDrawerProps {
  queue: Song[];
  currentIndex: number;
  isPlaying: boolean;
  onPlayIndex: (index: number) => void;
  onRemoveIndex: (index: number) => void;
  onReorder: (from: number, to: number) => void;
  onClearQueue: () => void;
  onSaveAsPlaylist: (title: string, songs: Song[]) => Promise<void>;
}

export function QueueDrawer({
  queue,
  currentIndex,
  isPlaying,
  onPlayIndex,
  onRemoveIndex,
  onReorder,
  onClearQueue,
  onSaveAsPlaylist,
}: QueueDrawerProps) {
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  return (
    <div className="flex h-full flex-col gap-2 min-h-0">
      <div className="flex items-center justify-between px-1 shrink-0">
        <span className="text-xs font-semibold">播放队列 ({queue.length})</span>
        <div className="flex items-center gap-1.5">
          {queue.length > 0 && (
            <>
              <button
                type="button"
                onClick={() =>
                  void onSaveAsPlaylist(
                    `队列保存 ${new Date().toLocaleTimeString().slice(0, 5)}`,
                    queue,
                  )
                }
                title="将当前队列保存为新歌单"
                className="inline-flex items-center gap-1 rounded-lg bg-black/5 dark:bg-white/10 px-2 py-1 text-[11px] hover:bg-violet-500/20"
              >
                <FolderPlus className="h-3.5 w-3.5" /> 存为歌单
              </button>
              <button
                type="button"
                onClick={onClearQueue}
                title="清空队列"
                className="inline-flex items-center gap-1 rounded-lg bg-black/5 dark:bg-white/10 px-2 py-1 text-[11px] text-rose-400 hover:bg-rose-500/20"
              >
                <Trash2 className="h-3.5 w-3.5" /> 清空
              </button>
            </>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto space-y-1 pr-0.5">
        {queue.length === 0 ? (
          <div className="flex h-40 items-center justify-center text-xs text-slate-400">
            队列为空
          </div>
        ) : (
          queue.map((song, idx) => {
            const active = idx === currentIndex;
            return (
              <div
                key={`${song.id}-${idx}`}
                draggable
                onDragStart={() => setDragIdx(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragIdx !== null && dragIdx !== idx) {
                    onReorder(dragIdx, idx);
                  }
                  setDragIdx(null);
                }}
                className={`group flex items-center gap-2 rounded-xl px-2 py-1.5 transition ${
                  active
                    ? 'bg-violet-500/15 border border-violet-500/35'
                    : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.05] border border-transparent'
                }`}
              >
                <GripVertical className="h-3.5 w-3.5 text-slate-400/60 cursor-grab shrink-0" />
                <button
                  type="button"
                  onClick={() => onPlayIndex(idx)}
                  className="flex flex-1 items-center gap-2 min-w-0 text-left"
                >
                  {active && isPlaying ? (
                    <div className="flex h-3 w-4 items-end justify-center gap-0.5 shrink-0">
                      <span className="eq-bar-1 w-0.5 h-3 rounded bg-violet-400" />
                      <span className="eq-bar-2 w-0.5 h-3 rounded bg-fuchsia-400" />
                      <span className="eq-bar-3 w-0.5 h-3 rounded bg-indigo-400" />
                    </div>
                  ) : (
                    <span className="w-4 text-center text-[11px] text-slate-400 shrink-0">
                      {idx + 1}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div
                      className={`truncate text-xs font-medium ${
                        active ? 'text-violet-400 font-semibold' : ''
                      }`}
                    >
                      {song.name}
                    </div>
                    <div className="truncate text-[10px] text-slate-400">
                      {song.singer}
                      {song.duration ? ` · ${formatDuration(song.duration)}` : ''}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveIndex(idx)}
                  className="rounded p-1 text-slate-400 opacity-0 group-hover:opacity-100 hover:text-rose-400 shrink-0"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
