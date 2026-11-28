import React, { useState } from 'react';
import ReactDOM from 'react-dom/client';
import {
  Disc3,
  ExternalLink,
  ListMusic,
  Maximize2,
  Mic2,
  Moon,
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

type SideTab = 'lyrics' | 'playlists' | 'search' | 'queue' | 'audio';
const MODE_ORDER: PlayMode[] = ['order', 'loop', 'single', 'shuffle'];

function SidePanelApp() {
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

  const [tab, setTab] = useState<SideTab>('lyrics');
  const [managePlaylists, setManagePlaylists] = useState(false);

  const selectedPlaylist =
    playlists.find((p) => p.id === settings.selectedPlaylistId) || playlists[0] || null;
  const dspActive = settings.audio.eqEnabled || settings.audio.normalizeLoudness;
  const track = player.currentTrack;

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

      {/* Header */}
      <header className="flex items-center justify-between border-b border-black/5 dark:border-white/10 px-3.5 py-2.5 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-tr from-violet-600 to-fuchsia-500 text-white">
            <Disc3 className="h-3.5 w-3.5" />
          </div>
          <span className="text-xs font-bold truncate">电梓播放器 Pro</span>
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
            className="rounded-lg p-1.5 text-slate-500 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10"
          >
            {settings.theme === 'dark' ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() => chrome.tabs.create({ url: chrome.runtime.getURL('app.html') })}
            title="打开大屏工作台"
            className="rounded-lg p-1.5 text-slate-500 dark:text-slate-300 hover:bg-violet-500/15 hover:text-violet-400"
          >
            <Maximize2 className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Always-visible Now Playing Card */}
      <section className="border-b border-black/5 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.03] p-3.5 space-y-3 shrink-0">
        <div className="flex items-center gap-3">
          <AmbientCover
            src={track?.cover}
            alt={track?.name}
            sizeClass="w-14 h-14"
            isPlaying={player.isPlaying}
          />
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="truncate text-sm font-bold">{track?.name || '暂无播放'}</div>
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <span className="truncate">{track?.singer || '在下方搜索或选歌播放'}</span>
              {track?.bvid && (
                <a
                  href={`https://www.bilibili.com/video/${track.bvid}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-violet-400 hover:text-violet-300 shrink-0"
                >
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>
        </div>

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
          onOpenAudioPanel={() => setTab((cur) => (cur === 'audio' ? 'lyrics' : 'audio'))}
        />
      </section>

      {/* Sub-view Switcher */}
      <div className="grid grid-cols-5 border-b border-black/5 dark:border-white/10 px-2 py-1.5 gap-1 shrink-0">
        {(
          [
            { id: 'lyrics', label: '歌词', Icon: Mic2 },
            { id: 'playlists', label: '歌单', Icon: ListMusic },
            { id: 'search', label: '搜索', Icon: Search },
            { id: 'queue', label: '队列', Icon: ListMusic },
            { id: 'audio', label: '音效', Icon: SlidersHorizontal },
          ] as Array<{ id: SideTab; label: string; Icon: typeof Mic2 }>
        ).map(({ id, label, Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-medium transition ${
                active
                  ? 'bg-violet-600 text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* Main Content */}
      <main className="flex-1 min-h-0 overflow-hidden p-3">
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

        {tab === 'playlists' && (
          <div className="flex h-full flex-col gap-2 min-h-0">
            <div className="flex items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setManagePlaylists((v) => !v)}
                className="rounded-xl border border-black/10 dark:border-white/10 px-2.5 py-1 text-xs font-medium hover:border-violet-500/40"
              >
                {managePlaylists ? '返回歌曲列表' : `管理歌单 (${playlists.length})`}
              </button>
              <span className="truncate text-[11px] text-slate-400">
                {selectedPlaylist?.title}
              </span>
            </div>
            <div className="flex-1 min-h-0">
              {managePlaylists ? (
                <PlaylistSidebar
                  playlists={playlists}
                  selectedPlaylistId={selectedPlaylist?.id || null}
                  refreshProgress={refreshProgress}
                  onSelectPlaylist={(id) => {
                    void dispatch({ type: 'UPDATE_SETTINGS', patch: { selectedPlaylistId: id } });
                    setManagePlaylists(false);
                  }}
                  onPlayPlaylist={(id) => {
                    void dispatch({ type: 'PLAY_PLAYLIST', playlistId: id });
                    setManagePlaylists(false);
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
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <SidePanelApp />
  </React.StrictMode>,
);
