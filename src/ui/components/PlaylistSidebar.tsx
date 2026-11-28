import { useRef, useState } from 'react';
import {
  Check,
  Download,
  FolderPlus,
  ListMusic,
  Pencil,
  Play,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Playlist, RefreshProgress } from '../../lib/types';
import { exportAllData } from '../../lib/storage';

interface PlaylistSidebarProps {
  playlists: Playlist[];
  selectedPlaylistId: string | null;
  refreshProgress: RefreshProgress | null;
  onSelectPlaylist: (id: string) => void;
  onPlayPlaylist: (id: string) => void;
  onCreatePlaylist: (title: string) => Promise<void>;
  onRenamePlaylist: (id: string, title: string) => Promise<void>;
  onDeletePlaylist: (id: string) => Promise<void>;
  onRefreshPlaylist: (id: string) => Promise<void>;
  onImportBackup: (rawJson: string) => Promise<void>;
  onToast: (severity: 'success' | 'warning' | 'error' | 'info', msg: string) => void;
}

export function PlaylistSidebar({
  playlists,
  selectedPlaylistId,
  refreshProgress,
  onSelectPlaylist,
  onPlayPlaylist,
  onCreatePlaylist,
  onRenamePlaylist,
  onDeletePlaylist,
  onRefreshPlaylist,
  onImportBackup,
  onToast,
}: PlaylistSidebarProps) {
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleCreate = async () => {
    const trimmed = newTitle.trim();
    if (!trimmed) return;
    await onCreatePlaylist(trimmed);
    setNewTitle('');
    setCreating(false);
  };

  const handleRename = async (id: string) => {
    const trimmed = editTitle.trim();
    if (!trimmed) {
      setEditingId(null);
      return;
    }
    await onRenamePlaylist(id, trimmed);
    setEditingId(null);
  };

  const handleExport = async () => {
    try {
      const bundle = await exportAllData();
      const blob = new Blob([JSON.stringify(bundle, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `AzusaProBackup_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      onToast('success', '歌单备份已导出');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : '导出失败');
    }
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      await onImportBackup(text);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : '导入失败，请检查 JSON 文件格式');
    }
  };

  return (
    <div className="flex h-full flex-col gap-2 min-h-0">
      {/* Header */}
      <div className="flex items-center justify-between px-1 shrink-0">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          我的歌单 ({playlists.length})
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setCreating((v) => !v)}
            title="新建歌单"
            className="rounded-lg p-1.5 text-slate-500 dark:text-slate-300 hover:bg-violet-500/15 hover:text-violet-400 transition"
          >
            <FolderPlus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="导入备份 JSON（兼容旧版电梓播放器导出文件）"
            className="rounded-lg p-1.5 text-slate-500 dark:text-slate-300 hover:bg-violet-500/15 hover:text-violet-400 transition"
          >
            <Upload className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => void handleExport()}
            title="导出全部歌单备份"
            className="rounded-lg p-1.5 text-slate-500 dark:text-slate-300 hover:bg-violet-500/15 hover:text-violet-400 transition"
          >
            <Download className="h-4 w-4" />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              void handleImportFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {/* Inline Create Input */}
      {creating && (
        <div className="flex items-center gap-1 rounded-xl border border-violet-500/40 bg-violet-500/10 p-1.5 shrink-0">
          <input
            type="text"
            autoFocus
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleCreate();
              if (e.key === 'Escape') setCreating(false);
            }}
            placeholder="输入歌单名称..."
            className="flex-1 min-w-0 bg-transparent px-2 py-1 text-xs focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void handleCreate()}
            className="rounded-lg bg-violet-600 p-1 text-white hover:bg-violet-500"
          >
            <Check className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setCreating(false)}
            className="rounded-lg p-1 text-slate-400 hover:text-slate-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Playlist Items */}
      <div className="flex-1 min-h-0 overflow-y-auto space-y-1 pr-0.5">
        {playlists.map((pl) => {
          const active = pl.id === selectedPlaylistId;
          const isRefreshing = refreshProgress?.running && refreshProgress.playlistId === pl.id;

          return (
            <div
              key={pl.id}
              className={`group rounded-xl border px-2.5 py-2 transition ${
                active
                  ? 'border-violet-500/45 bg-violet-500/15'
                  : 'border-transparent hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
              }`}
            >
              {editingId === pl.id ? (
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    autoFocus
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleRename(pl.id);
                      if (e.key === 'Escape') setEditingId(null);
                    }}
                    className="flex-1 min-w-0 rounded bg-black/10 dark:bg-white/10 px-2 py-0.5 text-xs focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleRename(pl.id)}
                    className="p-1 text-emerald-400"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectPlaylist(pl.id)}
                    className="flex flex-1 items-center gap-2 min-w-0 text-left"
                  >
                    <ListMusic
                      className={`h-4 w-4 shrink-0 ${
                        active ? 'text-violet-400' : 'text-slate-400'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium">{pl.title}</div>
                      <div className="text-[10px] text-slate-400">
                        {isRefreshing
                          ? `同步中 ${refreshProgress.processed}/${refreshProgress.total || '?'}`
                          : `${pl.songs.length} 首`}
                      </div>
                    </div>
                  </button>

                  {confirmDeleteId === pl.id ? (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          await onDeletePlaylist(pl.id);
                          setConfirmDeleteId(null);
                        }}
                        className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] text-white"
                      >
                        删除
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded bg-black/10 dark:bg-white/10 px-1.5 py-0.5 text-[10px]"
                      >
                        取消
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                      <button
                        type="button"
                        title="播放此歌单"
                        onClick={() => onPlayPlaylist(pl.id)}
                        className="rounded p-1 text-slate-400 hover:text-violet-400"
                      >
                        <Play className="h-3.5 w-3.5" />
                      </button>
                      {pl.source && (
                        <button
                          type="button"
                          title="按原始来源刷新"
                          onClick={() => void onRefreshPlaylist(pl.id)}
                          className="rounded p-1 text-slate-400 hover:text-violet-400"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
                          />
                        </button>
                      )}
                      <button
                        type="button"
                        title="重命名"
                        onClick={() => {
                          setEditingId(pl.id);
                          setEditTitle(pl.title);
                        }}
                        className="rounded p-1 text-slate-400 hover:text-violet-400"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      {playlists.length > 1 && (
                        <button
                          type="button"
                          title="删除歌单"
                          onClick={() => setConfirmDeleteId(pl.id)}
                          className="rounded p-1 text-slate-400 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
