import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import {
  Disc3,
  ExternalLink,
  ListMusic,
  Maximize2,
  Mic2,
  Moon,
  PanelRightOpen,
  Search,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import '../ui/styles.css';
import type { PlayMode } from '../lib/types';
import { AmbientCover } from '../ui/components/AmbientCover';
import { AudioPanel } from '../ui/components/AudioPanel';
import { LyricView } from '../ui/components/LyricView';
import { PlaylistSidebar } from '../ui/components/PlaylistSidebar';
import { ProgressBar } from '../ui/components/ProgressBar';
import { QualityBadge } from '../ui/components/QualityBadge';
import { QueueDrawer } from '../ui/components/QueueDrawer';
import { SearchPanel } from '../ui/components/SearchPanel';
import { ToastBanner } from '../ui/components/ToastBanner';
import { TransportControls } from '../ui/components/TransportControls';
import { VirtualSongList } from '../ui/components/VirtualSongList';
import { usePlayerBridge } from '../ui/hooks/usePlayerBridge';

type PopupTab = 'now' | 'playlists' | 'search' | 'lyrics' | 'queue' | 'audio';

const MODE_ORDER: PlayMode[] = ['order', 'loop', 'single', 'shuffle'];

function PopupApp() {
  const {
    ready,
    player,
    playlists,
    settings,
    user,
    refreshProgress,
    toast,
    showToast,
    dispatch,
    getPlayUrl,
  } = usePlayerBridge();

  const [tab, setTab] = useState<PopupTab>('now');
  const [showPlaylistPicker, setShowPlaylistPicker] = useState(false);
  const [windowId, setWindowId] = useState<number | null>(null);

  useEffect(() => {
    chrome.windows.getCurrent((win) => {
      if (typeof win?.id === 'number') setWindowId(win.id);
    });
  }, []);

  const selectedPlaylist =
    playlists.find((p) => p.id === settings.selectedPlaylistId) || playlists[0] || null;
  const dspActive = settings.audio.eqEnabled || settings.audio.normalizeLoudness;
  const track = player.currentTrack;

  const openSidePanel = () => {
    if (windowId !== null && chrome.sidePanel?.open) {
      chrome.sidePanel
        .open({ windowId })
        .then(() => window.close())
        .catch(() => {});
    }
  };

  const openFullApp = () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('app.html') });
    window.close();
  };

  const cyclePlayMode = () => {
    const idx = MODE_ORDER.indexOf(player.playMode);
    const next = MODE_ORDER[(idx + 1) % MODE_ORDER.length];
    void dispatch({ type: 'SET_PLAY_MODE', mode: next });
  };

  if (!ready) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#09090e] text-xs text-slate-400">
        正在连接音频引擎...
      </div>
    );
  }

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-slate-50 text-slate-900 dark:bg-[#09090e] dark:text-slate-100">
      <ToastBanner toast={toast} />

      {/* Top Header */}
      <header className="flex items-center justify-between border-b border-black/5 dark:border-white/10 px-3 py-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-tr from-violet-600 to-fuchsia-500 text-white shadow-sm">
            <Disc3 className="h-3.5 w-3.5" />
          </div>
          <span className="text-xs font-bold tracking-tight truncate">电梓播放器 Pro</span>
          <QualityBadge quality={player.qualityInfo} compact />
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() =>
              void dispatch({
                type: 'UPDATE_SETTINGS',
                patch: { theme: settings.theme === 'dark' ? 'light' : 'dark' },
              })
            }
            title="切换深/浅主题"
            className="rounded-lg p-1.5 text-slate-500 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10"
          >
            {settings.theme === 'dark' ? (
              <Sun className="h-3.5 w-3.5" />
            ) : (
              <Moon className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={openSidePanel}
            title="在浏览器侧边栏固定打开"
            className="rounded-lg p-1.5 text-slate-500 dark:text-slate-300 hover:bg-violet-500/15 hover:text-violet-400"
          >
            <PanelRightOpen className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={openFullApp}
            title="展开全屏工作台"
            className="rounded-lg p-1.5 text-slate-500 dark:text-slate-300 hover:bg-violet-500/15 hover:text-violet-400"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-h-0 overflow-hidden p-3">
        {tab === 'now' && (
          <div className="flex h-full flex-col justify-between gap-3">
            <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center px-2">
              <AmbientCover
                src={track?.cover}
                alt={track?.name}
                sizeClass="w-36 h-36"
                isPlaying={player.isPlaying}
              />
              <div className="w-full space-y-1">
                <div className="line-clamp-2 text-sm font-bold leading-snug">
                  {track?.name || '暂无播放曲目'}
                </div>
                <div className="flex items-center justify-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <span className="truncate max-w-[220px]">
                    {track?.singer || '点击下方歌单或搜索开始听歌'}
                  </span>
                  {track?.bvid && (
                    <a
                      href={`https://www.bilibili.com/video/${track.bvid}`}
                      target="_blank"
                      rel="noreferrer"
                      title="在 B 站打开原视频"
                      className="text-violet-400 hover:text-violet-300"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </div>
              {player.error && (
                <div className="rounded-lg bg-rose-500/15 px-2.5 py-1 text-[11px] text-rose-400">
                  {player.error}
                </div>
              )}
            </div>

            <div className="space-y-2.5 rounded-2xl border border-black/5 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.03] p-3">
              <ProgressBar
                currentTime={player.currentTime}
                duration={player.duration}
                onSeek={(t) => void dispatch({ type: 'SEEK', time: t })}
                compact
              />
              <TransportControls
                isPlaying={player.isPlaying}
                isLoading={player.isLoading}
                playMode={player.playMode}
                volume={player.volume}
                muted={player.muted}
                sleepTimerEnd={player.sleepTimerEnd}
                dspActive={dspActive}
                compact
                onTogglePlay={() => void dispatch({ type: 'TOGGLE_PLAY' })}
                onPrev={() => void dispatch({ type: 'PREV_TRACK' })}
                onNext={() => void dispatch({ type: 'NEXT_TRACK' })}
                onCyclePlayMode={cyclePlayMode}
                onVolumeChange={(v) => void dispatch({ type: 'SET_VOLUME', volume: v })}
                onToggleMute={() => void dispatch({ type: 'TOGGLE_MUTE' })}
                onSetSleepTimer={(m) => void dispatch({ type: 'SET_SLEEP_TIMER', minutes: m })}
                onOpenAudioPanel={() => setTab('audio')}
              />
            </div>
          </div>
        )}

        {tab === 'playlists' && (
          <div className="flex h-full flex-col gap-2 min-h-0">
            <div className="flex items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowPlaylistPicker((v) => !v)}
                className="rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.05] px-2.5 py-1 text-xs font-medium hover:border-violet-500/40"
              >
                {showPlaylistPicker ? '返回歌曲列表' : `切换/管理歌单 (${playlists.length})`}
              </button>
              <span className="text-[11px] text-slate-400 truncate">
                {selectedPlaylist?.title}
              </span>
            </div>

            <div className="flex-1 min-h-0">
              {showPlaylistPicker ? (
                <PlaylistSidebar
                  playlists={playlists}
                  selectedPlaylistId={selectedPlaylist?.id || null}
                  refreshProgress={refreshProgress}
                  onSelectPlaylist={(id) => {
                    void dispatch({ type: 'UPDATE_SETTINGS', patch: { selectedPlaylistId: id } });
                    setShowPlaylistPicker(false);
                  }}
                  onPlayPlaylist={(id) => {
                    void dispatch({ type: 'PLAY_PLAYLIST', playlistId: id });
                    setShowPlaylistPicker(false);
                  }}
                  onCreatePlaylist={async (title) => {
                    await dispatch({ type: 'CREATE_PLAYLIST', title });
                  }}
                  onRenamePlaylist={async (id, title) => {
                    await dispatch({ type: 'RENAME_PLAYLIST', playlistId: id, title });
                  }}
                  onDeletePlaylist={async (id) => {
                    await dispatch({ type: 'DELETE_PLAYLIST', playlistId: id });
                  }}
                  onRefreshPlaylist={async (id) => {
                    await dispatch({ type: 'REFRESH_PLAYLIST', playlistId: id });
                  }}
                  onImportBackup={async (rawJson) => {
                    await dispatch({ type: 'IMPORT_BACKUP', rawJson });
                  }}
                  onToast={showToast}
                />
              ) : (
                <VirtualSongList
                  playlist={selectedPlaylist}
                  playlists={playlists}
                  currentAudioId={track?.id || null}
                  isPlaying={player.isPlaying}
                  refreshProgress={refreshProgress}
                  onPlaySong={(song, queue) =>
                    void dispatch({ type: 'PLAY_TRACK', song, queue })
                  }
                  onPlayAll={(id) => void dispatch({ type: 'PLAY_PLAYLIST', playlistId: id })}
                  onAddToQueue={(songs, playNext) =>
                    void dispatch({ type: 'ADD_TO_QUEUE', songs, playNext })
                  }
                  onUpdatePlaylistSongs={async (id, songs) => {
                    await dispatch({ type: 'UPDATE_PLAYLIST_SONGS', playlistId: id, songs });
                  }}
                  onAddSongsToPlaylist={async (id, songs) => {
                    await dispatch({ type: 'ADD_SONGS_TO_PLAYLIST', playlistId: id, songs });
                  }}
                  onRefreshPlaylist={async (id) => {
                    await dispatch({ type: 'REFRESH_PLAYLIST', playlistId: id });
                  }}
                  getPlayUrl={getPlayUrl}
                  onToast={showToast}
                  compact
                />
              )}
            </div>
          </div>
        )}

        {tab === 'search' && (
          <SearchPanel
            playlists={playlists}
            user={user}
            selectedPlaylistId={selectedPlaylist?.id || null}
            onPlayTrack={(song, queue) =>
              void dispatch({ type: 'PLAY_TRACK', song, queue })
            }
            onAddToQueue={(songs) => void dispatch({ type: 'ADD_TO_QUEUE', songs })}
            onCreatePlaylist={async (title, songs, source) => {
              await dispatch({ type: 'CREATE_PLAYLIST', title, songs, source });
            }}
            onAddToPlaylist={async (playlistId, songs) => {
              await dispatch({ type: 'ADD_SONGS_TO_PLAYLIST', playlistId, songs });
            }}
            onToast={showToast}
            compact
          />
        )}

        {tab === 'lyrics' && (
          <LyricView
            track={track}
            currentTime={player.currentTime}
            fontSize={settings.lyricFontSize}
            showTrans={settings.showLyricTrans}
            onSeek={(t) => void dispatch({ type: 'SEEK', time: t })}
            onChangeFontSize={(s) =>
              void dispatch({ type: 'UPDATE_SETTINGS', patch: { lyricFontSize: s } })
            }
            onToggleTrans={() =>
              void dispatch({
                type: 'UPDATE_SETTINGS',
                patch: { showLyricTrans: !settings.showLyricTrans },
              })
            }
          />
        )}

        {tab === 'queue' && (
          <QueueDrawer
            queue={player.queue}
            currentIndex={player.currentIndex}
            isPlaying={player.isPlaying}
            onPlayIndex={(idx) => void dispatch({ type: 'PLAY_INDEX', index: idx })}
            onRemoveIndex={(idx) => void dispatch({ type: 'REMOVE_FROM_QUEUE', index: idx })}
            onReorder={(from, to) =>
              void dispatch({ type: 'REORDER_QUEUE', fromIndex: from, toIndex: to })
            }
            onClearQueue={() => void dispatch({ type: 'CLEAR_QUEUE' })}
            onSaveAsPlaylist={async (title, songs) => {
              await dispatch({ type: 'CREATE_PLAYLIST', title, songs });
              showToast('success', `已保存为歌单「${title}」`);
            }}
          />
        )}

        {tab === 'audio' && (
          <div className="h-full overflow-y-auto pr-1">
            <AudioPanel
              audio={settings.audio}
              user={user}
              onUpdateAudio={(patch) => void dispatch({ type: 'UPDATE_AUDIO_SETTINGS', patch })}
              onRefreshUser={() => void dispatch({ type: 'REFRESH_BILI_USER' })}
            />
          </div>
        )}
      </main>

      {/* Persistent Mini Bar when not on Now Playing tab */}
      {tab !== 'now' && track && (
        <div className="flex items-center justify-between gap-2 border-t border-black/5 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.04] px-3 py-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setTab('now')}
            className="flex flex-1 items-center gap-2 min-w-0 text-left"
          >
            <img
              src={track.cover}
              alt=""
              referrerPolicy="no-referrer"
              className="h-8 w-8 rounded-lg object-cover shrink-0"
            />
            <div className="min-w-0">
              <div className="truncate text-xs font-medium">{track.name}</div>
              <div className="truncate text-[10px] text-slate-400">{track.singer}</div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => void dispatch({ type: 'TOGGLE_PLAY' })}
            className="rounded-full bg-violet-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-violet-500 shrink-0"
          >
            {player.isPlaying ? '暂停' : '播放'}
          </button>
        </div>
      )}

      {/* Bottom Tab Navigation */}
      <nav className="grid grid-cols-6 border-t border-black/5 dark:border-white/10 bg-white/80 dark:bg-obsidian-900/90 px-1 py-1 shrink-0">
        {(
          [
            { id: 'now', label: '播放', Icon: Disc3 },
            { id: 'playlists', label: '歌单', Icon: ListMusic },
            { id: 'search', label: '搜索', Icon: Search },
            { id: 'lyrics', label: '歌词', Icon: Mic2 },
            { id: 'queue', label: '队列', Icon: ListMusic },
            { id: 'audio', label: '音质', Icon: SlidersHorizontal },
          ] as Array<{ id: PopupTab; label: string; Icon: typeof Disc3 }>
        ).map(({ id, label, Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex flex-col items-center gap-0.5 rounded-xl py-1 text-[10px] font-medium transition ${
                active
                  ? 'text-violet-500 dark:text-violet-300 bg-violet-500/10'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <PopupApp />
  </React.StrictMode>,
);
