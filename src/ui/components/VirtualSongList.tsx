import { useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  Check,
  CheckSquare,
  Crosshair,
  Download,
  GripVertical,
  ListPlus,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type { PlayUrlResult, Playlist, RefreshProgress, Song } from '../../lib/types';
import { downloadTrackAudio, formatDuration } from '../utils/format';

interface VirtualSongListProps {
  playlist: Playlist | null;
  playlists: Playlist[];
  currentAudioId: string | null;
  isPlaying: boolean;
  refreshProgress: RefreshProgress | null;
  onPlaySong: (song: Song, queue: Song[]) => void;
  onPlayAll: (playlistId: string) => void;
  onAddToQueue: (songs: Song[], playNext?: boolean) => void;
  onUpdatePlaylistSongs: (playlistId: string, songs: Song[]) => Promise<void>;
  onAddSongsToPlaylist: (playlistId: string, songs: Song[]) => Promise<void>;
  onRefreshPlaylist: (playlistId: string) => Promise<void>;
  getPlayUrl: (bvid: string, cid: string) => Promise<PlayUrlResult>;
  onToast: (severity: 'success' | 'warning' | 'error' | 'info', msg: string) => void;
  compact?: boolean;
}

export function VirtualSongList({
  playlist,
  playlists,
  currentAudioId,
  isPlaying,
  refreshProgress,
  onPlaySong,
  onPlayAll,
  onAddToQueue,
  onUpdatePlaylistSongs,
  onAddSongsToPlaylist,
  onRefreshPlaylist,
  getPlayUrl,
  onToast,
  compact = false,
}: VirtualSongListProps) {
  const parentRef = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editingSongId, setEditingSongId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [copyTargetId, setCopyTargetId] = useState<string>('');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const songs = playlist?.songs || [];

  const filteredSongs = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return songs;
    return songs.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.singer.toLowerCase().includes(q) ||
        s.bvid.toLowerCase().includes(q),
    );
  }, [songs, filter]);

  const rowVirtualizer = useVirtualizer({
    count: filteredSongs.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => (compact ? 52 : 56),
    overscan: 8,
  });

  if (!playlist) {
    return (
      <div className="flex h-full items-center justify-center text-xs text-slate-400">
        请选择或新建一个歌单
      </div>
    );
  }

  const isRefreshing =
    refreshProgress?.running && refreshProgress.playlistId === playlist.id;
  const canDragReorder = !filter.trim();
  const otherPlaylists = playlists.filter((p) => p.id !== playlist.id);

  const selectedSongs = songs.filter((s) => selectedIds.has(s.id));

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllFiltered = () => {
    const allSelected =
      filteredSongs.length > 0 && filteredSongs.every((s) => selectedIds.has(s.id));
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredSongs.map((s) => s.id)));
    }
  };

  const locateCurrent = () => {
    if (!currentAudioId) return;
    const idx = filteredSongs.findIndex((s) => s.id === currentAudioId);
    if (idx >= 0) {
      rowVirtualizer.scrollToIndex(idx, { align: 'center', behavior: 'smooth' });
    } else {
      onToast('info', '当前播放歌曲不在此歌单当前筛选结果中');
    }
  };

  const handleRenameSubmit = async (songId: string) => {
    const nextName = editingName.trim();
    setEditingSongId(null);
    if (!nextName) return;
    const nextSongs = songs.map((s) => (s.id === songId ? { ...s, name: nextName } : s));
    await onUpdatePlaylistSongs(playlist.id, nextSongs);
  };

  const handleDeleteSong = async (songId: string) => {
    const nextSongs = songs.filter((s) => s.id !== songId);
    await onUpdatePlaylistSongs(playlist.id, nextSongs);
    setSelectedIds((prev) => {
      const n = new Set(prev);
      n.delete(songId);
      return n;
    });
  };

  const handleDeduplicate = async () => {
    const seen = new Set<string>();
    const unique: Song[] = [];
    for (const s of songs) {
      const key = `${s.bvid}:${s.cid}`;
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(s);
      }
    }
    const removed = songs.length - unique.length;
    if (removed === 0) {
      onToast('info', '当前歌单没有重复歌曲');
      return;
    }
    await onUpdatePlaylistSongs(playlist.id, unique);
    onToast('success', `已清理 ${removed} 首重复歌曲`);
  };

  const handleDropReorder = async (targetIdx: number) => {
    if (dragIndex === null || dragIndex === targetIdx || !canDragReorder) {
      setDragIndex(null);
      return;
    }
    const copy = [...songs];
    const [moved] = copy.splice(dragIndex, 1);
    copy.splice(targetIdx, 0, moved);
    setDragIndex(null);
    await onUpdatePlaylistSongs(playlist.id, copy);
  };

  const handleDownload = async (song: Song) => {
    setDownloadingId(song.id);
    try {
      const filename = await downloadTrackAudio(song, getPlayUrl);
      onToast('success', `已开始下载 ${filename}`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : '下载失败');
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="flex h-full flex-col gap-2.5 min-h-0">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="truncate text-sm font-bold">{playlist.title}</h2>
          <span className="rounded-full bg-black/5 dark:bg-white/10 px-2 py-0.5 text-[11px] text-slate-500 dark:text-slate-300 tabular-nums">
            {songs.length}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onPlayAll(playlist.id)}
            disabled={songs.length === 0}
            className="inline-flex items-center gap-1 rounded-xl bg-violet-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-violet-500 disabled:opacity-40 transition"
          >
            <Play className="h-3.5 w-3.5 fill-current" /> 播放全部
          </button>
          <button
            type="button"
            onClick={locateCurrent}
            title="定位当前播放歌曲"
            className="rounded-xl border border-black/10 dark:border-white/10 p-1.5 text-slate-500 dark:text-slate-300 hover:border-violet-500/40 hover:text-violet-400"
          >
            <Crosshair className="h-4 w-4" />
          </button>
          {playlist.source && (
            <button
              type="button"
              onClick={() => void onRefreshPlaylist(playlist.id)}
              disabled={Boolean(isRefreshing)}
              title="按原始来源同步更新"
              className="rounded-xl border border-black/10 dark:border-white/10 p-1.5 text-slate-500 dark:text-slate-300 hover:border-violet-500/40 hover:text-violet-400"
            >
              <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleDeduplicate()}
            title="一键去重"
            className="rounded-xl border border-black/10 dark:border-white/10 p-1.5 text-slate-500 dark:text-slate-300 hover:border-violet-500/40 hover:text-violet-400"
          >
            <Sparkles className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Filter + Batch Select Bar */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={toggleSelectAllFiltered}
          title="全选 / 取消全选"
          className="rounded-lg p-1.5 text-slate-400 hover:text-violet-400"
        >
          {filteredSongs.length > 0 && filteredSongs.every((s) => selectedIds.has(s.id)) ? (
            <CheckSquare className="h-4 w-4 text-violet-400" />
          ) : (
            <Square className="h-4 w-4" />
          )}
        </button>

        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="在当前歌单内过滤歌曲、UP主..."
            className="w-full rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.04] pl-8 pr-7 py-1.5 text-xs focus:border-violet-500 focus:outline-none"
          />
          {filter && (
            <button
              type="button"
              onClick={() => setFilter('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Batch Actions Banner */}
      {selectedSongs.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-500/30 bg-violet-500/10 px-2.5 py-1.5 text-xs shrink-0">
          <span className="font-medium text-violet-400">已选 {selectedSongs.length} 首</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                onAddToQueue(selectedSongs);
                onToast('success', `已将 ${selectedSongs.length} 首加入队列`);
                setSelectedIds(new Set());
              }}
              className="rounded-lg bg-violet-600 px-2 py-1 text-[11px] text-white"
            >
              加入队列
            </button>
            {otherPlaylists.length > 0 && (
              <select
                value={copyTargetId}
                onChange={async (e) => {
                  const dest = e.target.value;
                  if (!dest) return;
                  await onAddSongsToPlaylist(dest, selectedSongs);
                  onToast('success', `已复制 ${selectedSongs.length} 首到目标歌单`);
                  setCopyTargetId('');
                  setSelectedIds(new Set());
                }}
                className="rounded-lg border border-white/15 bg-obsidian-850 px-1.5 py-1 text-[11px] text-slate-200"
              >
                <option value="">复制到歌单...</option>
                {otherPlaylists.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={async () => {
                const remain = songs.filter((s) => !selectedIds.has(s.id));
                await onUpdatePlaylistSongs(playlist.id, remain);
                setSelectedIds(new Set());
              }}
              className="rounded-lg bg-rose-600/90 px-2 py-1 text-[11px] text-white"
            >
              删除选中
            </button>
          </div>
        </div>
      )}

      {/* Virtualized Scrollable List */}
      <div ref={parentRef} className="flex-1 min-h-0 overflow-y-auto pr-1">
        {filteredSongs.length === 0 ? (
          <div className="flex h-40 items-center justify-center text-xs text-slate-400">
            {songs.length === 0 ? '歌单还是空的，去搜索或右键 B 站视频添加吧' : '没有匹配的歌曲'}
          </div>
        ) : (
          <div
            style={{
              height: `${rowVirtualizer.getTotalSize()}px`,
              width: '100%',
              position: 'relative',
            }}
          >
            {rowVirtualizer.getVirtualItems().map((vRow) => {
              const song = filteredSongs[vRow.index];
              const isCurrent = currentAudioId === song.id;
              const isChecked = selectedIds.has(song.id);

              return (
                <div
                  key={`${song.id}-${vRow.index}`}
                  draggable={canDragReorder && editingSongId !== song.id}
                  onDragStart={() => setDragIndex(vRow.index)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => void handleDropReorder(vRow.index)}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: `${vRow.size}px`,
                    transform: `translateY(${vRow.start}px)`,
                  }}
                  className="py-0.5"
                >
                  <div
                    className={`group flex h-full items-center gap-2 rounded-xl border px-2 transition ${
                      isCurrent
                        ? 'border-violet-500/45 bg-violet-500/15'
                        : 'border-transparent hover:border-black/10 dark:hover:border-white/10 hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    {/* Checkbox */}
                    <button
                      type="button"
                      onClick={() => toggleSelect(song.id)}
                      className="text-slate-400 hover:text-violet-400 shrink-0"
                    >
                      {isChecked ? (
                        <CheckSquare className="h-3.5 w-3.5 text-violet-400" />
                      ) : (
                        <Square className="h-3.5 w-3.5" />
                      )}
                    </button>

                    {/* Drag / Playing Equalizer */}
                    <div className="w-5 flex items-center justify-center shrink-0">
                      {isCurrent && isPlaying ? (
                        <div className="flex h-3 items-end gap-0.5">
                          <span className="eq-bar-1 w-0.5 h-3 rounded bg-violet-400" />
                          <span className="eq-bar-2 w-0.5 h-3 rounded bg-fuchsia-400" />
                          <span className="eq-bar-3 w-0.5 h-3 rounded bg-indigo-400" />
                        </div>
                      ) : canDragReorder ? (
                        <GripVertical className="h-3.5 w-3.5 text-slate-400/60 cursor-grab" />
                      ) : (
                        <span className="text-[11px] text-slate-400">{vRow.index + 1}</span>
                      )}
                    </div>

                    {/* Cover + Title */}
                    {editingSongId === song.id ? (
                      <div className="flex flex-1 items-center gap-1 min-w-0">
                        <input
                          type="text"
                          autoFocus
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleRenameSubmit(song.id);
                            if (e.key === 'Escape') setEditingSongId(null);
                          }}
                          className="flex-1 min-w-0 rounded bg-black/10 dark:bg-white/10 px-2 py-1 text-xs focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => void handleRenameSubmit(song.id)}
                          className="p-1 text-emerald-400"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onPlaySong(song, songs)}
                        className="flex flex-1 items-center gap-2.5 min-w-0 text-left"
                      >
                        <img
                          src={song.cover}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="h-9 w-9 rounded-lg object-cover shrink-0 bg-obsidian-800"
                        />
                        <div className="min-w-0 flex-1">
                          <div
                            className={`truncate text-xs font-medium ${
                              isCurrent ? 'text-violet-400 font-semibold' : ''
                            }`}
                          >
                            {song.name}
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-400 truncate">
                            <span className="truncate">{song.singer}</span>
                            {song.duration ? (
                              <span className="shrink-0 tabular-nums">
                                · {formatDuration(song.duration)}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </button>
                    )}

                    {/* Row Hover Actions */}
                    {editingSongId !== song.id && (
                      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                        <button
                          type="button"
                          title="下一首播放"
                          onClick={() => {
                            onAddToQueue([song], true);
                            onToast('success', `已设为下一首播放`);
                          }}
                          className="rounded p-1 text-slate-400 hover:text-violet-400"
                        >
                          <ListPlus className="h-3.5 w-3.5" />
                        </button>
                        {!compact && (
                          <button
                            type="button"
                            title="下载原音质音频 (.flac / .m4a)"
                            disabled={downloadingId === song.id}
                            onClick={() => void handleDownload(song)}
                            className="rounded p-1 text-slate-400 hover:text-violet-400 disabled:opacity-40"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {otherPlaylists.length > 0 && (
                          <button
                            type="button"
                            title={`添加到「${otherPlaylists[0].title}」`}
                            onClick={async () => {
                              await onAddSongsToPlaylist(otherPlaylists[0].id, [song]);
                              onToast('success', `已添加到「${otherPlaylists[0].title}」`);
                            }}
                            className="rounded p-1 text-slate-400 hover:text-violet-400"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          title="重命名"
                          onClick={() => {
                            setEditingSongId(song.id);
                            setEditingName(song.name);
                          }}
                          className="rounded p-1 text-slate-400 hover:text-violet-400"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="删除"
                          onClick={() => void handleDeleteSong(song.id)}
                          className="rounded p-1 text-slate-400 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
