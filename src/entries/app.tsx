import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import {
  Disc3,
  Download,
  ExternalLink,
  ListMusic,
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
import { downloadTrackAudio } from '../ui/utils/format';

type CenterView = 'playlist' | 'search';
type RightView = 'lyrics' | 'queue' | 'audio';
const MODE_ORDER: PlayMode[] = ['order', 'loop', 'single', 'shuffle'];

function FullApp() {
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

  const [centerView, setCenterView] = useState<CenterView>('playlist');
  const [rightView, setRightView] = useState<RightView>('lyrics');
  const [downloading, setDownloading] = useState(false);

  const selectedPlaylist =
    playlists.find((p) => p.id === settings.selectedPlaylistId) || playlists[0] || null;
  const dspActive = settings.audio.eqEnabled || settings.audio.normalizeLoudness;
  const track = player.currentTrack;

  // Keyboard shortcuts inside Full App
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        void dispatch({ type: 'TOGGLE_PLAY' });
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        if (e.ctrlKey) void dispatch({ type: 'NEXT_TRACK' });
        else void dispatch({ type: 'SEEK', time: player.currentTime + (e.shiftKey ? 10 : 5) });
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        if (e.ctrlKey) void dispatch({ type: 'PREV_TRACK' });
        else
          void dispatch({
            type: 'SEEK',
            time: Math.max(0, player.currentTime - (e.shiftKey ? 10 : 5)),
          });
      } else if (e.code === 'ArrowUp') {
        e.preventDefault();
        void dispatch({ type: 'SET_VOLUME', volume: Math.min(1, player.volume + 0.05) });
      } else if (e.code === 'ArrowDown') {
        e.preventDefault();
        void dispatch({ type: 'SET_VOLUME', volume: Math.max(0, player.volume - 0.05) });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dispatch, player.currentTime, player.volume]);

  const cyclePlayMode = () => {
    const idx = MODE_ORDER.indexOf(player.playMode);
    const next = MODE_ORDER[(idx + 1) % MODE_ORDER.length];
    void dispatch({ type: 'SET_PLAY_MODE', mode: next });
  };

  if (!ready) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#09090e] text-sm text-slate-400">
        正在加载电梓播放器 Pro...
      </div>
    );
  }

  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden bg-slate-50 text-slate-900 dark:bg-[#09090e] dark:text-slate-100">
      {/* Subtle Ambient Background Blur from current album cover */}
      {track?.cover && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 opacity-20 dark:opacity-25 blur-3xl scale-110 transition-all duration-1000"
          style={{
            backgroundImage: `radial-gradient(circle at 20% 20%, rgba(139, 92, 246, 0.35), transparent 55%), url(${track.cover})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        />
      )}

      <ToastBanner toast={toast} />

      {/* Top Bar */}
      <header className="relative z-10 flex items-center justify-between border-b border-black/5 dark:border-white/10 bg-white/70 dark:bg-obsidian-950/70 backdrop-blur-xl px-5 py-3 shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-tr from-violet-600 to-fuchsia-500 text-white shadow-md shadow-violet-600/30">
            <Disc3 className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold tracking-tight">电梓播放器 Pro</h1>
              <QualityBadge quality={player.qualityInfo} />
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              后台独立音频引擎已就绪 — 关闭此标签页依然持续播放
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.04] p-0.5">
            <button
              type="button"
              onClick={() => setCenterView('playlist')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                centerView === 'playlist'
                  ? 'bg-violet-600 text-white shadow'
                  : 'text-slate-500 dark:text-slate-300'
              }`}
            >
              <ListMusic className="h-3.5 w-3.5" /> 歌单视图
            </button>
            <button
              type="button"
              onClick={() => setCenterView('search')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                centerView === 'search'
                  ? 'bg-violet-600 text-white shadow'
                  : 'text-slate-500 dark:text-slate-300'
              }`}
            >
              <Search className="h-3.5 w-3.5" /> 智能搜歌 / 导入
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              void dispatch({
                type: 'UPDATE_SETTINGS',
                patch: { theme: settings.theme === 'dark' ? 'light' : 'dark' },
              })
            }
            className="rounded-xl border border-black/10 dark:border-white/10 p-2 text-slate-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10"
          >
            {settings.theme === 'dark' ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </button>
        </div>
      </header>

      {/* 3-Column Desktop Body */}
      <div className="relative z-10 grid flex-1 min-h-0 grid-cols-12 gap-3 p-3">
        {/* Left Column: Playlists */}
        <aside className="col-span-3 hidden lg:flex flex-col rounded-2xl border border-black/5 dark:border-white/10 bg-white/75 dark:bg-obsidian-900/75 backdrop-blur-xl p-3 min-h-0">
          <PlaylistSidebar
            playlists={playlists}
            selectedPlaylistId={selectedPlaylist?.id || null}
            refreshProgress={refreshProgress}
            onSelectPlaylist={(id) => {
              void dispatch({ type: 'UPDATE_SETTINGS', patch: { selectedPlaylistId: id } });
              setCenterView('playlist');
            }}
            onPlayPlaylist={(id) => void dispatch({ type: 'PLAY_PLAYLIST', playlistId: id })}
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
        </aside>

        {/* Center Column: Virtual Song List or Search */}
        <section className="col-span-12 md:col-span-7 lg:col-span-5 flex flex-col rounded-2xl border border-black/5 dark:border-white/10 bg-white/75 dark:bg-obsidian-900/75 backdrop-blur-xl p-3.5 min-h-0">
          {centerView === 'search' ? (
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
            />
          )}
        </section>

        {/* Right Column: Lyrics / Queue / Audio DSP */}
        <section className="col-span-12 md:col-span-5 lg:col-span-4 flex flex-col rounded-2xl border border-black/5 dark:border-white/10 bg-white/75 dark:bg-obsidian-900/75 backdrop-blur-xl p-3.5 min-h-0">
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-black/[0.04] dark:bg-white/[0.05] p-1 mb-3 shrink-0">
            {(
              [
                { id: 'lyrics', label: '同步歌词', Icon: Mic2 },
                { id: 'queue', label: `播放队列 (${player.queue.length})`, Icon: ListMusic },
                { id: 'audio', label: '音质 & EQ', Icon: SlidersHorizontal },
              ] as Array<{ id: RightView; label: string; Icon: typeof Mic2 }>
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setRightView(id)}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition ${
                  rightView === id
                    ? 'bg-violet-600 text-white shadow'
                    : 'text-slate-500 dark:text-slate-300'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="flex-1 min-h-0 overflow-hidden">
            {rightView === 'lyrics' && (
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
            {rightView === 'queue' && (
              <QueueDrawer
                queue={player.queue}
                currentIndex={player.currentIndex}
                isPlaying={player.isPlaying}
                onPlayIndex={(idx) => void dispatch({ type: 'PLAY_INDEX', index: idx })}
                onRemoveIndex={(idx) =>
                  void dispatch({ type: 'REMOVE_FROM_QUEUE', index: idx })
                }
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
            {rightView === 'audio' && (
              <div className="h-full overflow-y-auto pr-1">
                <AudioPanel
                  audio={settings.audio}
                  user={user}
                  onUpdateAudio={(patch) =>
                    void dispatch({ type: 'UPDATE_AUDIO_SETTINGS', patch })
                  }
                  onRefreshUser={() => void dispatch({ type: 'REFRESH_BILI_USER' })}
                />
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Bottom Transport Bar */}
      <footer className="relative z-10 border-t border-black/5 dark:border-white/10 bg-white/85 dark:bg-obsidian-950/90 backdrop-blur-xl px-5 py-2.5 shrink-0">
        <div className="mx-auto grid max-w-7xl grid-cols-12 items-center gap-4">
          {/* Left: Track Info */}
          <div className="col-span-4 flex items-center gap-3 min-w-0">
            <AmbientCover
              src={track?.cover}
              alt={track?.name}
              sizeClass="w-12 h-12"
              isPlaying={player.isPlaying}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-semibold">
                  {track?.name || '暂无播放歌曲'}
                </span>
                {track?.bvid && (
                  <a
                    href={`https://www.bilibili.com/video/${track.bvid}`}
                    target="_blank"
                    rel="noreferrer"
                    title="打开 B 站原视频"
                    className="text-slate-400 hover:text-violet-400 shrink-0"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="truncate">{track?.singer || '—'}</span>
                {track && (
                  <button
                    type="button"
                    disabled={downloading}
                    onClick={async () => {
                      setDownloading(true);
                      try {
                        const file = await downloadTrackAudio(track, getPlayUrl);
                        showToast('success', `已下载 ${file}`);
                      } catch (err) {
                        showToast('error', err instanceof Error ? err.message : '下载失败');
                      } finally {
                        setDownloading(false);
                      }
                    }}
                    title="下载原音质音频 (.flac / .m4a)"
                    className="inline-flex items-center gap-0.5 text-[11px] hover:text-violet-400 shrink-0"
                  >
                    <Download className="h-3 w-3" /> 下载
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Center: Seek & Transport */}
          <div className="col-span-5 space-y-1">
            <ProgressBar
              currentTime={player.currentTime}
              duration={player.duration}
              onSeek={(t) => void dispatch({ type: 'SEEK', time: t })}
              compact
            />
          </div>

          {/* Right: Controls */}
          <div className="col-span-3">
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
              onOpenAudioPanel={() => setRightView('audio')}
            />
          </div>
        </div>
      </footer>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <FullApp />
  </React.StrictMode>,
);
