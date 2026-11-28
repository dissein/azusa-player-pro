import { useEffect, useState } from 'react';
import {
  FolderHeart,
  ListPlus,
  Loader2,
  Play,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  fetchFavSongs,
  fetchMyBiliFavFolders,
  fetchSongsBySource,
  fetchVideoSongs,
  resolveShortLink,
  searchBilibiliVideos,
} from '../../lib/bilibili';
import { parseInput } from '../../lib/parser';
import type {
  BiliFavFolder,
  BiliSearchItem,
  BiliUserInfo,
  Playlist,
  PlaylistSource,
  Song,
} from '../../lib/types';
import { formatDuration, formatPlayCount } from '../utils/format';

interface SearchPanelProps {
  playlists: Playlist[];
  user: BiliUserInfo;
  selectedPlaylistId: string | null;
  onPlayTrack: (song: Song, queue?: Song[]) => void;
  onAddToQueue: (songs: Song[]) => void;
  onCreatePlaylist: (title: string, songs: Song[], source?: PlaylistSource) => Promise<void>;
  onAddToPlaylist: (playlistId: string, songs: Song[]) => Promise<void>;
  onToast: (severity: 'success' | 'warning' | 'error' | 'info', msg: string) => void;
  compact?: boolean;
}

export function SearchPanel({
  playlists,
  user,
  selectedPlaylistId,
  onPlayTrack,
  onAddToQueue,
  onCreatePlaylist,
  onAddToPlaylist,
  onToast,
  compact = false,
}: SearchPanelProps) {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingTip, setLoadingTip] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [keywordResults, setKeywordResults] = useState<BiliSearchItem[]>([]);
  const [sourceResult, setSourceResult] = useState<{
    title: string;
    songs: Song[];
    source?: PlaylistSource;
  } | null>(null);

  const [myFolders, setMyFolders] = useState<BiliFavFolder[]>([]);
  const [showFolders, setShowFolders] = useState(false);
  const [loadingFolders, setLoadingFolders] = useState(false);
  const [targetPlaylistId, setTargetPlaylistId] = useState<string>(
    selectedPlaylistId || playlists[0]?.id || '',
  );

  useEffect(() => {
    if (!targetPlaylistId && playlists.length > 0) {
      setTargetPlaylistId(selectedPlaylistId || playlists[0].id);
    }
  }, [playlists, selectedPlaylistId, targetPlaylistId]);

  const handleSearch = async (rawInput?: string) => {
    const raw = (rawInput ?? query).trim();
    if (!raw) return;

    setLoading(true);
    setError(null);
    setLoadingTip('正在解析并请求 B 站...');

    try {
      let parsed = parseInput(raw);
      if (parsed.type === 'shortlink') {
        setLoadingTip('正在解析 b23 短链接...');
        parsed = await resolveShortLink(parsed.url);
      }

      if (parsed.type === 'keyword') {
        setSourceResult(null);
        const res = await searchBilibiliVideos(parsed.keyword, 1);
        setKeywordResults(res.items);
        if (res.items.length === 0) {
          setError('未搜索到相关 B 站视频，换个关键词试试');
        }
        return;
      }

      if (parsed.type === 'aid') {
        setKeywordResults([]);
        const songs = await fetchVideoSongs(parsed.aid, true);
        setSourceResult({
          title: songs[0]?.name || `av${parsed.aid}`,
          songs,
          source: songs[0]?.bvid ? { type: 'bvid', bvid: songs[0].bvid } : undefined,
        });
        return;
      }

      setKeywordResults([]);
      const res = await fetchSongsBySource(parsed as PlaylistSource, (done, total) => {
        if (total > 1) setLoadingTip(`正在极速加载 (${done}/${total})...`);
      });
      setSourceResult({
        title: res.title,
        songs: res.songs,
        source: parsed as PlaylistSource,
      });
      if (res.songs.length === 0) {
        setError('未从该链接获取到可播放的音频');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '搜索或解析失败');
    } finally {
      setLoading(false);
      setLoadingTip('');
    }
  };

  const handleToggleMyFolders = async () => {
    const next = !showFolders;
    setShowFolders(next);
    if (next && myFolders.length === 0 && user.isLogin) {
      setLoadingFolders(true);
      try {
        const list = await fetchMyBiliFavFolders();
        setMyFolders(list);
      } catch (err) {
        onToast('error', err instanceof Error ? err.message : '读取 B 站收藏夹失败');
      } finally {
        setLoadingFolders(false);
      }
    }
  };

  const handleImportFavFolder = async (folder: BiliFavFolder, playNow: boolean) => {
    setShowFolders(false);
    setLoading(true);
    setLoadingTip(`正在导入「${folder.title}」...`);
    setError(null);
    try {
      const res = await fetchFavSongs(String(folder.id), (done, total) => {
        setLoadingTip(`导入「${folder.title}」(${done}/${total})`);
      });
      if (res.songs.length === 0) {
        onToast('warning', '该收藏夹暂无可播放视频');
        return;
      }
      await onCreatePlaylist(folder.title, res.songs, {
        type: 'fav',
        mid: String(folder.id),
      });
      onToast('success', `已导入歌单「${folder.title}」(${res.songs.length} 首)`);
      if (playNow) {
        onPlayTrack(res.songs[0], res.songs);
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : '导入失败');
    } finally {
      setLoading(false);
      setLoadingTip('');
    }
  };

  const handleSearchItemAction = async (
    item: BiliSearchItem,
    mode: 'play' | 'queue' | 'playlist',
  ) => {
    try {
      const songs = await fetchVideoSongs(item.bvid);
      if (songs.length === 0) {
        onToast('warning', '未找到该视频的音频流');
        return;
      }
      if (mode === 'play') {
        onPlayTrack(songs[0], songs.length > 1 ? songs : undefined);
      } else if (mode === 'queue') {
        onAddToQueue(songs);
        onToast('success', `已将 ${songs.length} 首加入播放队列`);
      } else {
        const destId = targetPlaylistId || playlists[0]?.id;
        if (!destId) {
          await onCreatePlaylist(item.title, songs, { type: 'bvid', bvid: item.bvid });
          onToast('success', `已创建歌单「${item.title}」`);
        } else {
          await onAddToPlaylist(destId, songs);
          const pl = playlists.find((p) => p.id === destId);
          onToast('success', `已添加到「${pl?.title || '歌单'}」`);
        }
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : '获取视频信息失败');
    }
  };

  return (
    <div className="flex h-full flex-col gap-3 min-h-0">
      {/* Search Bar */}
      <div className="flex flex-col gap-2 shrink-0">
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSearch();
              }}
              placeholder="搜歌名 / UP主，或粘贴视频链接 / BV号 / b23 / 收藏夹"
              className="w-full rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.04] dark:bg-white/[0.05] pl-9 pr-8 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => void handleSearch()}
            disabled={loading || !query.trim()}
            className="shrink-0 rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50 transition"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : '搜索'}
          </button>
        </div>

        {/* Helper actions row */}
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <button
            type="button"
            onClick={() => void handleToggleMyFolders()}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium transition ${
              showFolders
                ? 'bg-pink-500/20 text-pink-400'
                : 'bg-black/5 dark:bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-pink-500/15 hover:text-pink-400'
            }`}
          >
            <FolderHeart className="h-3.5 w-3.5" />
            我的 B 站收藏夹
          </button>

          {playlists.length > 0 && (
            <div className="flex items-center gap-1 min-w-0">
              <span className="text-slate-400 shrink-0">导入到:</span>
              <select
                value={targetPlaylistId}
                onChange={(e) => setTargetPlaylistId(e.target.value)}
                className="max-w-[140px] truncate rounded-lg border border-black/10 dark:border-white/10 bg-transparent px-1.5 py-0.5 text-[11px] focus:outline-none"
              >
                {playlists.map((pl) => (
                  <option key={pl.id} value={pl.id} className="bg-white dark:bg-obsidian-850">
                    {pl.title}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* My Bilibili Fav Folders Drawer */}
      {showFolders && (
        <div className="shrink-0 rounded-2xl border border-pink-500/25 bg-pink-500/[0.06] p-2.5 space-y-2 max-h-52 overflow-y-auto">
          {!user.isLogin ? (
            <div className="text-xs text-slate-400 py-2 text-center">
              请先在浏览器中登录 bilibili.com，然后在音质设置中刷新账号状态即可一键导入个人收藏夹。
            </div>
          ) : loadingFolders ? (
            <div className="flex items-center justify-center gap-2 py-3 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              正在读取你的 B 站收藏夹...
            </div>
          ) : myFolders.length === 0 ? (
            <div className="text-xs text-slate-400 py-2 text-center">未找到创建的收藏夹</div>
          ) : (
            <div className="space-y-1.5">
              {myFolders.map((folder) => (
                <div
                  key={folder.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-black/5 dark:bg-white/5 px-2.5 py-1.5"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium">{folder.title}</div>
                    <div className="text-[10px] text-slate-400">{folder.mediaCount} 个内容</div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleImportFavFolder(folder, false)}
                      className="rounded-lg bg-black/10 dark:bg-white/10 px-2 py-1 text-[11px] hover:bg-violet-500 hover:text-white transition"
                    >
                      保存歌单
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleImportFavFolder(folder, true)}
                      className="rounded-lg bg-violet-600 px-2 py-1 text-[11px] text-white hover:bg-violet-500 transition"
                    >
                      导入并播放
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Status / Error */}
      {loadingTip && (
        <div className="flex items-center gap-2 rounded-xl bg-violet-500/10 px-3 py-2 text-xs text-violet-400 shrink-0">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          <span>{loadingTip}</span>
        </div>
      )}
      {error && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/20 px-3 py-2 text-xs text-rose-400 shrink-0">
          {error}
        </div>
      )}

      {/* Results Area */}
      <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
        {/* Source Parse Result */}
        {sourceResult && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-500/25 bg-violet-500/10 p-2.5">
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold">{sourceResult.title}</div>
                <div className="text-[11px] text-slate-400">
                  共解析 {sourceResult.songs.length} 首音频
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    sourceResult.songs[0] &&
                    onPlayTrack(sourceResult.songs[0], sourceResult.songs)
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-violet-500"
                >
                  <Play className="h-3 w-3 fill-current" /> 播放全部
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await onCreatePlaylist(
                      sourceResult.title,
                      sourceResult.songs,
                      sourceResult.source,
                    );
                    onToast('success', `已保存为新歌单「${sourceResult.title}」`);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-black/10 dark:bg-white/10 px-2.5 py-1 text-[11px] hover:bg-violet-500/20"
                >
                  <Plus className="h-3 w-3" /> 存为歌单
                </button>
                {targetPlaylistId && (
                  <button
                    type="button"
                    onClick={async () => {
                      await onAddToPlaylist(targetPlaylistId, sourceResult.songs);
                      onToast('success', `已追加 ${sourceResult.songs.length} 首到目标歌单`);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-black/10 dark:bg-white/10 px-2.5 py-1 text-[11px] hover:bg-violet-500/20"
                  >
                    <ListPlus className="h-3 w-3" /> 添加
                  </button>
                )}
              </div>
            </div>

            {sourceResult.songs.map((song, idx) => (
              <div
                key={song.id}
                className="group flex items-center justify-between gap-2 rounded-xl border border-transparent hover:border-black/10 dark:hover:border-white/10 hover:bg-black/[0.03] dark:hover:bg-white/[0.04] px-2.5 py-1.5 transition"
              >
                <button
                  type="button"
                  onClick={() => onPlayTrack(song, sourceResult.songs)}
                  className="flex flex-1 items-center gap-2.5 min-w-0 text-left"
                >
                  <span className="w-5 text-center text-[11px] text-slate-400 shrink-0">
                    {idx + 1}
                  </span>
                  <img
                    src={song.cover}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="h-9 w-9 rounded-lg object-cover shrink-0 bg-obsidian-800"
                  />
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium">{song.name}</div>
                    <div className="truncate text-[11px] text-slate-400">
                      {song.singer} · {formatDuration(song.duration)}
                    </div>
                  </div>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    title="加入队列"
                    onClick={() => {
                      onAddToQueue([song]);
                      onToast('success', `已加入队列: ${song.name}`);
                    }}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-violet-500/15 hover:text-violet-400"
                  >
                    <ListPlus className="h-3.5 w-3.5" />
                  </button>
                  {targetPlaylistId && (
                    <button
                      type="button"
                      title="添加到目标歌单"
                      onClick={async () => {
                        await onAddToPlaylist(targetPlaylistId, [song]);
                        onToast('success', `已添加到歌单`);
                      }}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-violet-500/15 hover:text-violet-400"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Keyword Search Results */}
        {keywordResults.map((item) => (
          <div
            key={item.bvid}
            className="group flex items-center justify-between gap-2.5 rounded-xl border border-black/5 dark:border-white/5 bg-black/[0.02] dark:bg-white/[0.03] hover:border-violet-500/35 p-2 transition"
          >
            <button
              type="button"
              onClick={() => void handleSearchItemAction(item, 'play')}
              className="flex flex-1 items-center gap-2.5 min-w-0 text-left"
            >
              <div className="relative h-11 w-16 shrink-0 overflow-hidden rounded-lg bg-obsidian-800">
                <img
                  src={item.pic}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <span className="absolute bottom-0.5 right-0.5 rounded bg-black/75 px-1 text-[9px] text-white tabular-nums">
                  {formatDuration(item.duration)}
                </span>
              </div>
              <div className="min-w-0">
                <div className="line-clamp-1 text-xs font-medium group-hover:text-violet-400 transition-colors">
                  {item.title}
                </div>
                <div className="truncate text-[11px] text-slate-400 mt-0.5">
                  {item.author} · {formatPlayCount(item.play)} 播放
                </div>
              </div>
            </button>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                title="加入播放队列"
                onClick={() => void handleSearchItemAction(item, 'queue')}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-violet-500/15 hover:text-violet-400"
              >
                <ListPlus className="h-4 w-4" />
              </button>
              <button
                type="button"
                title="添加到歌单"
                onClick={() => void handleSearchItemAction(item, 'playlist')}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-violet-500/15 hover:text-violet-400"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}

        {/* Empty State */}
        {!loading && keywordResults.length === 0 && !sourceResult && !error && (
          <div
            className={`flex flex-col items-center justify-center text-center text-slate-400 ${
              compact ? 'py-8' : 'py-14'
            } space-y-2`}
          >
            <Sparkles className="h-7 w-7 text-violet-400/70" />
            <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
              输入歌名 / UP主关键词直接搜索 B 站
            </div>
            <p className="text-[11px] max-w-[260px] text-slate-400">
              也支持直接粘贴 B 站视频完整链接、BV 号、av 号、b23.tv 短链、收藏夹 ID 或合集链接
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
